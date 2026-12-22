import { describe, expect, it } from 'vitest';
import { normalizeForSpeech } from './speechText';

describe('normalizeForSpeech', () => {
  it.each([
    // units and rates
    ['12 km/h', '12 kilometers per hour'],
    ['g is 9.8 m/s².', 'g is 9.8 meters per second squared.'],
    ['measured in m/s', 'measured in meters per second'],
    ['1 kg and 2.5 kg', '1 kilogram and 2.5 kilograms'],
    ['at 20 °C, or 68°F', 'at 20 degrees Celsius, or 68 degrees Fahrenheit'],
    ['45% of 30°', '45 percent of 30 degrees'],
    ['an area of 5 m²', 'an area of 5 square meters'],
    ['1 cm³', '1 cubic centimeter'],
    ['a rate of 3 s⁻¹', 'a rate of 3 per second'],
    // symbols
    ['3 × 4 ≈ 12', '3 times 4 approximately equals 12'],
    ['−5 °C ± 1', 'minus 5 degrees Celsius plus or minus 1'],
    ['x ≤ 2', 'x is less than or equal to 2'],
    // ranges and numbers
    ['3–5 kg', '3 to 5 kilograms'],
    ['1,000 m', '1,000 meters'],
    ['1,000–2,000 kg', '1,000 to 2,000 kilograms'],
    ['about 1e-6', 'about 1 times 10 to the power of minus 6'],
    ['10^3 or 10⁻⁶', '10 cubed or 10 to the power of minus 6'],
    ['x² + y⁴', 'x squared + y to the power of 4'],
    ['H₂O', 'H 2 O'],
  ])('says %s', (written, spoken) => {
    expect(normalizeForSpeech(written)).toBe(spoken);
  });

  it.each([
    'In the 1990s, 5m people moved.',
    'See Figure 2-1 and ISBN 978–0–13–468599–1.',
    'The result was surprising.² It held.',
    'A Ca²⁺ ion.',
    'The variable m is the mass of 2 moving parts.',
    'Born on May 4, 2024, in room 101.',
    'Cited as 2005 J. Smith.',
    'It fell in 1989 – 30 years ago.',
    'Published in 1998¹ and revised.',
    'Heat capacity in J/kg/K.',
  ])('leaves %s alone', (text) => {
    expect(normalizeForSpeech(text)).toBe(text);
  });
});
