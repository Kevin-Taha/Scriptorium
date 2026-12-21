import { useMemo, useRef, useState } from 'react';
import {
  addShelf,
  arrangeLibrary,
  keepShownOrder,
  type LibrarySection,
  moveBook,
  moveShelf,
  moveShelfTo,
  removeShelf,
  renameShelf,
  shelfOf,
} from '@/lib/libraryLayout';
import type { DocId, LibraryDocument, LibraryLayout, LibrarySort, ReadingState } from '@/lib/types';
import { createId } from '@/lib/util';
import { BookCard, BookCover } from './BookCard';
import { ConfirmDialog } from './ConfirmDialog';
import { LibraryToolbar } from './LibraryToolbar';
import { ShelfHeader } from './ShelfHeader';
import { ShelfNameForm } from './ShelfNameForm';
import { bookTargetAt, shelfTargetAt, useDrag } from './useDrag';
import { loadCollapsed, loadSort, loadView, saveCollapsed, saveSort, saveView } from './viewPrefs';

export interface LibraryEntry {
  doc: LibraryDocument;
  reading?: ReadingState;
}

/** Every word of the search has to appear in the book's title or file name. */
function matches(doc: LibraryDocument, query: string): boolean {
  const text = `${doc.title} ${doc.fileName}`.toLocaleLowerCase();
  return query
    .toLocaleLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}

/** The books: sorted, grouped onto the reader's shelves, and movable. */
export function LibraryShelves({
  entries,
  layout,
  onEdit,
  onOpen,
  onRename,
  onReset,
  onRemove,
}: {
  entries: LibraryEntry[];
  layout: LibraryLayout;
  /** `update` must be pure: it is applied to the screen and again to the stored layout. */
  onEdit(update: (layout: LibraryLayout) => LibraryLayout): void;
  onOpen(doc: LibraryDocument): void;
  onRename(doc: LibraryDocument, opener: HTMLButtonElement | null): void;
  onReset(doc: LibraryDocument, opener: HTMLButtonElement | null): void;
  onRemove(doc: LibraryDocument, opener: HTMLButtonElement | null): void;
}) {
  const docs = useMemo(() => entries.map((entry) => entry.doc), [entries]);
  const readings = useMemo(() => new Map(entries.map((e) => [e.doc.id, e.reading])), [entries]);
  const [chosenSort, setChosenSort] = useState(loadSort);
  // A screen that never chose follows the reader's own order once there is one.
  const sort = chosenSort ?? (layout.arranged ? 'custom' : 'recent');
  const sections = useMemo(() => arrangeLibrary(layout, docs, sort), [layout, docs, sort]);
  const shelved = layout.shelves.length > 0;
  /** Set while naming a new shelf; `book` goes onto it. */
  const [naming, setNaming] = useState<{ book?: DocId } | null>(null);
  const [deleting, setDeleting] = useState<LibrarySection | null>(null);
  const [collapsed, setCollapsed] = useState(loadCollapsed);
  const [announcement, setAnnouncement] = useState('');
  const newShelfButton = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLElement>(null);
  const [view, setView] = useState(loadView);
  const [search, setSearch] = useState('');
  const query = search.trim();
  const searching = query !== '';
  const found = searching ? docs.filter((doc) => matches(doc, query)).length : docs.length;

  const chooseSort = (next: LibrarySort) => {
    setChosenSort(next);
    saveSort(next);
  };

  /** Focuses the first of `selectors` that is on screen once React has drawn it. */
  const focusLater = (...selectors: string[]) =>
    requestAnimationFrame(() => {
      for (const selector of selectors) {
        const element = root.current?.querySelector<HTMLElement>(selector);
        if (element) return element.focus();
      }
    });
  const shelfToggle = (id: string) => `[data-shelf="${id}"] .shelf__toggle`;
  /** On a folded shelf the book isn't drawn, so its shelf takes the focus. */
  const focusBook = (id: DocId, shelfId: string | null = null) =>
    focusLater(`[data-book-id="${id}"] .overflow-menu__button`, shelfToggle(shelfId ?? ''));

  const toggle = (id: string) => {
    const next = new Set(collapsed);
    if (!next.delete(id)) next.add(id);
    setCollapsed(next);
    saveCollapsed(next);
  };

  /**
   * Moves a book. Putting it in a particular place makes the order the reader's own; merely moving
   * it to another shelf leaves a by-title or by-recent library sorted that way.
   */
  const move = (id: DocId, shelfId: string | null, beforeId: DocId | null) => {
    const here = sections.find((s) => s.shelfId === shelfOf(layout, id));
    const sameShelf = here?.shelfId === shelfId;
    if (sameShelf) {
      const books = here.books.map((book) => book.id);
      if (beforeId === id || beforeId === (books[books.indexOf(id) + 1] ?? null)) return;
    }
    const positional = sort === 'custom' || sameShelf;
    onEdit((current) => {
      const base = positional ? keepShownOrder(current, docs, sort, shelfId) : current;
      return moveBook(base, id, shelfId, positional ? beforeId : null);
    });
    if (positional) chooseSort('custom');
    const title = docs.find((doc) => doc.id === id)?.title ?? 'Book';
    const target = sections.find((s) => s.shelfId === shelfId);
    const name = target?.name ?? '';
    if (sameShelf) {
      // The position makes each move a new message, so it is read out every time.
      const others = here.books.filter((book) => book.id !== id);
      const at = others.findIndex((book) => book.id === beforeId);
      const position = (at < 0 ? others.length : at) + 1;
      setAnnouncement(`Moved “${title}” to position ${position} of ${here.books.length}`);
    } else setAnnouncement(shelfId ? `Moved “${title}” to ${name}` : `Took “${title}” off its shelf`);
  };

  const drag = useDrag(bookTargetAt, (id, target) => {
    const sameShelf = shelfOf(layout, id) === target.shelfId;
    // Letting go over its own shelf's heading puts a book back rather than sending it to the end.
    if (sameShelf && !target.mark) return;
    move(id, target.shelfId, sameShelf || sort === 'custom' ? target.beforeId : null);
  });
  const draggedDoc = docs.find((doc) => doc.id === drag.dragged);

  const shelfDrag = useDrag(shelfTargetAt, (id, target) => {
    onEdit((current) => moveShelfTo(current, id, target.beforeId));
  });
  const draggedShelf = layout.shelves.find((shelf) => shelf.id === shelfDrag.dragged);

  const createShelf = (name: string) => {
    const id = createId();
    const book = naming?.book;
    onEdit((current) => {
      const next = addShelf(current, id, name);
      return book ? moveBook(next, book, id) : next;
    });
    setNaming(null);
    setAnnouncement(`Added the shelf ${name.trim()}`);
    if (book) focusBook(book);
    else focusLater(shelfToggle(id));
  };

  const renderGrid = (section: LibrarySection) => (
    <div className={`library__grid ${view === 'list' ? 'library__grid--list' : ''}`}>
      {section.books.map((doc, index) => {
        if (searching && !matches(doc, query)) return null;
        // In a sorted library the mark only makes sense where the book can be placed exactly.
        const placeable =
          sort === 'custom' || (drag.dragged && shelfOf(layout, drag.dragged) === section.shelfId);
        const mark = placeable && drag.target?.mark?.id === doc.id ? drag.target.mark.side : undefined;
        return (
          <BookCard
            key={doc.id}
            doc={doc}
            reading={readings.get(doc.id)}
            dragging={drag.dragged === doc.id}
            dropMark={mark}
            // Search results leave books out, so there is no telling where a drop would land.
            onDragStart={searching ? undefined : (event) => drag.start(doc.id, event)}
            onOpen={() => onOpen(doc)}
            onRename={(opener) => onRename(doc, opener)}
            onReset={(opener) => onReset(doc, opener)}
            onRemove={(opener) => onRemove(doc, opener)}
            arrange={{
              shelves: layout.shelves,
              shelfId: section.shelfId,
              onMoveToShelf: (shelfId) => {
                move(doc.id, shelfId, null);
                focusBook(doc.id, shelfId);
              },
              onNewShelf: () => setNaming({ book: doc.id }),
              onEarlier:
                !searching && index > 0
                  ? () => {
                      move(doc.id, section.shelfId, section.books[index - 1].id);
                      focusBook(doc.id);
                    }
                  : undefined,
              onLater:
                !searching && index < section.books.length - 1
                  ? () => {
                      move(doc.id, section.shelfId, section.books[index + 2]?.id ?? null);
                      focusBook(doc.id);
                    }
                  : undefined,
            }}
          />
        );
      })}
    </div>
  );

  return (
    <section ref={root} aria-labelledby="books-heading" className="library__books">
      <div className="library__section-heading">
        <h2 id="books-heading">Your books</h2>
        <span>
          {entries.length} {entries.length === 1 ? 'book' : 'books'}
        </span>
        <LibraryToolbar
          search={search}
          onSearch={setSearch}
          view={view}
          onView={(next) => {
            setView(next);
            saveView(next);
          }}
          sort={sort}
          onSort={chooseSort}
          newShelfButton={newShelfButton}
          onNewShelf={() => setNaming({})}
        />
      </div>
      {naming && (
        <ShelfNameForm
          submitLabel="Add shelf"
          onSubmit={createShelf}
          onCancel={() => {
            const book = naming.book;
            setNaming(null);
            if (book) focusBook(book);
            else requestAnimationFrame(() => newShelfButton.current?.focus());
          }}
        />
      )}

      {searching && found === 0 && <p className="shelf__empty">No books match “{query}”.</p>}

      {sections.map((section, index) => {
        const { shelfId } = section;
        const count = searching
          ? section.books.filter((doc) => matches(doc, query)).length
          : section.books.length;
        // A search shows only the shelves that have something to show.
        if (searching && count === 0) return null;
        // Light up the shelf a book would join, and one where it would simply go on the end.
        const joining =
          drag.dragged !== null &&
          drag.target?.shelfId === shelfId &&
          (!drag.target.mark || shelfOf(layout, drag.dragged) !== shelfId);
        const dropClass = joining ? 'is-drop-target' : '';

        // With no shelves the library is one plain grid.
        if (!shelved)
          return (
            <div key="all" data-shelf="">
              {renderGrid(section)}
            </div>
          );
        if (shelfId === null) {
          if (section.books.length === 0 && drag.dragged === null) return null;
          return (
            <div key="none" data-shelf="" className={`shelf ${dropClass}`}>
              <div className="shelf__header">
                <h3 className="shelf__title">{section.name}</h3>
                <span className="shelf__count">{count}</span>
              </div>
              {section.books.length ? renderGrid(section) : <p className="shelf__empty">Drop a book here</p>}
            </div>
          );
        }
        const open = searching || !collapsed.has(shelfId);
        const shelfClass = [
          'shelf',
          dropClass,
          shelfDrag.dragged === shelfId && 'is-dragging',
          shelfDrag.target?.beforeId === shelfId && 'drop-above',
          shelfDrag.target?.beforeId === null && index === layout.shelves.length - 1 && 'drop-below',
        ]
          .filter(Boolean)
          .join(' ');
        // Books on other devices count: deleting the shelf ungroups them there too.
        const holds = layout.shelves[index].books.length > 0;
        const shift = (by: -1 | 1) => () => {
          onEdit((current) => moveShelf(current, shelfId, by));
          focusLater(`[data-shelf="${shelfId}"] .overflow-menu__button`);
        };
        return (
          <div key={shelfId} data-shelf={shelfId} className={shelfClass}>
            <ShelfHeader
              name={section.name}
              count={count}
              open={open}
              searching={searching}
              confirmsDelete={holds}
              onToggle={() => toggle(shelfId)}
              onDragStart={(event) => shelfDrag.start(shelfId, event)}
              onRename={(name) => onEdit((current) => renameShelf(current, shelfId, name))}
              onRenameDone={() => focusLater(shelfToggle(shelfId))}
              onMoveUp={index > 0 ? shift(-1) : undefined}
              onMoveDown={index < layout.shelves.length - 1 ? shift(1) : undefined}
              onDelete={() => {
                if (holds) setDeleting(section);
                else {
                  onEdit((current) => removeShelf(current, shelfId));
                  requestAnimationFrame(() => newShelfButton.current?.focus());
                }
              }}
            />
            {open &&
              (section.books.length ? (
                renderGrid(section)
              ) : (
                <p className="shelf__empty">Drag books here, or use a book’s menu.</p>
              ))}
          </div>
        );
      })}

      {draggedDoc && (
        <div ref={drag.ghost} className="book-ghost" aria-hidden="true">
          <BookCover doc={draggedDoc} />
        </div>
      )}
      {draggedShelf && (
        <div ref={shelfDrag.ghost} className="shelf-ghost" aria-hidden="true">
          {draggedShelf.name}
        </div>
      )}
      {deleting && (
        <ConfirmDialog
          title={`Delete the shelf “${deleting.name}”?`}
          description="Its books stay in your library, with their notes and progress. They just won’t be on a shelf."
          confirmLabel="Delete shelf"
          busy={false}
          onCancel={() => setDeleting(null)}
          onConfirm={() => {
            const id = deleting.shelfId;
            if (id) onEdit((current) => removeShelf(current, id));
            setDeleting(null);
            requestAnimationFrame(() => newShelfButton.current?.focus());
          }}
        />
      )}
      <span className="visually-hidden" aria-live="polite">
        {announcement}
      </span>
      <span className="visually-hidden" aria-live="polite">
        {searching ? `${found} ${found === 1 ? 'book' : 'books'} found` : ''}
      </span>
    </section>
  );
}
