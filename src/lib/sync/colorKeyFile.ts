import { parseColorKey } from '../colorKey';
import type { ColorKey } from '../types';
import type { DeviceInfo } from './bookFile';

/**
 * A device's copy of the shared colour key, written beside its book files as
 * `.scriptorium/devices/<device>/colour-key.json`. A book's own key travels in its book file.
 */

export const COLOR_KEY_FILE_NAME = 'colour-key.json';
const FORMAT = 'scriptorium.colour-key';
const VERSION = 1;

export function serializeColorKeyFile(device: DeviceInfo, key: ColorKey): string {
  return JSON.stringify({ format: FORMAT, version: VERSION, device, key });
}

/** Null for anything that isn't a colour key file this version understands. */
export function parseColorKeyFile(text: string): ColorKey | null {
  try {
    const value = JSON.parse(text) as { format?: unknown; version?: unknown; key?: unknown } | null;
    if (value?.format !== FORMAT || typeof value.version !== 'number' || value.version > VERSION) return null;
    return parseColorKey(value.key) ?? null;
  } catch {
    return null;
  }
}
