import { useEffect, useRef, useState } from 'react';
import { AudioLines, X } from 'lucide-react';
import { create } from 'zustand';
import { formatBytes } from '@/lib/util';
import '../../settings/settings.css';
import { chooseNaturalVoice, naturalVoiceDownloaded, removeNaturalVoice } from '../readAloudStore';
import { EXPECTED_BYTES, hasGpuAdapter, isInstalled, naturalVoiceSupported } from './assets';
import './naturalVoice.css';

const useDialogStore = create<{ open: boolean }>()(() => ({ open: false }));
export const openNaturalVoiceDialog = () => useDialogStore.setState({ open: true });
const close = () => useDialogStore.setState({ open: false });

/** Slower than this many seconds of work per second of speech and reading would stall. */
const TOO_SLOW = 0.8;

type Phase =
  | { name: 'checking' }
  | { name: 'unsupported' }
  | { name: 'offer' }
  | { name: 'downloading'; fraction: number }
  | { name: 'ready'; ratio: number }
  | { name: 'manage' }
  | { name: 'error'; message: string };

/** Asks before downloading the natural voice, shows its progress, and lets the reader remove it again. */
export function NaturalVoiceDialog() {
  const open = useDialogStore((s) => s.open);
  return open ? <VoiceDialog /> : null;
}

function VoiceDialog() {
  const dialog = useRef<HTMLDialogElement>(null);
  const abort = useRef<AbortController | null>(null);
  const [phase, setPhase] = useState<Phase>({ name: 'checking' });

  useEffect(() => {
    if (dialog.current && !dialog.current.open) dialog.current.showModal();
    let current = true;
    void (async () => {
      const next: Phase = (await isInstalled())
        ? { name: 'manage' }
        : naturalVoiceSupported() && (await hasGpuAdapter())
          ? { name: 'offer' }
          : { name: 'unsupported' };
      if (current) setPhase(next);
    })();
    return () => {
      current = false;
      abort.current?.abort();
    };
  }, []);

  const download = async () => {
    const controller = new AbortController();
    abort.current = controller;
    let bytes = 0;
    setPhase({ name: 'downloading', fraction: 0 });
    try {
      const { installNaturalVoice } = await import('./naturalEngine');
      const { ratio } = await installNaturalVoice((received) => {
        bytes += received;
        setPhase({ name: 'downloading', fraction: Math.min(bytes / EXPECTED_BYTES, 0.99) });
      }, controller.signal);
      naturalVoiceDownloaded();
      setPhase({ name: 'ready', ratio });
    } catch (error) {
      setPhase(
        controller.signal.aborted
          ? { name: 'offer' }
          : { name: 'error', message: error instanceof Error ? error.message : 'The download failed.' },
      );
    }
  };

  const remove = async () => {
    await removeNaturalVoice();
    dialog.current?.close();
  };

  const use = async () => {
    dialog.current?.close();
    await chooseNaturalVoice();
  };

  return (
    <dialog
      ref={dialog}
      className="storage-dialog voice-dialog"
      aria-labelledby="voice-dialog-title"
      onClose={close}
      // Escape or the backdrop must not abandon a download without the reader saying so.
      onCancel={(event) => {
        if (phase.name === 'downloading') event.preventDefault();
      }}
    >
      <header className="storage-dialog__header">
        <span className="storage-dialog__icon" aria-hidden="true">
          <AudioLines />
        </span>
        <div className="storage-dialog__heading">
          <h2 id="voice-dialog-title">Natural voice</h2>
          <p>A more natural voice that runs on this device.</p>
        </div>
        {phase.name !== 'downloading' && (
          <button
            type="button"
            className="btn btn--ghost btn--icon btn--sm"
            aria-label="Close"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
        )}
      </header>
      <div className="storage-dialog__body voice-dialog__body" aria-live="polite">
        {phase.name === 'checking' && <p>Checking this device…</p>}

        {phase.name === 'unsupported' && (
          <p>
            This browser or device can't run the natural voice: it needs WebGPU and a graphics chip it can
            use. The voices that came with your browser will keep working.
          </p>
        )}

        {phase.name === 'offer' && (
          <>
            <p>
              The voice is downloaded once, about {formatBytes(EXPECTED_BYTES)}, and kept on this device.
              After that it reads without the internet and nothing you read leaves your device.
            </p>
            <p className="voice-dialog__note">
              It needs a recent browser and a capable graphics chip. Reading starts a few seconds slower than
              the browser's voices, and on an older device it may not keep up.
            </p>
            <div className="voice-dialog__actions">
              <button type="button" className="btn btn--primary" onClick={() => void download()}>
                Download ({formatBytes(EXPECTED_BYTES)})
              </button>
              <button type="button" className="btn" onClick={() => dialog.current?.close()}>
                Not now
              </button>
            </div>
          </>
        )}

        {phase.name === 'downloading' && (
          <>
            <p>
              {phase.fraction >= 0.99
                ? 'Getting the voice ready and testing its speed…'
                : `Downloading… ${Math.round(phase.fraction * 100)}%`}
            </p>
            <div
              className="voice-dialog__bar"
              role="progressbar"
              aria-label="Downloading the natural voice"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(phase.fraction * 100)}
            >
              <span style={{ width: `${phase.fraction * 100}%` }} />
            </div>
            <div className="voice-dialog__actions">
              <button type="button" className="btn" onClick={() => abort.current?.abort()}>
                Cancel
              </button>
            </div>
          </>
        )}

        {phase.name === 'ready' && (
          <>
            {phase.ratio <= TOO_SLOW ? (
              <p>
                The voice is ready. This device makes speech about {Math.max(1, Math.round(1 / phase.ratio))}×
                faster than it plays.
              </p>
            ) : (
              <p>
                The voice is ready, but this device took {phase.ratio.toFixed(1)}× as long to make speech as
                the speech lasts, so reading may pause between sentences. You can try it, or remove the
                download.
              </p>
            )}
            <div className="voice-dialog__actions">
              <button type="button" className="btn btn--primary" onClick={() => void use()}>
                {phase.ratio <= TOO_SLOW ? 'Use the natural voice' : 'Try it anyway'}
              </button>
              {phase.ratio > TOO_SLOW && (
                <button type="button" className="btn" onClick={() => void remove()}>
                  Remove the download
                </button>
              )}
            </div>
          </>
        )}

        {phase.name === 'manage' && (
          <>
            <p>
              The natural voice is on this device, using about {formatBytes(EXPECTED_BYTES)}. Removing it
              frees that space; you can download it again later.
            </p>
            <div className="voice-dialog__actions">
              <button type="button" className="btn" onClick={() => void remove()}>
                Remove the download
              </button>
              <button type="button" className="btn" onClick={() => dialog.current?.close()}>
                Keep it
              </button>
            </div>
          </>
        )}

        {phase.name === 'error' && (
          <>
            <p>The voice could not be downloaded: {phase.message}</p>
            <div className="voice-dialog__actions">
              <button type="button" className="btn btn--primary" onClick={() => void download()}>
                Try again
              </button>
              <button type="button" className="btn" onClick={() => dialog.current?.close()}>
                Close
              </button>
            </div>
          </>
        )}
      </div>
    </dialog>
  );
}
