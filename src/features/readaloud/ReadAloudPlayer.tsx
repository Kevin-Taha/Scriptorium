import { useEffect } from 'react';
import { Loader2, LocateFixed, Pause, Play, SkipBack, SkipForward, X } from 'lucide-react';
import { NaturalVoiceDialog, openNaturalVoiceDialog } from './natural/NaturalVoiceDialog';
import {
  chooseNaturalVoice,
  followReadAloud,
  RATES,
  setReadAloudRate,
  setReadAloudVoice,
  skipSentence,
  stopReadAloud,
  toggleReadAloud,
  useReadAloudStore,
} from './readAloudStore';
import { type VoiceInfo, voiceLabel } from './voices';
import './readAloud.css';

const NATURAL = 'natural';
const MANAGE = 'manage-natural';

/** The controls for reading aloud; they appear while a reading is under way and nowhere else. */
const voiceOption = (voice: VoiceInfo) => (
  <option key={voice.id} value={voice.id} title={voice.name}>
    {voiceLabel(voice)}
  </option>
);

export function ReadAloudPlayer() {
  const status = useReadAloudStore((s) => s.status);
  const rate = useReadAloudStore((s) => s.rate);
  const following = useReadAloudStore((s) => s.following);
  const voices = useReadAloudStore((s) => s.voices);
  const voiceId = useReadAloudStore((s) => s.voiceId);
  const voiceKind = useReadAloudStore((s) => s.voiceKind);
  const naturalSupported = useReadAloudStore((s) => s.naturalSupported);
  const naturalInstalled = useReadAloudStore((s) => s.naturalInstalled);
  const loading = useReadAloudStore((s) => s.loading);
  const notice = useReadAloudStore((s) => s.notice);
  // Leaving the book ends the reading.
  useEffect(() => stopReadAloud, []);
  if (status === 'idle') return <NaturalVoiceDialog />;
  const playing = status === 'playing';

  return (
    <>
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
          {loading ? (
            <Loader2 className="read-aloud-player__spinner" aria-hidden="true" />
          ) : playing ? (
            <Pause aria-hidden="true" />
          ) : (
            <Play aria-hidden="true" />
          )}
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
        {(voices.length > 0 || naturalSupported) && (
          <select
            className="read-aloud-player__voice"
            aria-label="Voice"
            value={voiceKind === 'natural' ? NATURAL : (voiceId ?? '')}
            onChange={(event) => {
              const value = event.target.value;
              if (value === NATURAL) {
                if (naturalInstalled) void chooseNaturalVoice();
                else openNaturalVoiceDialog();
              } else if (value === MANAGE) openNaturalVoiceDialog();
              else setReadAloudVoice(value || null);
            }}
          >
            {voiceId === null && voiceKind === 'browser' && <option value="">Default voice</option>}
            {naturalSupported && (
              <option value={NATURAL}>
                {naturalInstalled ? 'Natural voice' : 'Natural voice (download)…'}
              </option>
            )}
            {voices.filter((voice) => voice.local).map(voiceOption)}
            {voices.some((voice) => !voice.local) && (
              <optgroup label="Online (sends text to the provider)">
                {voices.filter((voice) => !voice.local).map(voiceOption)}
              </optgroup>
            )}
            {naturalSupported && naturalInstalled && <option value={MANAGE}>Remove natural voice…</option>}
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
      {notice && (
        <p className="read-aloud-notice" role="status">
          {notice}
        </p>
      )}
      <NaturalVoiceDialog />
    </>
  );
}
