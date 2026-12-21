import type { PointerEvent } from 'react';
import { FileX, Folder } from 'lucide-react';
import type { LibraryDocument, ReadingState, Shelf } from '@/lib/types';
import { formatOpened, progressPercent } from './libraryUtils';
import { OverflowMenu } from './OverflowMenu';

export function BookCover({ doc, className = '' }: { doc: LibraryDocument; className?: string }) {
  return (
    <div className={`book-card__cover ${className}`} aria-hidden="true">
      {doc.coverDataUrl ? (
        <img src={doc.coverDataUrl} alt="" draggable={false} />
      ) : (
        <div className="book-card__placeholder">
          <span className="book-card__placeholder-series">Scriptorium</span>
          <strong className="book-card__placeholder-title">{doc.title}</strong>
          <span className="book-card__placeholder-format">PDF</span>
        </div>
      )}
    </div>
  );
}

/** True for a book that lives in the linked folder and whose PDF has gone from it. */
export function isMissingFromFolder(doc: LibraryDocument): boolean {
  return doc.source?.kind === 'folder' && doc.source.missing === true;
}

/** The ways a book can be moved from its menu. */
export interface BookArrangement {
  shelves: Shelf[];
  /** The shelf the book is on, or null. */
  shelfId: string | null;
  onMoveToShelf(shelfId: string | null): void;
  onNewShelf(): void;
  /** Absent when the book is already first. */
  onEarlier?(): void;
  /** Absent when the book is already last. */
  onLater?(): void;
}

export function BookCard({
  doc,
  reading,
  onOpen,
  onReset,
  onRemove,
  onRename,
  arrange,
  dragging = false,
  dropMark,
  onDragStart,
}: {
  doc: LibraryDocument;
  reading?: ReadingState;
  onOpen(): void;
  onReset(opener: HTMLButtonElement | null): void;
  onRemove(opener: HTMLButtonElement | null): void;
  onRename?(opener: HTMLButtonElement | null): void;
  arrange?: BookArrangement;
  /** This book is the one being dragged. */
  dragging?: boolean;
  /** Which side of this book a dragged one would land on. */
  dropMark?: 'before' | 'after';
  onDragStart?(event: PointerEvent): void;
}) {
  const progress = progressPercent(doc.pageCount, reading?.location);
  const folderPath = doc.source?.kind === 'folder' ? doc.source.path : null;
  const missing = isMissingFromFolder(doc);
  return (
    <article
      className={[
        'book-card',
        missing && 'is-missing',
        dragging && 'is-dragging',
        dropMark && `drop-${dropMark}`,
      ]
        .filter(Boolean)
        .join(' ')}
      data-book-id={doc.id}
    >
      <button
        type="button"
        className="book-card__main"
        onClick={onOpen}
        onPointerDown={onDragStart}
        onDragStart={(event) => event.preventDefault()}
        aria-disabled={missing || undefined}
        aria-label={`Open ${doc.title}, ${progress}% read${missing ? ', file missing from folder' : ''}`}
      >
        <BookCover doc={doc} />
        <span className="book-card__title">{doc.title}</span>
        <span className="book-card__meta">
          <span className="book-card__progress" aria-hidden="true">
            <span style={{ width: `${progress}%` }} />
          </span>
          <span>{progress}%</span>
        </span>
        <span className="book-card__opened">
          {missing ? (
            <span className="book-card__missing">
              <FileX aria-hidden="true" />
              File missing from folder
            </span>
          ) : (
            <span>{formatOpened(doc.lastOpenedAt)}</span>
          )}
          {folderPath !== null && (
            <span className="book-card__source" title={folderPath}>
              <Folder aria-hidden="true" />
            </span>
          )}
        </span>
      </button>
      <OverflowMenu label={`More options for ${doc.title}`} className="book-card__menu">
        {(close, opener) => (
          <>
            {arrange && (
              <div className="overflow-menu__group">
                {arrange.onEarlier && (
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      arrange.onEarlier?.();
                    }}
                  >
                    Move earlier
                  </button>
                )}
                {arrange.onLater && (
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      arrange.onLater?.();
                    }}
                  >
                    Move later
                  </button>
                )}
                {arrange.shelves.length > 0 && <p className="overflow-menu__label">Move to shelf</p>}
                {arrange.shelves
                  .filter((shelf) => shelf.id !== arrange.shelfId)
                  .map((shelf) => (
                    <button
                      key={shelf.id}
                      type="button"
                      onClick={() => {
                        close();
                        arrange.onMoveToShelf(shelf.id);
                      }}
                    >
                      {shelf.name}
                    </button>
                  ))}
                {arrange.shelfId !== null && (
                  <button
                    type="button"
                    onClick={() => {
                      close();
                      arrange.onMoveToShelf(null);
                    }}
                  >
                    Take off shelf
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    close();
                    arrange.onNewShelf();
                  }}
                >
                  New shelf…
                </button>
              </div>
            )}
            {onRename && (
              <button
                type="button"
                onClick={() => {
                  close();
                  onRename(opener());
                }}
              >
                Rename…
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                close();
                onReset(opener());
              }}
            >
              Reset progress…
            </button>
            {folderPath !== null ? (
              <p className="overflow-menu__note">Remove the file from the folder to remove this book.</p>
            ) : (
              <button
                type="button"
                onClick={() => {
                  close();
                  onRemove(opener());
                }}
              >
                Remove from library…
              </button>
            )}
          </>
        )}
      </OverflowMenu>
    </article>
  );
}
