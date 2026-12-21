import { parseLibraryLayout } from '../libraryLayout';
import type { LibraryLayout } from '../types';
import type { DeviceInfo } from './bookFile';

/**
 * A device's copy of the library's shelves and order, written beside its book files as
 * `.scriptorium/devices/<device>/library.json`.
 */

export const LAYOUT_FILE_NAME = 'library.json';
const FORMAT = 'scriptorium.library';
const VERSION = 1;

export function serializeLayoutFile(device: DeviceInfo, layout: LibraryLayout): string {
  return JSON.stringify({ format: FORMAT, version: VERSION, device, layout });
}

/** Null for anything that isn't a library file this version understands. */
export function parseLayoutFile(text: string): LibraryLayout | null {
  try {
    const value = JSON.parse(text) as { format?: unknown; version?: unknown; layout?: unknown } | null;
    if (value?.format !== FORMAT || typeof value.version !== 'number' || value.version > VERSION) return null;
    return parseLibraryLayout(value.layout) ?? null;
  } catch {
    return null;
  }
}
