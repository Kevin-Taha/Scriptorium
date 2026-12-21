import { useState } from 'react';
import { SHELF_NAME_MAX } from '@/lib/libraryLayout';

/** Names a new shelf or renames one. Enter saves; Escape leaves things as they were. */
export function ShelfNameForm({
  initial = '',
  submitLabel,
  onSubmit,
  onCancel,
}: {
  initial?: string;
  submitLabel: string;
  onSubmit(name: string): void;
  onCancel(): void;
}) {
  const [name, setName] = useState(initial);
  return (
    <form
      className="shelf-form"
      onSubmit={(event) => {
        event.preventDefault();
        if (name.trim()) onSubmit(name);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape') onCancel();
      }}
    >
      <input
        className="input"
        aria-label="Shelf name"
        placeholder="Shelf name"
        maxLength={SHELF_NAME_MAX}
        value={name}
        // biome-ignore lint/a11y/noAutofocus: the field appears because the reader asked to type a name
        autoFocus
        onFocus={(event) => event.currentTarget.select()}
        onChange={(event) => setName(event.currentTarget.value)}
      />
      <button type="submit" className="btn btn--primary" disabled={!name.trim()}>
        {submitLabel}
      </button>
      <button type="button" className="btn" onClick={onCancel}>
        Cancel
      </button>
    </form>
  );
}
