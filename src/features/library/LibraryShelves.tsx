import { useMemo, useRef, useState } from 'react';
import { ChevronDown, FolderPlus } from 'lucide-react';
import {
  addShelf,
  arrangeLibrary,
  keepShownOrder,
  type LibrarySection,
  moveBook,
  moveShelf,
  removeShelf,
  renameShelf,
  shelfOf,
  sortLibrary,
} from '@/lib/libraryLayout';
import type { DocId, LibraryDocument, LibraryLayout, LibrarySort, ReadingState } from '@/lib/types';
import { createId } from '@/lib/util';
import { BookCard, BookCover } from './BookCard';
import { ConfirmDialog } from './ConfirmDialog';
import { OverflowMenu } from './OverflowMenu';
import { ShelfNameForm } from './ShelfNameForm';
import { type DropTarget, useBookDrag } from './useBookDrag';

export interface LibraryEntry {
  doc: LibraryDocument;
  reading?: ReadingState;
}

const SORT_LABELS: Record<LibrarySort, string> = {
  recent: 'Recently opened',
  title: 'Title',
  custom: 'My order',
};

const COLLAPSED_KEY = 'scriptorium.collapsedShelves';

/** Which shelves are folded away is a matter for this screen, so it isn't synced. */
function loadCollapsed(): Set<string> {
  try {
    const stored: unknown = JSON.parse(localStorage.getItem(COLLAPSED_KEY) ?? '[]');
    return new Set(Array.isArray(stored) ? stored.filter((id) => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

/** The books: sorted, grouped onto the reader's shelves, and movable. */
export function LibraryShelves({
  entries,
  layout,
  onEdit,
  onOpen,
  onReset,
  onRemove,
}: {
  entries: LibraryEntry[];
  layout: LibraryLayout;
  /** `update` must be pure: it is applied to the screen and again to the stored layout. */
  onEdit(update: (layout: LibraryLayout) => LibraryLayout): void;
  onOpen(doc: LibraryDocument): void;
  onReset(doc: LibraryDocument, opener: HTMLButtonElement | null): void;
  onRemove(doc: LibraryDocument, opener: HTMLButtonElement | null): void;
}) {
  const docs = useMemo(() => entries.map((entry) => entry.doc), [entries]);
  const readings = useMemo(() => new Map(entries.map((e) => [e.doc.id, e.reading])), [entries]);
  const sections = useMemo(() => arrangeLibrary(layout, docs), [layout, docs]);
  const shelved = layout.shelves.length > 0;
  /** Set while naming a new shelf; `book` goes onto it. */
  const [naming, setNaming] = useState<{ book?: DocId } | null>(null);
  const [renaming, setRenaming] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<LibrarySection | null>(null);
  const [collapsed, setCollapsed] = useState(loadCollapsed);
  const [announcement, setAnnouncement] = useState('');
  const newShelfButton = useRef<HTMLButtonElement>(null);
  const root = useRef<HTMLElement>(null);

  const focusLater = (selector: string) =>
    requestAnimationFrame(() => root.current?.querySelector<HTMLElement>(selector)?.focus());
  const focusBook = (id: DocId) => focusLater(`[data-book-id="${id}"] .overflow-menu__button`);

  const toggle = (id: string) => {
    const next = new Set(collapsed);
    if (!next.delete(id)) next.add(id);
    setCollapsed(next);
    try {
      localStorage.setItem(COLLAPSED_KEY, JSON.stringify([...next]));
    } catch {
      // Private browsing or full storage: the shelf still folds for this visit.
    }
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
    const positional = layout.sort === 'custom' || sameShelf;
    onEdit((current) => {
      const base = positional ? keepShownOrder(current, docs) : current;
      return moveBook(base, id, shelfId, positional ? beforeId : null);
    });
    const title = docs.find((doc) => doc.id === id)?.title ?? 'Book';
    const name = sections.find((s) => s.shelfId === shelfId)?.name ?? '';
    if (sameShelf) setAnnouncement(`Moved “${title}”`);
    else setAnnouncement(shelfId ? `Moved “${title}” to ${name}` : `Took “${title}” off its shelf`);
  };

  const drag = useBookDrag((id, target: DropTarget) => {
    const sorted = layout.sort !== 'custom' && shelfOf(layout, id) !== target.shelfId;
    move(id, target.shelfId, sorted ? null : target.beforeId);
  });
  const draggedDoc = docs.find((doc) => doc.id === drag.dragged);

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
    else focusLater(`[data-shelf="${id}"] .shelf__toggle`);
  };

  const renderGrid = (section: LibrarySection) => (
    <div className="library__grid">
      {section.books.map((doc, index) => {
        // In a sorted library the mark only makes sense where the book can be placed exactly.
        const placeable =
          layout.sort === 'custom' || (drag.dragged && shelfOf(layout, drag.dragged) === section.shelfId);
        const mark = placeable && drag.target?.mark?.id === doc.id ? drag.target.mark.side : undefined;
        return (
          <BookCard
            key={doc.id}
            doc={doc}
            reading={readings.get(doc.id)}
            dragging={drag.dragged === doc.id}
            dropMark={mark}
            onDragStart={(event) => drag.start(doc.id, event)}
            onOpen={() => onOpen(doc)}
            onReset={(opener) => onReset(doc, opener)}
            onRemove={(opener) => onRemove(doc, opener)}
            arrange={{
              shelves: layout.shelves,
              shelfId: section.shelfId,
              onMoveToShelf: (shelfId) => {
                move(doc.id, shelfId, null);
                focusBook(doc.id);
              },
              onNewShelf: () => setNaming({ book: doc.id }),
              onEarlier:
                index > 0
                  ? () => {
                      move(doc.id, section.shelfId, section.books[index - 1].id);
                      focusBook(doc.id);
                    }
                  : undefined,
              onLater:
                index < section.books.length - 1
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
        <div className="library__tools">
          <label className="library__sort">
            <span>Sort</span>
            <select
              value={layout.sort}
              onChange={(event) => {
                const sort = event.currentTarget.value as LibrarySort;
                onEdit((current) => sortLibrary(current, sort, docs));
              }}
            >
              {Object.entries(SORT_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <button ref={newShelfButton} type="button" className="btn" onClick={() => setNaming({})}>
            <FolderPlus aria-hidden="true" />
            New shelf
          </button>
        </div>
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

      {sections.map((section, index) => {
        const { shelfId } = section;
        const over = drag.dragged !== null && drag.target?.shelfId === shelfId && !drag.target.mark;
        const across =
          drag.dragged !== null &&
          layout.sort !== 'custom' &&
          drag.target?.shelfId === shelfId &&
          shelfOf(layout, drag.dragged) !== shelfId;
        const dropClass = over || across ? 'is-drop-target' : '';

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
                <span className="shelf__count">{section.books.length}</span>
              </div>
              {section.books.length ? renderGrid(section) : <p className="shelf__empty">Drop a book here</p>}
            </div>
          );
        }
        const open = !collapsed.has(shelfId);
        return (
          <div key={shelfId} data-shelf={shelfId} className={`shelf ${dropClass}`}>
            <div className="shelf__header">
              {renaming === shelfId ? (
                <ShelfNameForm
                  initial={section.name}
                  submitLabel="Rename"
                  onSubmit={(name) => {
                    onEdit((current) => renameShelf(current, shelfId, name));
                    setRenaming(null);
                    focusLater(`[data-shelf="${shelfId}"] .shelf__toggle`);
                  }}
                  onCancel={() => {
                    setRenaming(null);
                    focusLater(`[data-shelf="${shelfId}"] .shelf__toggle`);
                  }}
                />
              ) : (
                <>
                  <h3 className="shelf__title">
                    <button
                      type="button"
                      className="shelf__toggle"
                      aria-expanded={open}
                      onClick={() => toggle(shelfId)}
                    >
                      <ChevronDown aria-hidden="true" />
                      {section.name}
                    </button>
                  </h3>
                  <span className="shelf__count">{section.books.length}</span>
                  <OverflowMenu label={`Options for the shelf ${section.name}`} className="shelf__menu">
                    {(close) => (
                      <>
                        <button
                          type="button"
                          onClick={() => {
                            close();
                            setRenaming(shelfId);
                          }}
                        >
                          Rename…
                        </button>
                        {index > 0 && (
                          <button
                            type="button"
                            onClick={() => {
                              close();
                              onEdit((current) => moveShelf(current, shelfId, -1));
                              focusLater(`[data-shelf="${shelfId}"] .overflow-menu__button`);
                            }}
                          >
                            Move shelf up
                          </button>
                        )}
                        {index < layout.shelves.length - 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              close();
                              onEdit((current) => moveShelf(current, shelfId, 1));
                              focusLater(`[data-shelf="${shelfId}"] .overflow-menu__button`);
                            }}
                          >
                            Move shelf down
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            close();
                            if (section.books.length) setDeleting(section);
                            else {
                              onEdit((current) => removeShelf(current, shelfId));
                              requestAnimationFrame(() => newShelfButton.current?.focus());
                            }
                          }}
                        >
                          Delete shelf{section.books.length ? '…' : ''}
                        </button>
                      </>
                    )}
                  </OverflowMenu>
                </>
              )}
            </div>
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
    </section>
  );
}
