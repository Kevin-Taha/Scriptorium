import { memo, type FocusEvent, type KeyboardEvent, type MouseEvent } from 'react';
import { ArrowUpRight, Trash2 } from 'lucide-react';
import type { Highlight } from '@/lib/types';
import { deleteHighlightWithUndo } from './highlightActions';
import { useColorMeaning } from './colorKeyStore';
import { colorLabel } from './markIcons';
import { ColorMeaningLabel } from './ColorMark';
import { jumpToHighlightInBook } from './reviewActions';
import { MarkedText } from './ReviewText';
import './highlights.css';

interface ReviewHighlightProps {
  highlight: Highlight;
  /** Folded search words to mark in the passage. */
  terms: string[];
  onActive(id: string | null): void;
  onDeleteFocus(id: string): void;
}

/** A highlight that has no note: its passage as a quote, with a bar in the highlight's colour. */
export const ReviewHighlight = memo(function ReviewHighlight({
  highlight,
  terms,
  onActive,
  onDeleteFocus,
}: ReviewHighlightProps) {
  const meaning = useColorMeaning(highlight.color);
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.target !== event.currentTarget || event.key !== 'Enter') return;
    event.preventDefault();
    jumpToHighlightInBook(highlight);
  };

  const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) onActive(null);
  };

  const handleDelete = (event: MouseEvent<HTMLButtonElement>) => {
    // A keyboard-triggered click has no pointer position; keep keyboard users in the list.
    if (event.detail === 0) onDeleteFocus(highlight.id);
    deleteHighlightWithUndo(highlight);
  };

  return (
    <div
      className="review-note review-highlight"
      data-highlight-id={highlight.id}
      data-note-color={highlight.color}
      role="group"
      aria-label={`${colorLabel(highlight.color, meaning)} highlight on page ${highlight.page}`}
      // biome-ignore lint/a11y/noNoninteractiveTabindex: review highlights are keyboard-focusable so their shortcuts work
      tabIndex={0}
      onKeyDown={handleKeyDown}
      onMouseEnter={() => onActive(highlight.id)}
      onMouseLeave={() => onActive(null)}
      onFocus={() => onActive(highlight.id)}
      onBlur={handleBlur}
    >
      <span className="review-highlight__bar" aria-hidden="true" />
      <div className="review-highlight__main">
        <ColorMeaningLabel color={highlight.color} />
        <blockquote className="review-highlight__text">
          <MarkedText text={highlight.text} terms={terms} />
        </blockquote>
      </div>
      <div className="review-highlight__actions">
        <button
          type="button"
          className="btn btn--ghost btn--icon btn--sm tooltip tooltip--below"
          data-tooltip="Show in book"
          aria-label={`Show highlight on page ${highlight.page} in the book`}
          onClick={() => jumpToHighlightInBook(highlight)}
        >
          <ArrowUpRight />
        </button>
        <button
          type="button"
          className="btn btn--ghost btn--icon btn--sm review-tooltip-end tooltip tooltip--below"
          data-tooltip="Delete highlight"
          aria-label="Delete highlight"
          onClick={handleDelete}
        >
          <Trash2 />
        </button>
      </div>
    </div>
  );
});
