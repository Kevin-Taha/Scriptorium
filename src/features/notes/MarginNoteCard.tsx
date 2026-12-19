import {
  memo,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
} from 'react';
import { Image, Trash2 } from 'lucide-react';
import type { MarginNote, NoteColor } from '@/lib/types';
import { useHighlightUiStore } from './highlightUi';
import { useHighlight } from './highlightsStore';
import { NOTE_ATTACH_OFFSET, type NotePlacement } from './layoutNotes';
import { useColorMeaning } from './colorKeyStore';
import { colorLabel, meaningName } from './markIcons';
import { ColorMark, ColorMeaningLabel } from './ColorMark';
import { deleteNoteWithUndo, isEmptyNote } from './noteActions';
import { useIsNotePulsing } from './noteFocus';
import { ColorKeyButton } from './ColorKeyEntry';
import { useColorKeyDialogStore } from './colorKeyDialogStore';
import { NoteSwatches } from './NoteSwatches';
import { NoteText } from './NoteText';
import { NoteTextField } from './NoteTextField';
import { useNotesStore } from './notesStore';
import './highlights.css';

const COLLAPSED_LINES = 6;
const FALLBACK_LINE_HEIGHT = 20.25;

interface MarginNoteCardProps {
  note: MarginNote;
  placement: NotePlacement;
  /** Reports the card's natural (uncompacted) height whenever it changes. */
  onMeasure(id: string, height: number): void;
  /** A compact card was expanded in place; keep it from being compacted again. */
  onExpand(id: string): void;
  onCollapse(id: string): void;
}

interface BodyMetrics {
  natural: number;
  limit: number;
}

/** A margin note: anchor dot on the page edge, leader (and tether), and the card itself. */
export const MarginNoteCard = memo(function MarginNoteCard({
  note,
  placement,
  onMeasure,
  onExpand,
  onCollapse,
}: MarginNoteCardProps) {
  const editing = useNotesStore((s) => s.editingId === note.id);
  const pulsing = useIsNotePulsing(note.id);
  const highlight = useHighlight(note.highlightId);
  const meaning = useColorMeaning(note.color);
  const highlightMeaning = useColorMeaning(highlight?.color ?? note.color);
  const [startedEditing] = useState(editing);
  const [ready, setReady] = useState(false);
  const [bodyExpanded, setBodyExpanded] = useState(false);
  const [bodyMetrics, setBodyMetrics] = useState<BodyMetrics | null>(null);
  const [paletteOpen, setPaletteOpen] = useState(false);

  const cardRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLDivElement>(null);
  const paletteTriggerRef = useRef<HTMLButtonElement>(null);

  const compact = placement.compact && !editing;
  const hasText = note.text.length > 0;

  // Transitions stay off until the card has been painted once in its final place.
  useEffect(() => {
    const frame = requestAnimationFrame(() => setReady(true));
    return () => cancelAnimationFrame(frame);
  }, []);

  // Report the natural height, which is unaffected by compacting (the content is only hidden).
  useLayoutEffect(() => {
    const content = contentRef.current;
    if (!content) return;
    const report = () => onMeasure(note.id, content.offsetHeight);
    report();
    const observer = new ResizeObserver(report);
    observer.observe(content);
    return () => observer.disconnect();
  }, [note.id, onMeasure]);

  // Track whether the body exceeds its six-line collapsed height.
  const showsText = hasText && !editing;
  useLayoutEffect(() => {
    const text = textRef.current;
    if (!text) return;
    const measure = () => {
      const lineHeight = parseFloat(getComputedStyle(text).lineHeight) || FALLBACK_LINE_HEIGHT;
      const next = { natural: text.offsetHeight, limit: lineHeight * COLLAPSED_LINES };
      setBodyMetrics((prev) =>
        prev && prev.natural === next.natural && prev.limit === next.limit ? prev : next,
      );
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(text);
    return () => observer.disconnect();
  }, [showsText]);

  // Entering edit mode (the editor focuses itself, caret at the end): keep the card on screen.
  useEffect(() => {
    if (!editing) return;
    const frame = requestAnimationFrame(() => cardRef.current?.scrollIntoView({ block: 'nearest' }));
    return () => cancelAnimationFrame(frame);
  }, [editing]);

  // Dismiss the color menu on an outside press (focus may never have entered the card).
  useEffect(() => {
    if (!paletteOpen) return;
    const dismiss = (e: PointerEvent) => {
      if (!cardRef.current?.contains(e.target as Node)) setPaletteOpen(false);
    };
    document.addEventListener('pointerdown', dismiss, true);
    return () => document.removeEventListener('pointerdown', dismiss, true);
  }, [paletteOpen]);

  const finishEditing = useCallback(() => {
    const { notes, editingId, setEditing, deleteNote } = useNotesStore.getState();
    const current = notes.find((n) => n.id === note.id);
    if (!current) return;
    if (isEmptyNote(current)) deleteNote(note.id);
    else if (editingId === note.id) setEditing(null);
  }, [note.id]);

  // If the page scrolls out of the viewer's render window mid-edit, commit instead of
  // leaving a stale editor to grab focus and scroll when the page comes back. A card that
  // was only replaced (the margin switching between column and rail) keeps editing.
  useEffect(() => {
    const card = cardRef.current;
    return () => {
      requestAnimationFrame(() => {
        if (!card || card.isConnected || useNotesStore.getState().editingId !== note.id) return;
        const replacement = document.querySelector(`.margin-note[data-note-id="${CSS.escape(note.id)}"]`);
        if (!replacement) finishEditing();
      });
    };
  }, [note.id, finishEditing]);

  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    // Switching windows blurs without leaving the card; the editor is still in use.
    if (!document.hasFocus()) return;
    // The color key opens over the card; an empty note mustn't be discarded meanwhile.
    if (useColorKeyDialogStore.getState().open) return;
    setBodyExpanded(false);
    setPaletteOpen(false);
    onCollapse(note.id);
    if (editing) finishEditing();
  };

  const onCardKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape' && paletteOpen) {
      e.stopPropagation();
      setPaletteOpen(false);
      paletteTriggerRef.current?.focus();
      return;
    }
    if (editing || e.target !== e.currentTarget) return;
    if (e.key === 'Enter') {
      e.preventDefault();
      if (compact) onExpand(note.id);
      else useNotesStore.getState().setEditing(note.id);
    } else if (e.key === 'Delete') {
      e.preventDefault();
      deleteNoteWithUndo(note);
    }
  };

  const commit = () => {
    finishEditing();
    cardRef.current?.focus();
  };

  const onCardClick = (e: MouseEvent<HTMLDivElement>) => {
    if (editing || (e.target as Element).closest('button, .note-field')) return;
    if (compact) {
      onExpand(note.id);
      return;
    }
    // A drag-selection inside the card is for copying, not editing.
    if (window.getSelection()?.toString()) return;
    useNotesStore.getState().setEditing(note.id);
  };

  // In edit mode, presses on the card chrome must not steal focus from the editor.
  const onCardMouseDown = (e: MouseEvent<HTMLDivElement>) => {
    if (editing && !(e.target as Element).closest('.note-field, button')) e.preventDefault();
  };

  const setColor = (color: NoteColor) => {
    useNotesStore.getState().updateNote(note.id, { color });
    setPaletteOpen(false);
  };

  const anchor = Math.round(placement.anchor);
  const top = Math.round(placement.top);
  const attach = top + NOTE_ATTACH_OFFSET;
  const tetherDown = attach > anchor;
  const clamped = bodyMetrics !== null && bodyMetrics.natural > bodyMetrics.limit + 1;
  const bodyStyle = bodyExpanded && bodyMetrics ? { maxHeight: bodyMetrics.natural } : undefined;
  const colorName = colorLabel(note.color, meaning);
  const meant = meaningName(meaning);

  const classes = ['margin-note'];
  if (compact) classes.push('is-compact');
  if (editing) classes.push('is-editing');
  if (pulsing) classes.push('is-pulsing');
  if (startedEditing) classes.push('is-new');
  if (paletteOpen) classes.push('has-palette');

  return (
    <div className="margin-note-slot" data-note-color={note.color} data-ready={ready || undefined}>
      <span
        className="margin-note__anchor"
        style={{ top: anchor }}
        aria-hidden="true"
        onClick={() => cardRef.current?.focus()}
      />
      {placement.displaced ? (
        // A displaced card is reached by a soft S-curve from its anchor. The path is drawn in a
        // unit box stretched over the gap, so it glides with the card like a plain line would.
        <svg
          className="margin-note__tether"
          style={{ top: Math.min(anchor, attach), height: Math.abs(attach - anchor) }}
          viewBox="0 0 100 100"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <path d={tetherDown ? 'M0 0C50 0 50 100 100 100' : 'M0 100C50 100 50 0 100 0'} />
        </svg>
      ) : (
        <span className="margin-note__leader" style={{ top: attach }} aria-hidden="true" />
      )}

      <div
        ref={cardRef}
        className={classes.join(' ')}
        data-note-color={note.color}
        data-note-id={note.id}
        role="group"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: note cards are keyboard-focusable so their shortcuts work
        tabIndex={0}
        aria-label={`${note.figure ? 'Figure' : 'Note'} on page ${note.page}${meant ? `, ${meant}` : ''}${highlight ? `, on a ${colorLabel(highlight.color, highlightMeaning).toLowerCase()} highlight` : ''}`}
        style={{ top }}
        onBlur={onBlur}
        onKeyDown={onCardKeyDown}
        onClick={onCardClick}
        onMouseDown={onCardMouseDown}
        onPointerEnter={() => highlight && useHighlightUiStore.getState().setLinkedHover(highlight.id)}
        onPointerLeave={() => highlight && useHighlightUiStore.getState().setLinkedHover(null)}
      >
        {compact && (
          <span className="margin-note__preview">
            <ColorMark color={note.color} />
            {note.text ? <NoteText text={note.text} /> : (note.quote ?? (note.figure ? 'Figure' : null))}
          </span>
        )}

        <div ref={contentRef} className="margin-note__content">
          {!editing && (
            <div className="margin-note__actions">
              <button
                ref={paletteTriggerRef}
                type="button"
                className="margin-note__action margin-note__action--color tooltip"
                data-tooltip="Change color"
                aria-label={`Change color (currently ${colorName})`}
                aria-haspopup="true"
                aria-expanded={paletteOpen}
                onClick={() => setPaletteOpen((open) => !open)}
              >
                <span className="margin-note__action-dot" />
              </button>
              <button
                type="button"
                className="margin-note__action tooltip"
                data-tooltip={note.figure ? 'Remove figure' : 'Delete note'}
                aria-label={note.figure ? 'Remove figure' : 'Delete note'}
                onClick={() => deleteNoteWithUndo(note)}
              >
                <Trash2 />
              </button>
              {paletteOpen && (
                <NoteSwatches className="margin-note__palette" value={note.color} onChange={setColor} />
              )}
            </div>
          )}

          <ColorMeaningLabel color={note.color} />
          {note.figure && (
            <p className="figure-label">
              <Image aria-hidden="true" /> Figure
            </p>
          )}
          {note.quote && (
            <blockquote
              className={`margin-note__quote${highlight ? ' is-linked' : ''}`}
              data-highlight-color={highlight?.color}
            >
              {note.quote}
            </blockquote>
          )}

          {editing ? (
            <>
              <NoteTextField
                className="margin-note__input"
                text={note.text}
                label={`Note text, page ${note.page}`}
                onChange={(text) => useNotesStore.getState().updateNote(note.id, { text })}
                onCommit={commit}
              />
              <div className="margin-note__footer">
                <NoteSwatches value={note.color} onChange={setColor} />
                <ColorKeyButton className="margin-note__action margin-note__key" />
                <button
                  type="button"
                  className="margin-note__action tooltip"
                  data-tooltip={note.figure ? 'Remove figure' : 'Delete note'}
                  aria-label={note.figure ? 'Remove figure' : 'Delete note'}
                  onMouseDown={(e) => e.preventDefault()}
                  onClick={() => deleteNoteWithUndo(note)}
                >
                  <Trash2 />
                </button>
              </div>
            </>
          ) : (
            hasText && (
              <>
                <div
                  className={`margin-note__body${clamped && !bodyExpanded ? ' is-clamped' : ''}`}
                  style={bodyStyle}
                >
                  <div ref={textRef} className="margin-note__text">
                    <NoteText text={note.text} />
                  </div>
                </div>
                {clamped && !bodyExpanded && (
                  <button
                    type="button"
                    className="margin-note__more"
                    onClick={() => {
                      setBodyExpanded(true);
                      cardRef.current?.focus({ preventScroll: true });
                    }}
                  >
                    Show more
                  </button>
                )}
              </>
            )
          )}
        </div>
      </div>
    </div>
  );
});
