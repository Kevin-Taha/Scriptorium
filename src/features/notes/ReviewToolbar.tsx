import type { RefObject } from 'react';
import { ArrowLeft, Download, History, Search, Tags, X } from 'lucide-react';
import { ThemeMenu } from '@/app/ThemeMenu';
import { NOTE_COLORS, type NoteColor } from '@/lib/types';
import { ariaKeyShortcuts, keyLabel, withShortcut } from '../commands/keys';
import { ShortcutsButton } from '../navigation/ShortcutsDialog';
import { openColorKeyDialog } from './colorKeyDialogStore';
import { useColorMeanings } from './colorKeyStore';
import { colorLabel, meaningName } from './markIcons';
import { ColorMark } from './ColorMark';
import { NOTE_COLOR_LABELS } from './noteColors';
import { ReviewMore } from './ReviewMore';
import type { ReviewDensity } from './reviewDensity';
import { toggleColor, type ReviewFilters } from './reviewFilter';

interface ReviewToolbarProps {
  title: string;
  /** e.g. "3 notes and 2 highlights on 4 pages", or "5 of 12 notes and highlights on 2 pages" while filtering. */
  countText: string;
  /** Whether the book has any notes or highlights; filters and export only make sense when it does. */
  hasNotes: boolean;
  exportCount: number;
  colorCounts: Record<NoteColor, number>;
  filters: ReviewFilters;
  density: ReviewDensity;
  searchRef: RefObject<HTMLInputElement | null>;
  onJumpToLatest?(): void;
  onFiltersChange(filters: ReviewFilters): void;
  onDensityChange(density: ReviewDensity): void;
  onBack(): void;
  onExport(): void;
}

const DENSITIES: { id: ReviewDensity; label: string }[] = [
  { id: 'comfortable', label: 'Comfortable' },
  { id: 'dense', label: 'Dense' },
];

export function ReviewToolbar(props: ReviewToolbarProps) {
  const { title, countText, hasNotes, exportCount, colorCounts, filters, density, searchRef } = props;
  const { onJumpToLatest, onFiltersChange, onDensityChange, onBack, onExport } = props;

  const meanings = useColorMeanings();

  return (
    <header className="review__toolbar" role="toolbar" aria-label="Notes review">
      <button
        type="button"
        className="btn btn--ghost review__back tooltip tooltip--below"
        data-tooltip={withShortcut('Back to book', 'close-review')}
        aria-keyshortcuts={ariaKeyShortcuts('close-review')}
        onClick={onBack}
      >
        <ArrowLeft /> <span className="review__back-label">Back to book</span>
      </button>
      <span className="divider divider--vertical" aria-hidden="true" />
      <div className="review__heading">
        <h1 className="review__title" title={title}>
          Notes · {title}
        </h1>
        {hasNotes && (
          <p className="review__count" role="status">
            {countText}
          </p>
        )}
      </div>

      <span className="review__spacer" />

      {hasNotes && (
        <div className="review-search">
          <Search className="review-search__icon" aria-hidden="true" />
          <input
            ref={searchRef}
            className="input input--sm review-search__input"
            type="search"
            placeholder="Filter notes"
            aria-label="Filter notes"
            aria-keyshortcuts={ariaKeyShortcuts('filter-notes')}
            autoComplete="off"
            spellCheck={false}
            value={filters.query}
            onChange={(event) => onFiltersChange({ ...filters, query: event.target.value })}
            onKeyDown={(event) => {
              if (event.key !== 'Escape') return;
              event.preventDefault();
              event.stopPropagation();
              if (filters.query) onFiltersChange({ ...filters, query: '' });
              else event.currentTarget.blur();
            }}
          />
          {filters.query ? (
            <button
              type="button"
              className="review-search__clear"
              aria-label="Clear text filter"
              onClick={() => {
                onFiltersChange({ ...filters, query: '' });
                searchRef.current?.focus();
              }}
            >
              <X />
            </button>
          ) : (
            // biome-ignore lint/a11y/noAriaHiddenOnFocusable: <kbd> is not focusable; the hint is redundant for screen readers
            <kbd className="kbd review-search__hint" aria-hidden="true">
              {keyLabel('filter-notes')}
            </kbd>
          )}
        </div>
      )}

      <ReviewMore>
        {hasNotes && (
          <div className="review-colors" role="group" aria-label="Filter by color">
            {NOTE_COLORS.map((color) => {
              const active = filters.colors.includes(color);
              const count = colorCounts[color];
              return (
                <button
                  key={color}
                  type="button"
                  className={`chip review-chip tooltip tooltip--below${active ? ' is-active' : ''}`}
                  data-note-color={color}
                  data-tooltip={`${meaningName(meanings[color]) ?? NOTE_COLOR_LABELS[color]} · ${count}`}
                  aria-label={`${colorLabel(color, meanings[color])} notes and highlights (${count})`}
                  aria-pressed={active}
                  onClick={() => onFiltersChange({ ...filters, colors: toggleColor(filters.colors, color) })}
                >
                  <ColorMark
                    color={color}
                    fallback={<span className="review-chip__dot" aria-hidden="true" />}
                  />
                </button>
              );
            })}
          </div>
        )}

        {hasNotes && (
          <button
            type="button"
            className="btn btn--ghost btn--sm review__latest tooltip tooltip--below"
            data-tooltip="Jump to latest note or highlight"
            aria-label="Jump to latest note or highlight"
            disabled={!onJumpToLatest}
            onClick={onJumpToLatest}
          >
            <History /> Latest
          </button>
        )}

        {/* Offered before there is anything to filter, so it can be found from the start. */}
        <button
          type="button"
          className="btn btn--ghost btn--sm review__key tooltip tooltip--below"
          data-tooltip="Color key"
          aria-label="Edit color key"
          onClick={openColorKeyDialog}
        >
          <Tags /> <span className="review__key-label">Color key</span>
        </button>

        {hasNotes && (
          <div className="segmented" role="radiogroup" aria-label="Density">
            {DENSITIES.map(({ id, label }) => (
              <button
                key={id}
                type="button"
                role="radio"
                className="segmented__item"
                aria-checked={density === id}
                onClick={() => onDensityChange(id)}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        <ThemeMenu />
        {/* Near the toolbar's end, its tooltip aligns right so it stays in the window. */}
        <ShortcutsButton className="review-tooltip-end" />

        {hasNotes && (
          <button
            type="button"
            className="btn review__export review-tooltip-end tooltip tooltip--below"
            aria-label="Export Markdown"
            data-tooltip="Exports all notes and highlights, ignoring filters"
            disabled={exportCount === 0}
            onClick={onExport}
          >
            <Download /> <span className="review__export-label">Export Markdown</span>
          </button>
        )}
      </ReviewMore>
    </header>
  );
}
