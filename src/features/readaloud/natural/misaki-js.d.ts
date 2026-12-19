declare module 'misaki-js' {
  /** English grapheme-to-phoneme for Kokoro, without eSpeak. The package ships no types. */
  export function createEnglishG2P(files: {
    json: (name: string) => Promise<unknown>;
    binary: (name: string) => Promise<ArrayBuffer>;
  }): (accent: 'us' | 'gb') => Promise<(text: string) => string>;
}
