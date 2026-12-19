import { type ReactNode, useEffect, useId, useRef, useState } from 'react';
import { MoreHorizontal } from 'lucide-react';

/** Below this the review toolbar can't hold its controls; review.css uses the same width. */
const NARROW_QUERY = '(max-width: 760px)';

/** Controls that open something else, so the menu gets out of their way. */
const CLOSES_MENU = '.review__key, .review__export, .review-tooltip-end';

/**
 * The review toolbar's secondary controls. In a wide window they sit in the toolbar as usual (the
 * panel is `display: contents`); in a narrow one they move into a menu behind a More button.
 */
export function ReviewMore({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const outside = (event: Event) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    // Captured on the document, so Esc closes the menu instead of leaving the review.
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      buttonRef.current?.focus();
    };
    const narrow = window.matchMedia?.(NARROW_QUERY);
    const onWidthChange = () => setOpen(false);
    document.addEventListener('pointerdown', outside);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', onKeyDown, true);
    narrow?.addEventListener('change', onWidthChange);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', onKeyDown, true);
      narrow?.removeEventListener('change', onWidthChange);
    };
  }, [open]);

  return (
    <div className="review-more" ref={rootRef}>
      <button
        type="button"
        ref={buttonRef}
        className="btn btn--ghost btn--icon review-more__button"
        aria-label="More"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        <MoreHorizontal />
      </button>
      <div
        id={panelId}
        className={`review-more__panel${open ? ' is-open' : ''}`}
        // Before the control acts, so a dialog it opens returns focus to a button that's still shown.
        onClickCapture={(event) => {
          if (!open || !(event.target as Element).closest(CLOSES_MENU)) return;
          buttonRef.current?.focus();
          setOpen(false);
        }}
      >
        {children}
      </div>
    </div>
  );
}
