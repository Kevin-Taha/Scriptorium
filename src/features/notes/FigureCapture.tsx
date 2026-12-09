import {
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { PageRect } from '@/lib/types';
import { clamp } from '@/lib/util';
import './figures.css';

export interface FigureSelection {
  page: number;
  rect: PageRect;
}

interface Point {
  x: number;
  y: number;
}

const MIN_DRAG_PX = 12;

export function figureBounds(rect: PageRect): CSSProperties {
  return {
    left: `${rect.x * 100}%`,
    top: `${rect.y * 100}%`,
    width: `${rect.w * 100}%`,
    height: `${rect.h * 100}%`,
  };
}

export function FigureCaptureControls({
  selected,
  onCancel,
  onOutside,
  onSave,
}: {
  selected: boolean;
  onCancel(): void;
  onOutside?(): void;
  onSave(edit: boolean): void;
}) {
  const cancel = useRef<HTMLButtonElement>(null);
  const save = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => {
    (selected ? save : cancel).current?.focus({ preventScroll: true });
  }, [selected]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.isComposing) return;
      event.stopPropagation();
      onCancel();
    };
    document.addEventListener('keydown', onKeyDown, true);
    return () => document.removeEventListener('keydown', onKeyDown, true);
  }, [onCancel]);

  useEffect(() => {
    if (!onOutside) return;
    const dismiss = (event: PointerEvent) => {
      const target = event.target;
      if (
        target instanceof Element &&
        !panel.current?.contains(target) &&
        !target.closest('.page-sheet__figure')
      ) {
        onOutside();
      }
    };
    document.addEventListener('pointerdown', dismiss, true);
    return () => document.removeEventListener('pointerdown', dismiss, true);
  }, [onOutside]);

  return (
    <div ref={panel} className="popover figure-capture" role="group" aria-label="Capture figure">
      {!selected && (
        <p className="figure-capture__hint" role="status">
          Drag around a figure
        </p>
      )}
      <button ref={cancel} type="button" className="btn btn--ghost btn--sm" onClick={onCancel}>
        Cancel
      </button>
      {selected && (
        <>
          <button ref={save} type="button" className="btn btn--sm" onClick={() => onSave(false)}>
            Save figure
          </button>
          <button type="button" className="btn btn--sm" onClick={() => onSave(true)}>
            Add note
          </button>
        </>
      )}
    </div>
  );
}

export function FigureCaptureSurface({
  page,
  rect,
  onSelect,
}: {
  page: number;
  rect?: PageRect;
  onSelect(selection: FigureSelection | null): void;
}) {
  const drag = useRef<{ id: number; start: Point } | null>(null);
  const [draft, setDraft] = useState<PageRect | null>(null);

  const setEnd = (event: ReactPointerEvent<HTMLDivElement>, done: boolean) => {
    if (drag.current?.id !== event.pointerId) return;
    const box = event.currentTarget.getBoundingClientRect();
    const end = pointInPage(event, box);
    const { start } = drag.current;
    const x = Math.min(start.x, end.x);
    const y = Math.min(start.y, end.y);
    const next = { x, y, w: Math.max(start.x, end.x) - x, h: Math.max(start.y, end.y) - y };
    if (!done) {
      setDraft(next);
      return;
    }
    reset();
    if (next.w * box.width >= MIN_DRAG_PX && next.h * box.height >= MIN_DRAG_PX) {
      onSelect({ page, rect: next });
    }
  };

  const reset = () => {
    drag.current = null;
    setDraft(null);
  };

  const bounds = draft ?? rect;
  return (
    <div
      className="figure-capture-surface"
      aria-hidden="true"
      onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0 || drag.current) return;
        const element = event.currentTarget;
        element.setPointerCapture(event.pointerId);
        drag.current = { id: event.pointerId, start: pointInPage(event, element.getBoundingClientRect()) };
        onSelect(null);
      }}
      onPointerMove={(event) => setEnd(event, false)}
      onPointerUp={(event) => setEnd(event, true)}
      onLostPointerCapture={reset}
    >
      {bounds && <span className="figure-capture-surface__box" style={figureBounds(bounds)} />}
    </div>
  );
}

function pointInPage(event: ReactPointerEvent, box: DOMRect): Point {
  return {
    x: clamp((event.clientX - box.left) / box.width, 0, 1),
    y: clamp((event.clientY - box.top) / box.height, 0, 1),
  };
}
