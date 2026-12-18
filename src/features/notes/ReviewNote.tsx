import { memo, useRef, type FocusEvent, type KeyboardEvent, type MouseEvent, type RefObject } from 'react';
import { ArrowUpRight, Trash2 } from 'lucide-react';
import type { PDFDocumentProxy } from '@/lib/pdf/pdfjs';
import type { Highlight, MarginNote } from '@/lib/types';
import { FigurePreview } from './FigurePreview';
import { deleteNoteWithUndo } from './noteActions';
import { useColorMeaning } from './colorKeyStore';
import { colorLabel } from './markIcons';
import { ColorMeaningLabel } from './ColorMark';
import { NoteSwatches } from './NoteSwatches';
import { NoteText } from './NoteText';
import { NoteTextField } from './NoteTextField';
import { useNotesStore } from './notesStore';
import { jumpToNote } from './reviewActions';
import { MarkedText } from './ReviewText';
import './highlights.css';

interface ReviewNoteProps {
  pdf: PDFDocumentProxy;
  note: MarginNote;
  /** The highlight the note was written for: its passage is shown as the quote, in the highlight's colour. */
  highlight?: Highlight;
  editing: boolean;
  /** Folded search words to highlight in the note's text and quote. */
  terms: string[];
  onEdit(id: string | null): void;
  onActive(id: string | null): void;
  onDeleteFocus(id: string): void;
}

/** One note in the review: click or press Enter to edit in place; edits save as you type. */
export const ReviewNote = memo(function ReviewNote({
  pdf,
  note,
  highlight,
  editing,
  terms,
  onEdit,
  onActive,
  onDeleteFocus,
}: ReviewNoteProps) {
  const rootRef = useRef<HTMLDivElement>(null);
  const meaning = useColorMeaning(note.color);
  const quote = highlight?.text ?? note.quote;
  // The row's dot already shows the note's colour; the quote needs its own only for a highlight in another colour.
  const linkDot = highlight && highlight.color !== note.color;

  const handleClick = (event: MouseEvent<HTMLDivElement>) => {
    if (editing || (event.target as Element).closest('button')) return;
    if (window.getSelection()?.toString()) return; // the reader is selecting text, not asking to edit
    onEdit(note.id);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || event.key !== 'Enter') return;
    event.preventDefault();
    onEdit(note.id);
  };

  // Keep focus in the editor when pressing anywhere else in the note (swatches, padding).
  const handleMouseDown = (event: MouseEvent<HTMLDivElement>) => {
    if (editing && !(event.target as Element).closest('.note-field')) event.preventDefault();
  };

  const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (event.currentTarget.contains(event.relatedTarget)) return;
    onActive(null);
    if (editing) onEdit(null);
  };

  const classes = ['review-note', editing && 'is-editing', quote && 'review-note--quoted']
    .filter(Boolean)
    .join(' ');
  const subject = note.figure ? 'figure' : 'note';
  const label = `${colorLabel(note.color, meaning)} ${subject} on page ${note.page}${highlight ? ' (on a highlight)' : ''}`;

  return (
    <div
      ref={rootRef}
      className={classes}
      data-note-id={note.id}
      data-note-color={note.color}
      role="group"
      aria-label={label}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: review notes are keyboard-focusable so their shortcuts work
      tabIndex={0}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      onMouseDown={handleMouseDown}
      onMouseEnter={() => onActive(note.id)}
      onMouseLeave={() => onActive(null)}
      onFocus={() => onActive(note.id)}
      onBlur={handleBlur}
    >
      <span className="review-note__dot" aria-hidden="true" />
      <div className="review-note__main">
        <ColorMeaningLabel color={note.color} />
        {note.figure && <FigurePreview pdf={pdf} page={note.page} rect={note.figure} />}
        {quote && (
          <blockquote
            className={`review-note__quote${highlight ? ' is-highlight' : ''}${linkDot ? ' has-link-dot' : ''}`}
            data-highlight-color={highlight?.color}
          >
            <MarkedText text={quote} terms={terms} />
          </blockquote>
        )}
        {editing ? (
          <NoteEditor note={note} rootRef={rootRef} onEdit={onEdit} onDeleteFocus={onDeleteFocus} />
        ) : (
          (note.text.trim() || !note.figure) && (
            <p className={`review-note__text${note.text.trim() ? '' : ' is-empty'}`}>
              {note.text.trim() ? <NoteText text={note.text} terms={terms} /> : 'Empty note'}
            </p>
          )
        )}
      </div>
      {!editing && (
        <button
          type="button"
          className="btn btn--ghost btn--icon btn--sm review-note__jump review-tooltip-end tooltip tooltip--below"
          data-tooltip="Show in book"
          aria-label={`Show ${subject} on page ${note.page} in the book`}
          onClick={() => jumpToNote(note)}
        >
          <ArrowUpRight />
        </button>
      )}
    </div>
  );
});

interface NoteEditorProps {
  note: MarginNote;
  rootRef: RefObject<HTMLDivElement | null>;
  onEdit(id: string | null): void;
  onDeleteFocus(id: string): void;
}

function NoteEditor({ note, rootRef, onEdit, onDeleteFocus }: NoteEditorProps) {
  const handleDelete = (event: MouseEvent<HTMLButtonElement>) => {
    // A keyboard-triggered click has no pointer position; keep keyboard users in the list.
    if (event.detail === 0) onDeleteFocus(note.id);
    onEdit(null);
    deleteNoteWithUndo(note);
  };

  return (
    <>
      <NoteTextField
        className="review-note__input"
        text={note.text}
        label={`Note text, page ${note.page}`}
        onChange={(text) => useNotesStore.getState().updateNote(note.id, { text })}
        onCommit={() => {
          onEdit(null);
          rootRef.current?.focus();
        }}
      />
      <div className="review-note__editbar">
        <NoteSwatches
          className="review-note__swatches"
          value={note.color}
          onChange={(color) => useNotesStore.getState().updateNote(note.id, { color })}
        />
        <span className="review-note__hint">
          <kbd className="kbd">Esc</kbd> to finish
        </span>
        <button type="button" className="btn btn--ghost btn--sm review-note__delete" onClick={handleDelete}>
          <Trash2 /> {note.figure ? 'Remove figure' : 'Delete'}
        </button>
      </div>
    </>
  );
}
