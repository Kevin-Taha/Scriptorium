import { type PointerEvent as ReactPointerEvent, useCallback, useEffect, useRef, useState } from 'react';
import type { DocId } from '@/lib/types';

/**
 * Dragging a book to a new place. Built on pointer events rather than HTML drag and drop, which
 * doesn't work on touch screens and would set off the library's "drop your PDFs here" overlay.
 *
 * A mouse drag starts after a few pixels of movement; a finger has to rest on the book first, so
 * swiping over the covers still scrolls. The page isn't rearranged until the drop: a mark shows
 * where the book will land.
 */

/** Where a dragged book would land: a shelf (null: not on one), and the book it would go before. */
export interface DropTarget {
  shelfId: string | null;
  beforeId: DocId | null;
  /** The card that shows the insertion mark, and on which side. */
  mark?: { id: DocId; side: 'before' | 'after' };
}

const MOUSE_SLOP = 6;
const TOUCH_SLOP = 10;
const TOUCH_HOLD_MS = 350;
const EDGE = 80;

/** Books and shelves are found by these attributes: `data-book-id` and `data-shelf` ('' for none). */
function targetAt(x: number, y: number, dragged: DocId): DropTarget | null | 'keep' {
  const element = document.elementFromPoint(x, y);
  const section = element?.closest<HTMLElement>('[data-shelf]');
  if (!section) return null;
  const shelfId = section.dataset.shelf || null;
  const cards = [...section.querySelectorAll<HTMLElement>('[data-book-id]')];
  const card = element?.closest<HTMLElement>('[data-book-id]');
  if (!card) {
    // In the gap between two covers, hold the last answer rather than jumping to the end.
    return element?.closest('.library__grid') && cards.length > 0 ? 'keep' : { shelfId, beforeId: null };
  }
  const id = card.dataset.bookId as DocId;
  if (id === dragged) return null;
  const rect = card.getBoundingClientRect();
  const side = x < rect.left + rect.width / 2 ? 'before' : 'after';
  const others = cards.map((c) => c.dataset.bookId as DocId).filter((other) => other !== dragged);
  const beforeId = side === 'before' ? id : (others[others.indexOf(id) + 1] ?? null);
  return { shelfId, beforeId, mark: { id, side } };
}

export function useBookDrag(onDrop: (id: DocId, target: DropTarget) => void) {
  const [dragged, setDragged] = useState<DocId | null>(null);
  const [target, setTarget] = useState<DropTarget | null>(null);
  const ghost = useRef<HTMLDivElement>(null);
  const point = useRef({ x: 0, y: 0 });
  const stop = useRef<(() => void) | null>(null);
  const drop = useRef(onDrop);
  useEffect(() => {
    drop.current = onDrop;
  });
  useEffect(() => () => stop.current?.(), []);

  const placeGhost = useCallback(() => {
    if (ghost.current)
      ghost.current.style.transform = `translate(${point.current.x}px, ${point.current.y}px)`;
  }, []);

  const start = useCallback(
    (id: DocId, event: ReactPointerEvent) => {
      if (event.button !== 0 || !event.isPrimary) return;
      stop.current?.();
      const touch = event.pointerType === 'touch';
      const pointerId = event.pointerId;
      const origin = { x: event.clientX, y: event.clientY };
      point.current = origin;
      let active = false;
      let current: DropTarget | null = null;
      let frame = 0;

      const retarget = () => {
        const next = targetAt(point.current.x, point.current.y, id);
        if (next === 'keep') return;
        current = next;
        setTarget(next);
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
        setDragged(id);
        document.documentElement.classList.add('is-moving-book');
        frame = requestAnimationFrame(() => {
          placeGhost();
          scroll();
        });
      };
      const hold = touch ? window.setTimeout(activate, TOUCH_HOLD_MS) : 0;

      const finish = (commit: boolean) => {
        window.clearTimeout(hold);
        cancelAnimationFrame(frame);
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', cancel);
        window.removeEventListener('keydown', key, true);
        window.removeEventListener('blur', cancel);
        window.removeEventListener('touchmove', holdStill);
        window.removeEventListener('contextmenu', noMenu, true);
        document.documentElement.classList.remove('is-moving-book');
        stop.current = null;
        setDragged(null);
        setTarget(null);
        if (!active) return;
        // Releasing after a drag must not also open the book.
        const swallow = (click: MouseEvent) => {
          click.stopPropagation();
          click.preventDefault();
        };
        window.addEventListener('click', swallow, true);
        window.setTimeout(() => window.removeEventListener('click', swallow, true), 0);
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
      const key = (e: KeyboardEvent) => {
        if (e.key !== 'Escape' || !active) return;
        e.preventDefault();
        e.stopPropagation();
        finish(false);
      };
      const holdStill = (e: TouchEvent) => {
        if (active && e.cancelable) e.preventDefault();
      };
      // A long press would otherwise open the system's context menu mid-drag.
      const noMenu = (e: Event) => {
        if (touch) e.preventDefault();
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', cancel);
      window.addEventListener('keydown', key, true);
      window.addEventListener('blur', cancel);
      window.addEventListener('touchmove', holdStill, { passive: false });
      window.addEventListener('contextmenu', noMenu, true);
      stop.current = () => finish(false);
    },
    [placeGhost],
  );

  return { dragged, target, ghost, start };
}
