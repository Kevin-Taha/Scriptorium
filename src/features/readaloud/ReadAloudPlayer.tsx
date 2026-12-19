import { useEffect } from 'react';
import { LocateFixed, Pause, Play, SkipBack, SkipForward, X } from 'lucide-react';
import { ariaKeyShortcuts, withShortcut } from '../commands/keys';
import {
  followReadAloud,
  RATES,
  setReadAloudRate,
  skipSentence,
  stopReadAloud,
  toggleReadAloud,
  useReadAloudStore,
} from './readAloudStore';
import './readAloud.css';

/** The controls for reading aloud; they appear while a reading is under way and nowhere else. */
export function ReadAloudPlayer() {
  const status = useReadAloudStore((s) => s.status);
  const rate = useReadAloudStore((s) => s.rate);
  const following = useReadAloudStore((s) => s.following);
  // Leaving the book ends the reading.
  useEffect(() => stopReadAloud, []);
  if (status === 'idle') return null;
  const playing = status === 'playing';

  return (
    <div className="read-aloud-player" role="group" aria-label="Read aloud">
      <button
        type="button"
        className="btn btn--ghost btn--icon tooltip tooltip--below"
        data-tooltip="Previous sentence"
        aria-label="Previous sentence"
        onClick={() => void skipSentence(-1)}
      >
        <SkipBack aria-hidden="true" />
      </button>
      <button
        type="button"
        className="btn btn--ghost btn--icon tooltip tooltip--below"
        data-tooltip={withShortcut(playing ? 'Pause' : 'Resume', 'read-aloud')}
        aria-label={playing ? 'Pause' : 'Resume'}
        aria-keyshortcuts={ariaKeyShortcuts('read-aloud')}
        onClick={toggleReadAloud}
      >
        {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
      </button>
      <button
        type="button"
        className="btn btn--ghost btn--icon tooltip tooltip--below"
        data-tooltip="Next sentence"
        aria-label="Next sentence"
        onClick={() => void skipSentence(1)}
      >
        <SkipForward aria-hidden="true" />
      </button>
      <select
        className="read-aloud-player__rate"
        aria-label="Reading speed"
        value={rate}
        onChange={(event) => setReadAloudRate(Number(event.target.value))}
      >
        {RATES.map((value) => (
          <option key={value} value={value}>
            {value}×
          </option>
        ))}
      </select>
      {!following && (
        <button
          type="button"
          className="btn btn--ghost btn--icon tooltip tooltip--below"
          data-tooltip="Follow the reading"
          aria-label="Follow the reading"
          onClick={followReadAloud}
        >
          <LocateFixed aria-hidden="true" />
        </button>
      )}
      <button
        type="button"
        className="btn btn--ghost btn--icon tooltip tooltip--below"
        data-tooltip="Stop reading"
        aria-label="Stop reading"
        onClick={stopReadAloud}
      >
        <X aria-hidden="true" />
      </button>
    </div>
  );
}
