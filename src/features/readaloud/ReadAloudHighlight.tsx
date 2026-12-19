import { useMemo } from 'react';
import { rangeRects } from '../search/pageText';
import { useReadAloudStore } from './readAloudStore';
import './readAloud.css';

/** Marks the sentence being read on its page (rendered in the page overlay). */
export function ReadAloudHighlight({ page }: { page: number }) {
  const reading = useReadAloudStore((s) => (s.reading?.sentence.page === page ? s.reading : null));
  const rects = useMemo(
    () => (reading ? rangeRects(reading.pageText, reading.sentence.start, reading.sentence.end) : []),
    [reading],
  );
  if (rects.length === 0) return null;

  return (
    <div className="read-aloud-highlights" aria-hidden="true">
      {rects.map((rect) => (
        <span
          key={`${rect.x}.${rect.y}`}
          className="read-aloud-highlight"
          style={{
            left: `${rect.x * 100}%`,
            top: `${rect.y * 100}%`,
            width: `${rect.width * 100}%`,
            height: `${rect.height * 100}%`,
          }}
        />
      ))}
    </div>
  );
}
