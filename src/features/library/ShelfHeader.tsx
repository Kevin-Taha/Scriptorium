import { type PointerEvent, useState } from 'react';
import { ChevronDown, GripVertical } from 'lucide-react';
import { OverflowMenu } from './OverflowMenu';
import { ShelfNameForm } from './ShelfNameForm';

/** A shelf's name, which folds it, and the ways to rename, move or delete it. */
export function ShelfHeader({
  name,
  count,
  open,
  searching,
  confirmsDelete,
  onToggle,
  onDragStart,
  onRename,
  onRenameDone,
  onMoveUp,
  onMoveDown,
  onDelete,
}: {
  name: string;
  count: number;
  open: boolean;
  /** Search holds every shelf open and still. */
  searching: boolean;
  confirmsDelete: boolean;
  onToggle(): void;
  onDragStart(event: PointerEvent): void;
  onRename(name: string): void;
  /** The name field has closed, however it was left. */
  onRenameDone(): void;
  /** Absent for the first shelf. */
  onMoveUp?(): void;
  /** Absent for the last shelf. */
  onMoveDown?(): void;
  onDelete(): void;
}) {
  const [renaming, setRenaming] = useState(false);
  const closeForm = () => {
    setRenaming(false);
    onRenameDone();
  };
  const startDrag = searching ? undefined : onDragStart;

  if (renaming)
    return (
      <div className="shelf__header">
        <ShelfNameForm
          initial={name}
          submitLabel="Rename"
          onSubmit={(next) => {
            onRename(next);
            closeForm();
          }}
          onCancel={closeForm}
        />
      </div>
    );
  return (
    <div className="shelf__header">
      {!searching && (
        // Pointer only: the shelf's menu moves it from the keyboard.
        <span className="shelf__grip" aria-hidden="true" onPointerDown={startDrag}>
          <GripVertical />
        </span>
      )}
      <h3 className="shelf__title">
        <button
          type="button"
          className="shelf__toggle"
          aria-expanded={open}
          aria-disabled={searching || undefined}
          onPointerDown={startDrag}
          onClick={() => !searching && onToggle()}
        >
          <ChevronDown aria-hidden="true" />
          {name}
        </button>
      </h3>
      <span className="shelf__count">{count}</span>
      <OverflowMenu label={`Options for the shelf ${name}`} className="shelf__menu">
        {(close) => {
          const item = (label: string, act: () => void) => (
            <button
              type="button"
              onClick={() => {
                close();
                act();
              }}
            >
              {label}
            </button>
          );
          return (
            <>
              {item('Rename…', () => setRenaming(true))}
              {onMoveUp && item('Move shelf up', onMoveUp)}
              {onMoveDown && item('Move shelf down', onMoveDown)}
              {item(confirmsDelete ? 'Delete shelf…' : 'Delete shelf', onDelete)}
            </>
          );
        }}
      </OverflowMenu>
    </div>
  );
}
