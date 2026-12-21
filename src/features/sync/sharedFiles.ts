import { fingerprint } from '@/lib/colorKey';
import { layoutFingerprint } from '@/lib/libraryLayout';
import { getColorKey, getLibraryLayout } from '@/lib/storage/repository';
import { mergeLayoutIntoLibrary, mergeSharedKeyIntoLibrary } from '@/lib/sync/apply';
import type { DeviceInfo } from '@/lib/sync/bookFile';
import { COLOR_KEY_FILE_NAME, parseColorKeyFile, serializeColorKeyFile } from '@/lib/sync/colorKeyFile';
import { LAYOUT_FILE_NAME, parseLayoutFile, serializeLayoutFile } from '@/lib/sync/layoutFile';

export type SharedFileName = typeof COLOR_KEY_FILE_NAME | typeof LAYOUT_FILE_NAME;

/**
 * A record that belongs to the whole library rather than one book. Each device writes its own copy,
 * and the newest edit wins.
 */
export interface SharedFile {
  name: SharedFileName;
  /** This device's record as file text, or null if the reader never made one. */
  load(device: DeviceInfo): Promise<{ text: string; fingerprint: string } | null>;
  /** Null for text that isn't this kind of file. */
  fingerprintOf(text: string): string | null;
  /** Takes another device's copy if it is newer. Returns true if it was. */
  merge(text: string): Promise<boolean>;
}

function sharedFile<T>(
  name: SharedFileName,
  record: {
    get(): Promise<T | undefined>;
    serialize(device: DeviceInfo, value: T): string;
    parse(text: string): T | null;
    fingerprint(value: T): string;
    merge(value: T): Promise<boolean>;
  },
): SharedFile {
  return {
    name,
    load: async (device) => {
      const value = await record.get();
      return value
        ? { text: record.serialize(device, value), fingerprint: record.fingerprint(value) }
        : null;
    },
    fingerprintOf: (text) => {
      const value = record.parse(text);
      return value ? record.fingerprint(value) : null;
    },
    merge: async (text) => {
      const value = record.parse(text);
      return value ? record.merge(value) : false;
    },
  };
}

export const SHARED_FILES: readonly SharedFile[] = [
  sharedFile(COLOR_KEY_FILE_NAME, {
    get: () => getColorKey(null),
    serialize: serializeColorKeyFile,
    parse: parseColorKeyFile,
    fingerprint,
    merge: mergeSharedKeyIntoLibrary,
  }),
  sharedFile(LAYOUT_FILE_NAME, {
    get: getLibraryLayout,
    serialize: serializeLayoutFile,
    parse: parseLayoutFile,
    fingerprint: layoutFingerprint,
    merge: mergeLayoutIntoLibrary,
  }),
];
