import { useEffect, useId, useRef, useState } from 'react';
import { BOOK_TITLE_MAX } from '@/lib/libraryLayout';

/** Gives a book a new name in the library. The PDF itself isn't changed. */
export function RenameBookDialog({
  title,
  originalTitle,
  onSave,
  onCancel,
}: {
  /** What the book is called now. */
  title: string;
  /** What the PDF calls it, offered when the reader has renamed it. */
  originalTitle: string;
  onSave(name: string): void;
  onCancel(): void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const [name, setName] = useState(title);
  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
  }, []);
  return (
    <dialog ref={dialog} className="library-dialog" aria-labelledby={titleId} onClose={onCancel}>
      <h2 id={titleId}>Rename book</h2>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          if (name.trim()) onSave(name);
        }}
      >
        <input
          className="input library-dialog__field"
          aria-label="Title"
          maxLength={BOOK_TITLE_MAX}
          value={name}
          // biome-ignore lint/a11y/noAutofocus: the dialog exists to type a name
          autoFocus
          onFocus={(event) => event.currentTarget.select()}
          onChange={(event) => setName(event.currentTarget.value)}
        />
        <div className="library-dialog__actions">
          {title !== originalTitle && (
            <button type="button" className="btn library-dialog__aside" onClick={() => onSave('')}>
              Use original title
            </button>
          )}
          <button type="button" className="btn" onClick={onCancel}>
            Cancel
          </button>
          <button type="submit" className="btn btn--primary" disabled={!name.trim()}>
            Save
          </button>
        </div>
      </form>
    </dialog>
  );
}
