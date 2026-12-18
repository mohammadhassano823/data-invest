import { addDays, addMonths, diffDays, type DateStr } from './dates';
import { divFloor, divRoundHalfUp, percentOf, toSen, type Sen } from './money';

export type ProfitMethod = 'FIXED_AMOUNT' | 'PERCENT_FULL_TERM' | 'PERCENT_PER_PERIOD';
export type DurationUnit = 'DAYS' | 'MONTHS';
export type ProfitPeriod = 'DAILY' | 'WEEKLY' | 'MONTHLY';
export type PayoutTiming = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'AT_MATURITY';
export type PrincipalRule = 'WITH_LAST_PROFIT' | 'SEPARATE';

export interface PlanTerms {
  amountFixed: boolean;
  profitMethod: ProfitMethod;
  /** ROI in percent, as text, e.g. "80" or "7.5". Used by percent methods. */
  roiPercent?: string;
  /** Fixed profit in RM text, e.g. "80.00". Used by FIXED_AMOUNT. */
  fixedProfit?: string;
  profitPeriod?: ProfitPeriod;
  durationValue: number;
  durationUnit: DurationUnit;
  payoutTiming: PayoutTiming;
  principalRule: PrincipalRule;
}

export interface ScheduleRow {
  number: number;
  dueDate: DateStr;
  profit: Sen;
  principal: Sen;
}

export interface Projection {
  totalProfit: Sen;
  totalReturn: Sen;
  startDate: DateStr;
  maturityDate: DateStr;
  totalDays: number;
  schedule: ScheduleRow[];
}

/** Rules for allowed combinations (section 6). Returns an error text, or null if valid. */
export function validateTerms(t: PlanTerms): string | null {
  if (!Number.isInteger(t.durationValue) || t.durationValue <= 0) return 'Duration must be a whole number above zero.';
  if (t.profitMethod === 'FIXED_AMOUNT') {
    if (!t.amountFixed) return 'A fixed profit is allowed only when the plan has one fixed investment amount.';
    if (t.fixedProfit === undefined) return 'Fixed profit is required.';
  } else if (t.roiPercent === undefined) {
    return 'ROI is required.';
  }
  if (t.profitMethod === 'PERCENT_PER_PERIOD' && !t.profitPeriod) return 'Profit period is required.';

  if (t.durationUnit === 'DAYS') {
    const fullWeeks = t.durationValue % 7 === 0;
    if (t.profitPeriod === 'MONTHLY') return 'Monthly profit period needs a duration in months.';
    if (t.profitPeriod === 'WEEKLY' && !fullWeeks) return 'Weekly profit period needs the duration to be full weeks.';
    if (t.payoutTiming === 'MONTHLY') return 'Monthly payout needs a duration in months.';
    if (t.payoutTiming === 'WEEKLY' && !fullWeeks) return 'Weekly payout needs the duration to be full weeks.';
  } else {
    if (t.profitPeriod && t.profitPeriod !== 'MONTHLY') return 'A duration in months needs a monthly profit period.';
    if (t.payoutTiming === 'WEEKLY') return 'Weekly payout is not allowed for a duration in months.';
  }
  return null;
}

export function maturityDate(start: DateStr, value: number, unit: DurationUnit): DateStr {
  return unit === 'DAYS' ? addDays(start, value) : addMonths(start, value);
}

function periodsCount(t: PlanTerms, totalDays: number): bigint {
  switch (t.profitPeriod) {
    case 'DAILY':
      return BigInt(t.durationUnit === 'DAYS' ? t.durationValue : totalDays);
    case 'WEEKLY':
      return BigInt(Math.floor(totalDays / 7));
    case 'MONTHLY':
      return BigInt(t.durationValue);
    default:
      throw new Error('Profit period is required');
  }
}

/** Total profit, rounded once to two decimals, half a sen up. */
export function totalProfit(amount: Sen, t: PlanTerms, totalDays: number): Sen {
  switch (t.profitMethod) {
    case 'FIXED_AMOUNT':
      return toSen(t.fixedProfit as string);
    case 'PERCENT_FULL_TERM':
      return percentOf(amount, t.roiPercent as string);
    case 'PERCENT_PER_PERIOD':
      return percentOf(amount, t.roiPercent as string, periodsCount(t, totalDays));
  }
}

function payoutDates(start: DateStr, t: PlanTerms, maturity: DateStr, totalDays: number): DateStr[] {
  switch (t.payoutTiming) {
    case 'AT_MATURITY':
      return [maturity];
    case 'DAILY':
      return Array.from({ length: totalDays }, (_, i) => addDays(start, i + 1));
    case 'WEEKLY':
      return Array.from({ length: Math.floor(totalDays / 7) }, (_, i) => addDays(start, 7 * (i + 1)));
    case 'MONTHLY':
      return Array.from({ length: t.durationValue }, (_, i) => addMonths(start, i + 1));
  }
}

/** Equal split, each rounded down; the last payout takes the difference. */
export function splitEqually(total: Sen, n: number): Sen[] {
  if (n <= 0) throw new Error('Number of payouts must be above zero');
  const each = divFloor(total, BigInt(n));
  const out: Sen[] = Array.from({ length: n }, () => each);
  out[n - 1] = total - each * BigInt(n - 1);
  return out;
}

/**
 * Full projection. The same function feeds the preview, the accepted terms and
 * the final schedule, so the three always show identical figures (section 6).
 */
export function project(amount: Sen, t: PlanTerms, start: DateStr): Projection {
  const err = validateTerms(t);
  if (err) throw new Error(err);

  const maturity = maturityDate(start, t.durationValue, t.durationUnit);
  const totalDays = diffDays(start, maturity);
  const profit = totalProfit(amount, t, totalDays);
  const dates = payoutDates(start, t, maturity, totalDays);
  const profits = splitEqually(profit, dates.length);

  const schedule: ScheduleRow[] = dates.map((dueDate, i) => ({
    number: i + 1,
    dueDate,
    profit: profits[i] as Sen,
    principal: 0n,
  }));

  if (t.principalRule === 'WITH_LAST_PROFIT') {
    (schedule[schedule.length - 1] as ScheduleRow).principal = amount;
  } else {
    schedule.push({ number: schedule.length + 1, dueDate: maturity, profit: 0n, principal: amount });
  }

  return { totalProfit: profit, totalReturn: amount + profit, startDate: start, maturityDate: maturity, totalDays, schedule };
}

/** Accrued profit = total profit x days passed / total days. For display only, never withdrawable. */
export function accruedProfit(total: Sen, totalDays: number, daysPassed: number): Sen {
  if (totalDays <= 0) return 0n;
  const d = Math.min(Math.max(daysPassed, 0), totalDays);
  return divRoundHalfUp(total * BigInt(d), BigInt(totalDays));
}

/** Commission = invested amount x rate / 100. */
export function commissionAmount(amount: Sen, ratePercent: string): Sen {
  return percentOf(amount, ratePercent);
}
