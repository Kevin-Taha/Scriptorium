/**
 * Rewrites the technical writing in a sentence into words a voice can say. Only the string sent to
 * the voice changes: the sentence on the page, and so its highlight, stays as it was. English only;
 * another language would bring its own words and rules.
 *
 * Deliberately left alone:
 * - Superscripts that a PDF hands over as ordinary digits ("103" for 10³): they can't be told apart.
 * - Hyphens between numbers ("2-1" may be a figure number, not a range).
 * - Units with no number before them, unless written as a rate ("m/s").
 * - A one-letter unit stuck to its number ("1990s", "5m").
 * - A capital that looks like an initial ("2005 J. Smith").
 * - Spaced dashes, chains of rates ("J/kg/K") and products of units ("m s⁻¹" is only partly read).
 * - Superscripts after a whole word, which are usually footnote marks, and charges such as Ca²⁺.
 * - Equations as a whole, Greek letters and units not listed here.
 */

/** Symbol, singular, plural. */
const UNITS: Record<string, [string, string]> = {
  km: ['kilometer', 'kilometers'],
  m: ['meter', 'meters'],
  cm: ['centimeter', 'centimeters'],
  mm: ['millimeter', 'millimeters'],
  nm: ['nanometer', 'nanometers'],
  kg: ['kilogram', 'kilograms'],
  g: ['gram', 'grams'],
  mg: ['milligram', 'milligrams'],
  s: ['second', 'seconds'],
  ms: ['millisecond', 'milliseconds'],
  h: ['hour', 'hours'],
  L: ['liter', 'liters'],
  mL: ['milliliter', 'milliliters'],
  mol: ['mole', 'moles'],
  N: ['newton', 'newtons'],
  J: ['joule', 'joules'],
  kJ: ['kilojoule', 'kilojoules'],
  W: ['watt', 'watts'],
  kW: ['kilowatt', 'kilowatts'],
  V: ['volt', 'volts'],
  Pa: ['pascal', 'pascals'],
  kPa: ['kilopascal', 'kilopascals'],
  Hz: ['hertz', 'hertz'],
  kHz: ['kilohertz', 'kilohertz'],
  MHz: ['megahertz', 'megahertz'],
  '°C': ['degree Celsius', 'degrees Celsius'],
  '°F': ['degree Fahrenheit', 'degrees Fahrenheit'],
  '°': ['degree', 'degrees'],
  '%': ['percent', 'percent'],
};

const SYMBOLS: Record<string, string> = {
  '×': 'times',
  '÷': 'divided by',
  '−': 'minus',
  '±': 'plus or minus',
  '≈': 'approximately equals',
  '≠': 'does not equal',
  '≤': 'is less than or equal to',
  '≥': 'is greater than or equal to',
};

const SUPERSCRIPTS = '⁰¹²³⁴⁵⁶⁷⁸⁹';
const SUBSCRIPTS = '₀₁₂₃₄₅₆₇₈₉';

/** "12", "9.8", "1,000". */
const NUMBER = String.raw`(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?`;

/** Longest first, so "ms" is not read as "m" followed by something else. */
const unit = Object.keys(UNITS)
  .sort((a, b) => b.length - a.length)
  .join('|');
/** An exponent as typed ("^2", "^-1") or as superscript characters ("²", "⁻¹"). */
const EXPONENT = String.raw`(?:\^[-−]?\d+|⁻?[${SUPERSCRIPTS}]+)`;
/** Where a unit or exponent must stop: not in the middle of a longer word or number. */
const END = String.raw`(?![\p{L}\p{N}^⁺⁻])`;

/** "km/h", "m/s²": a rate reads the same with or without a number before it. */
const RATE = new RegExp(
  String.raw`(?<![\p{L}\p{N}/])(?:(${NUMBER})\s?)?(${unit})/(${unit})(${EXPONENT})?(?!/)${END}`,
  'gu',
);
/** A number and its unit: "12 kg", "20°C", "5 m²", "3 s⁻¹". */
const QUANTITY = new RegExp(
  String.raw`(?<![\p{L}\p{N}.,])(${NUMBER})(\s?)(${unit})(${EXPONENT})?${END}`,
  'gu',
);
/** "3–5", but not a longer chain such as an ISBN, nor a spaced dash between clauses. */
const RANGE = new RegExp(String.raw`(?<![\d.,–])(${NUMBER})–(?=(?:${NUMBER})(?![\d–]))`, 'g');
/** A power of a number, a single letter or a bracket: "10^3", "x²", "(a + b)²". */
const POWER = new RegExp(String.raw`(\b\d+|(?<!\p{L})\p{L}|\))(${EXPONENT})${END}`, 'gu');

const exponentValue = (written: string): number =>
  Number(
    written
      .replace('^', '')
      .replace(/[⁻−]/, '-')
      .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹]/g, (digit) => String(SUPERSCRIPTS.indexOf(digit))),
  );

const signed = (value: number): string => (value < 0 ? `minus ${-value}` : String(value));

const power = (value: number): string =>
  value === 2 ? 'squared' : value === 3 ? 'cubed' : `to the power of ${signed(value)}`;

/** A unit in words, with its exponent: "square meters", "per second". */
function unitWords(symbol: string, exponent: string | undefined, one: boolean): string {
  const name = UNITS[symbol][one ? 0 : 1];
  if (!exponent) return name;
  const value = exponentValue(exponent);
  if (value === -1) return `per ${UNITS[symbol][0]}`;
  if (value === 2) return `square ${name}`;
  if (value === 3) return `cubic ${name}`;
  return `${name} ${power(value)}`;
}

export function normalizeForSpeech(text: string): string {
  return (
    text
      // "1e-6"
      .replace(
        /(?<![\p{L}\p{N}.])(\d+(?:\.\d+)?)[eE]([-+−]?)(\d+)(?![\p{L}\p{N}])/gu,
        (_, base, sign, digits) =>
          `${base} times 10 to the power of ${sign === '-' || sign === '−' ? 'minus ' : ''}${digits}`,
      )
      .replace(RANGE, '$1 to ')
      .replace(RATE, (_, number: string | undefined, top, bottom, exponent) => {
        const per = exponent ? `${UNITS[bottom][0]} ${power(exponentValue(exponent))}` : UNITS[bottom][0];
        const rate = `${unitWords(top, undefined, number === '1')} per ${per}`;
        return number ? `${number} ${rate}` : rate;
      })
      .replace(QUANTITY, (match, number, space, symbol, exponent, at: number, whole: string) => {
        // "1990s" and "5m" (million) are not quantities.
        if (!space && /^\p{L}$/u.test(symbol)) return match;
        // Nor is the initial in "2005 J. Smith".
        const rest = whole.slice(at + match.length);
        if (/^\p{Lu}$/u.test(symbol) && !exponent && /^\.\s?\p{Lu}/u.test(rest)) return match;
        return `${number} ${unitWords(symbol, exponent, number === '1')}`;
      })
      // A power of one is a footnote mark.
      .replace(POWER, (match, base, exponent) => {
        const value = exponentValue(exponent);
        return value === 1 ? match : `${base} ${power(value)}`;
      })
      // "H₂O"
      .replace(/[₀-₉]+/g, (digits) => ` ${[...digits].map((d) => SUBSCRIPTS.indexOf(d)).join('')} `)
      .replace(/[×÷−±≈≠≤≥]/g, (symbol) => ` ${SYMBOLS[symbol]} `)
      .replace(/\s+/g, ' ')
      .trim()
  );
}
