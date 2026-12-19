import { useEffect } from 'react';
import { LocateFixed, Pause, Play, SkipBack, SkipForward, X } from 'lucide-react';
import {
  followReadAloud,
  RATES,
  setReadAloudRate,
  setReadAloudVoice,
  skipSentence,
  stopReadAloud,
  toggleReadAloud,
  useReadAloudStore,
} from './readAloudStore';
import { voiceLabel } from './voices';
import './readAloud.css';

/** The controls for reading aloud; they appear while a reading is under way and nowhere else. */
export function ReadAloudPlayer() {
  const status = useReadAloudStore((s) => s.status);
  const rate = useReadAloudStore((s) => s.rate);
  const following = useReadAloudStore((s) => s.following);
  const voices = useReadAloudStore((s) => s.voices);
  const voiceId = useReadAloudStore((s) => s.voiceId);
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
        data-tooltip={playing ? 'Pause' : 'Play'}
        aria-label={playing ? 'Pause' : 'Play'}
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
      {voices.length > 0 && (
        <select
          className="read-aloud-player__voice"
          aria-label="Voice"
          value={voiceId ?? ''}
          onChange={(event) => setReadAloudVoice(event.target.value || null)}
        >
          {voiceId === null && <option value="">Default voice</option>}
          {voices.map((voice) => (
            <option key={voice.id} value={voice.id} title={voice.name}>
              {voiceLabel(voice)}
            </option>
          ))}
        </select>
      )}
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
