import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useRef, useState } from 'react';
import type { DocId } from '@/lib/types';

/**
 * Dragging a book or a shelf to a new place. Built on pointer events rather than HTML drag and drop, which
 * doesn't work on touch screens and would set off the library's "drop your PDFs here" overlay.
 *
 * A mouse drag starts after a few pixels of movement; a finger has to rest on the book first, so
 * swiping over the covers still scrolls. The page isn't rearranged until the drop: a mark shows
 * where it will land.
 */

/** Where a dragged book would land: a shelf (null: not on one), and the book it would go before. */
export interface DropTarget {
  shelfId: string | null;
  beforeId: DocId | null;
  /** The card that shows the insertion mark, and on which side. */
  mark?: { id: DocId; side: 'before' | 'after' };
}

export interface ShelfTarget {
  /** The shelf the dragged one would go before; null for the end. */
  beforeId: string | null;
}

const MOUSE_SLOP = 6;
const TOUCH_SLOP = 10;
const TOUCH_HOLD_MS = 350;
const EDGE = 80;

/** How far `value` lies outside the span from `start` to `end`. */
const outside = (value: number, start: number, end: number) => Math.max(start - value, value - end, 0);

/**
 * Books and shelves are found by these attributes: `data-book-id` and `data-shelf` ('' for none).
 * A shelf is picked by height alone, so its whole row catches a book, empty space included.
 */
export function bookTargetAt(x: number, y: number, dragged: DocId): DropTarget | null {
  const section = [...document.querySelectorAll<HTMLElement>('[data-shelf]')].find((element) => {
    const { top, bottom } = element.getBoundingClientRect();
    return y >= top && y <= bottom;
  });
  if (!section) return null;
  const shelfId = section.dataset.shelf || null;
  const cards = [...section.querySelectorAll<HTMLElement>('[data-book-id]')].map((card) => ({
    id: card.dataset.bookId as DocId,
    rect: card.getBoundingClientRect(),
  }));
  // An empty or folded shelf, or its heading: the book goes to the end.
  if (cards.length === 0 || y < cards[0].rect.top) return { shelfId, beforeId: null };

  // Otherwise the nearest cover decides: first by row, then along it.
  const rows = (c: (typeof cards)[number]) => outside(y, c.rect.top, c.rect.bottom);
  const along = (c: (typeof cards)[number]) => outside(x, c.rect.left, c.rect.right);
  const closer = (a: (typeof cards)[number], b: (typeof cards)[number]) =>
    (rows(a) - rows(b) || along(a) - along(b)) < 0 ? a : b;
  const { id, rect } = cards.reduce(closer);
  if (id === dragged) return null;
  // A list reads downwards, a grid of covers across.
  const listed = section.querySelector('.library__grid--list') !== null;
  const before = listed ? y < rect.top + rect.height / 2 : x < rect.left + rect.width / 2;
  const side = before ? 'before' : 'after';
  const others = cards.map((c) => c.id).filter((other) => other !== dragged);
  const beforeId = side === 'before' ? id : (others[others.indexOf(id) + 1] ?? null);
  return { shelfId, beforeId, mark: { id, side } };
}

/** Where a dragged shelf would go: before the first shelf whose middle is below the pointer. */
export function shelfTargetAt(_x: number, y: number, dragged: string): ShelfTarget | null {
  const shelves = [...document.querySelectorAll<HTMLElement>('[data-shelf]:not([data-shelf=""])')];
  const next = shelves.find((shelf) => {
    const { top, bottom } = shelf.getBoundingClientRect();
    return y < (top + bottom) / 2;
  });
  const beforeId = next?.dataset.shelf ?? null;
  return beforeId === dragged ? null : { beforeId };
}

/** Follows a drag from a pointer press; `locate` says what lies under the pointer. */
export function useDrag<T>(
  locate: (x: number, y: number, dragged: string) => T | null,
  onDrop: (id: string, target: T) => void,
) {
  const [dragged, setDragged] = useState<string | null>(null);
  const [target, setTarget] = useState<T | null>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const point = useRef({ x: 0, y: 0 });
  const stop = useRef<(() => void) | null>(null);
  const drop = useRef(onDrop);
  useEffect(() => {
    drop.current = onDrop;
  });
  useEffect(() => () => stop.current?.(), []);
  // Holds the page still while a finger drags. Listening from the start, not from the press,
  // because iOS Safari can ignore a listener added once a touch has begun.
  const held = useRef(false);
  useEffect(() => {
    const holdStill = (e: TouchEvent) => {
      if (held.current && e.cancelable) e.preventDefault();
    };
    window.addEventListener('touchmove', holdStill, { passive: false });
    return () => window.removeEventListener('touchmove', holdStill);
  }, []);

  const placeGhost = useCallback(() => {
    if (ghost.current)
      ghost.current.style.transform = `translate(${point.current.x}px, ${point.current.y}px)`;
  }, []);

  const start = useCallback(
    (id: string, event: ReactPointerEvent) => {
      if (event.button !== 0 || !event.isPrimary) return;
      stop.current?.();
      const touch = event.pointerType === 'touch';
      const pointerId = event.pointerId;
      const origin = { x: event.clientX, y: event.clientY };
      point.current = origin;
      let active = false;
      let current: T | null = null;
      let frame = 0;

      const retarget = () => {
        current = locate(point.current.x, point.current.y, id);
        setTarget(current);
      };
      // Nearing the top or bottom of the window scrolls the rest of the library into reach.
      const scroll = () => {
        const { y } = point.current;
        const speed = y < EDGE ? y - EDGE : y > window.innerHeight - EDGE ? y - window.innerHeight + EDGE : 0;
        if (speed) {
          window.scrollBy({ top: speed / 4, behavior: 'instant' });
          retarget();
        }
        frame = requestAnimationFrame(scroll);
      };
      const activate = () => {
        active = true;
        held.current = true;
        setDragged(id);
        document.documentElement.classList.add('is-moving-book');
        frame = requestAnimationFrame(() => {
          placeGhost();
          scroll();
        });
      };
      const hold = touch ? window.setTimeout(activate, TOUCH_HOLD_MS) : 0;

      /** `stillDown`: the drag was called off while the button is held, so its click is yet to come. */
      const finish = (commit: boolean, stillDown = false) => {
        window.clearTimeout(hold);
        cancelAnimationFrame(frame);
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', cancel);
        window.removeEventListener('keydown', key, true);
        window.removeEventListener('blur', blur);
        window.removeEventListener('contextmenu', noMenu, true);
        document.documentElement.classList.remove('is-moving-book');
        stop.current = null;
        held.current = false;
        setDragged(null);
        setTarget(null);
        if (!active) return;
        // Releasing after a drag must not also open the book.
        const swallow = (click: MouseEvent) => {
          click.stopPropagation();
          click.preventDefault();
        };
        window.addEventListener('click', swallow, true);
        const release = () => {
          window.removeEventListener('pointerup', release, true);
          window.removeEventListener('pointerdown', release, true);
          window.setTimeout(() => window.removeEventListener('click', swallow, true), 0);
        };
        if (stillDown) {
          // A press also ends the wait, in case the button was let go outside the window.
          window.addEventListener('pointerup', release, true);
          window.addEventListener('pointerdown', release, true);
        } else release();
        if (commit && current) drop.current(id, current);
      };
      const move = (e: PointerEvent) => {
        if (e.pointerId !== pointerId) return;
        point.current = { x: e.clientX, y: e.clientY };
        const travelled = Math.hypot(e.clientX - origin.x, e.clientY - origin.y);
        if (!active) {
          if (touch) {
            if (travelled > TOUCH_SLOP) finish(false);
            return;
          }
          if (travelled < MOUSE_SLOP) return;
          activate();
        }
        placeGhost();
        retarget();
      };
      const up = (e: PointerEvent) => {
        if (e.pointerId !== pointerId) return;
        if (active) {
          point.current = { x: e.clientX, y: e.clientY };
          retarget();
        }
        finish(true);
      };
      const cancel = () => finish(false);
      const blur = () => finish(false, true);
      const key = (e: KeyboardEvent) => {
        if (e.key !== 'Escape' || !active) return;
        e.preventDefault();
        e.stopPropagation();
        finish(false, true);
      };
      // A long press would otherwise open the system's context menu mid-drag.
      const noMenu = (e: Event) => {
        if (touch) e.preventDefault();
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', cancel);
      window.addEventListener('keydown', key, true);
      window.addEventListener('blur', blur);
      window.addEventListener('contextmenu', noMenu, true);
      stop.current = () => finish(false);
    },
    [placeGhost, locate],
  );

  return { dragged, target, ghost, start };
}
