// Money is held as integer sen (bigint) so no floating point is ever used.
// All server-side money maths goes through this file (rule 1).

export type Sen = bigint;

const DECIMAL_RE = /^-?\d+(\.\d+)?$/;

export interface ParsedDecimal {
  /** value * 10^scale as an integer */
  int: bigint;
  scale: number;
}

export function parseDecimal(input: string | number): ParsedDecimal {
  const s = typeof input === 'number' ? input.toString() : input.trim();
  if (!DECIMAL_RE.test(s)) throw new Error(`Invalid decimal: ${String(input)}`);
  const neg = s.startsWith('-');
  const body = neg ? s.slice(1) : s;
  const [whole = '0', frac = ''] = body.split('.');
  const int = BigInt(whole + frac);
  return { int: neg ? -int : int, scale: frac.length };
}

/** Divide a / b rounding half up (away from zero for exact halves). */
export function divRoundHalfUp(a: bigint, b: bigint): bigint {
  if (b === 0n) throw new Error('Division by zero');
  const neg = a < 0n !== b < 0n;
  const absA = a < 0n ? -a : a;
  const absB = b < 0n ? -b : b;
  const q = absA / absB;
  const r = absA % absB;
  const rounded = r * 2n >= absB ? q + 1n : q;
  return neg ? -rounded : rounded;
}

/** Divide a / b rounding down (towards zero). */
export function divFloor(a: bigint, b: bigint): bigint {
  if (b === 0n) throw new Error('Division by zero');
  return a / b;
}

/** "333.33" -> 33333n. More than two decimals is rejected. */
export function toSen(input: string | number): Sen {
  const { int, scale } = parseDecimal(input);
  if (scale > 2) throw new Error(`Money has more than two decimals: ${String(input)}`);
  return int * 10n ** BigInt(2 - scale);
}

/** 33333n -> "333.33" */
export function fromSen(sen: Sen): string {
  const neg = sen < 0n;
  const abs = neg ? -sen : sen;
  const whole = abs / 100n;
  const frac = (abs % 100n).toString().padStart(2, '0');
  return `${neg ? '-' : ''}${whole}.${frac}`;
}

/** Display format: RM 1,000.00 */
export function formatRM(sen: Sen): string {
  const neg = sen < 0n;
  const abs = neg ? -sen : sen;
  const whole = (abs / 100n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  const frac = (abs % 100n).toString().padStart(2, '0');
  return `${neg ? '-' : ''}RM ${whole}.${frac}`;
}

/** amount * percent / 100, rounded once, half a sen up. */
export function percentOf(amount: Sen, percent: string | number, multiplier = 1n): Sen {
  const p = parseDecimal(percent);
  const denom = 100n * 10n ** BigInt(p.scale);
  return divRoundHalfUp(amount * p.int * multiplier, denom);
}
