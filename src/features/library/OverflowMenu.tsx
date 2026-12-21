import { type ReactNode, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';

/** A “⋯” button and the popover of actions it opens. */
export function OverflowMenu({
  label,
  className = '',
  children,
}: {
  label: string;
  className?: string;
  /** Call `close` before acting; `opener` is where focus belongs afterwards. */
  children(close: () => void, opener: () => HTMLButtonElement | null): ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  return (
    // biome-ignore lint/a11y/noStaticElementInteractions: closes the menu on Escape or blur; the controls inside are buttons
    <div
      className={`overflow-menu ${className} ${open ? 'is-open' : ''}`}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOpen(false);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.stopPropagation();
          setOpen(false);
          button.current?.focus();
        }
      }}
    >
      <button
        type="button"
        ref={button}
        className="btn btn--icon btn--sm overflow-menu__button"
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <MoreHorizontal aria-hidden="true" />
      </button>
      {open && (
        <div className="overflow-menu__popover">
          {children(
            () => setOpen(false),
            () => button.current,
          )}
        </div>
      )}
    </div>
  );
}
