import { describe, expect, it } from 'vitest';
import { pickDefaultVoice, type VoiceInfo, voiceLabel, voicesFor } from './voices';

const voice = (name: string, lang: string, local = true): VoiceInfo => ({ id: name, name, lang, local });

const ALL = [
  voice('Microsoft David - English (United States)', 'en-US'),
  voice('Microsoft Aria Online (Natural) - English (United States)', 'en-US', false),
  voice('Samantha', 'en-US'),
  voice('Daniel', 'en-GB'),
  voice('Thomas', 'fr-FR'),
];

describe('voicesFor', () => {
  it('keeps the voices of the language, best first', () => {
    expect(voicesFor(ALL, 'en-US').map((v) => v.name)).toEqual([
      'Microsoft Aria Online (Natural) - English (United States)',
      'Microsoft David - English (United States)',
      'Samantha',
      'Daniel',
    ]);
  });

  it('matches on the language alone', () => {
    expect(voicesFor(ALL, 'fr').map((v) => v.name)).toEqual(['Thomas']);
  });

  it('offers everything when none speak the language', () => {
    expect(voicesFor(ALL, 'ja-JP')).toHaveLength(ALL.length);
  });
});

describe('pickDefaultVoice', () => {
  it('prefers a natural-sounding voice', () => {
    expect(pickDefaultVoice(ALL, 'en-US')).toBe('Microsoft Aria Online (Natural) - English (United States)');
  });

  it('leaves the choice to the engine when no voice stands out', () => {
    expect(
      pickDefaultVoice(
        ALL.filter((v) => !/Natural/.test(v.name)),
        'en-US',
      ),
    ).toBeNull();
    expect(pickDefaultVoice([], 'en-US')).toBeNull();
  });
});

describe('voiceLabel', () => {
  it('drops the maker and the language suffix', () => {
    expect(voiceLabel(ALL[1])).toBe('Aria Online (Natural)');
    expect(voiceLabel(ALL[0])).toBe('David');
    expect(voiceLabel(ALL[2])).toBe('Samantha');
  });
});
