import type { Ref } from 'react';
import { FolderPlus, LayoutGrid, List, Search } from 'lucide-react';
import type { LibrarySort } from '@/lib/types';
import type { LibraryViewMode } from './viewPrefs';

const SORT_LABELS: Record<LibrarySort, string> = {
  recent: 'Recently opened',
  title: 'Title',
  custom: 'My order',
};

const VIEWS = [
  ['covers', 'Covers', LayoutGrid],
  ['list', 'List', List],
] as const;

/** Search, covers or list, sort and "New shelf". */
export function LibraryToolbar({
  search,
  onSearch,
  view,
  onView,
  sort,
  onSort,
  newShelfButton,
  onNewShelf,
}: {
  search: string;
  onSearch(search: string): void;
  view: LibraryViewMode;
  onView(view: LibraryViewMode): void;
  sort: LibrarySort;
  onSort(sort: LibrarySort): void;
  newShelfButton: Ref<HTMLButtonElement>;
  onNewShelf(): void;
}) {
  return (
    <div className="library__tools">
      <label className="library__search">
        <Search aria-hidden="true" />
        <input
          type="search"
          className="input"
          aria-label="Search your books"
          placeholder="Search"
          value={search}
          onChange={(event) => onSearch(event.currentTarget.value)}
          onKeyDown={(event) => {
            if (event.key === 'Escape') onSearch('');
          }}
        />
      </label>
      <fieldset className="library__view" aria-label="Show books as">
        {VIEWS.map(([mode, label, Icon]) => (
          <button
            key={mode}
            type="button"
            className="btn btn--icon tooltip tooltip--below"
            data-tooltip={label}
            aria-label={label}
            aria-pressed={view === mode}
            onClick={() => onView(mode)}
          >
            <Icon aria-hidden="true" />
          </button>
        ))}
      </fieldset>
      <label className="library__sort">
        <span>Sort</span>
        <select value={sort} onChange={(event) => onSort(event.currentTarget.value as LibrarySort)}>
          {Object.entries(SORT_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <button ref={newShelfButton} type="button" className="btn" onClick={onNewShelf}>
        <FolderPlus aria-hidden="true" />
        New shelf
      </button>
    </div>
  );
}
