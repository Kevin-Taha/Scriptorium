import { useEffect, useRef, useState } from 'react';
import { pageCanvasContext } from '@/lib/pdf/canvas';
import type { PDFDocumentProxy } from '@/lib/pdf/pdfjs';
import type { PageRect } from '@/lib/types';
import { observeNearViewport } from './reviewViewport';
import './figures.css';

export function FigurePreview({ pdf, page, rect }: { pdf: PDFDocumentProxy; page: number; rect: PageRect }) {
  const host = useRef<HTMLDivElement>(null);
  const [near, setNear] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const element = host.current;
    if (near || !element) return;
    return observeNearViewport(element, element.closest('.review__scroll'), 300, (visible) => {
      if (visible) setNear(true);
    });
  }, [near]);

  useEffect(() => {
    const element = host.current;
    if (!near || !element) return;
    const abort = new AbortController();
    setFailed(false);
    void renderFigure(pdf, page, rect, abort.signal).then(
      (canvas) => {
        if (!abort.signal.aborted) element.replaceChildren(canvas);
      },
      (error: unknown) => {
        if (abort.signal.aborted) return;
        console.error(`Could not render saved figure on page ${page}`, error);
        setFailed(true);
      },
    );
    return () => {
      abort.abort();
      element.replaceChildren();
    };
  }, [near, pdf, page, rect]);

  return (
    <div className="review-figure">
      <div ref={host} role="img" aria-label={`Saved figure on page ${page}`} />
      {failed && <p className="figure-label">Figure preview unavailable</p>}
    </div>
  );
}

async function renderFigure(
  pdf: PDFDocumentProxy,
  pageNumber: number,
  rect: PageRect,
  signal: AbortSignal,
): Promise<HTMLCanvasElement> {
  const page = await pdf.getPage(pageNumber);
  signal.throwIfAborted();
  const base = page.getViewport({ scale: 1 });
  const width = base.width * rect.w;
  const height = base.height * rect.h;
  const scale = Math.min(1.5, 480 / width, 280 / height);
  const ratio = Math.min(2, window.devicePixelRatio || 1);
  const viewport = page.getViewport({ scale: scale * ratio });
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.ceil(viewport.width * rect.w));
  canvas.height = Math.max(1, Math.ceil(viewport.height * rect.h));
  canvas.style.width = `${width * scale}px`;
  const task = page.render({
    canvas: null,
    canvasContext: pageCanvasContext(canvas),
    viewport,
    // Translate the page so only the saved region lands within the canvas.
    transform: [1, 0, 0, 1, -viewport.width * rect.x, -viewport.height * rect.y],
  });
  const cancel = () => task.cancel();
  signal.addEventListener('abort', cancel);
  try {
    await task.promise;
    return canvas;
  } finally {
    signal.removeEventListener('abort', cancel);
  }
}
