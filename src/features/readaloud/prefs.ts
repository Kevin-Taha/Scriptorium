/**
 * The reader's choice of voice and speed. Kept on this device only (not in the synced settings):
 * a voice exists on one device and not necessarily on another.
 */
const KEY = 'scriptorium.readAloud';

export interface ReadAloudPrefs {
  voiceId: string | null;
  rate: number | null;
}

export function loadPrefs(): ReadAloudPrefs {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<ReadAloudPrefs>;
    return {
      voiceId: typeof saved.voiceId === 'string' ? saved.voiceId : null,
      rate: typeof saved.rate === 'number' && saved.rate > 0 ? saved.rate : null,
    };
  } catch {
    return { voiceId: null, rate: null };
  }
}

export function savePrefs(change: Partial<ReadAloudPrefs>): void {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...loadPrefs(), ...change }));
  } catch {
    // Storage may be unavailable (private mode); the choice then lasts for this session.
  }
}
