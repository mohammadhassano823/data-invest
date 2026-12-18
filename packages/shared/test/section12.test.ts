import { describe, expect, it } from 'vitest';
import {
  accruedProfit, addDays, addMonths, commissionAmount, formatDate, formatRM, fromSen,
  maturityDate, project, splitEqually, toSen, type PlanTerms,
} from '../src';

const pct = (roi: string, extra: Partial<PlanTerms> = {}): PlanTerms => ({
  amountFixed: false, profitMethod: 'PERCENT_FULL_TERM', roiPercent: roi,
  durationValue: 28, durationUnit: 'DAYS', payoutTiming: 'AT_MATURITY',
  principalRule: 'WITH_LAST_PROFIT', ...extra,
});

describe('Section 12 - calculations', () => {
  it('client example: RM 100 at 80% for the term -> profit 80, total 180', () => {
    const p = project(toSen('100'), pct('80'), '2026-12-15');
    expect(fromSen(p.totalProfit)).toBe('80.00');
    expect(fromSen(p.totalReturn)).toBe('180.00');
    expect(p.maturityDate).toBe('2027-01-12');
    expect(p.schedule).toHaveLength(1);
    expect(fromSen(p.schedule[0]!.profit)).toBe('80.00');
    expect(fromSen(p.schedule[0]!.principal)).toBe('100.00');
  });

  it('fixed amount: RM 80 stays RM 80', () => {
    const t = pct('0', { profitMethod: 'FIXED_AMOUNT', amountFixed: true, fixedProfit: '80', roiPercent: undefined });
    expect(fromSen(project(toSen('100'), t, '2026-12-15').totalProfit)).toBe('80.00');
  });

  it('fixed profit needs one fixed amount', () => {
    const t = pct('0', { profitMethod: 'FIXED_AMOUNT', amountFixed: false, fixedProfit: '80' });
    expect(() => project(toSen('100'), t, '2026-12-15')).toThrow();
  });

  it('rounding: RM 333.33 at 7.5% -> RM 25.00', () => {
    expect(fromSen(project(toSen('333.33'), pct('7.5'), '2026-12-15').totalProfit)).toBe('25.00');
  });

  it('half a sen rounds up', () => {
    // 0.10 * 5% = 0.005 -> 0.01
    expect(fromSen(project(toSen('0.10'), pct('5'), '2026-12-15').totalProfit)).toBe('0.01');
  });

  it('monthly profit: RM 1,000 at 1% a month for 3 months -> RM 30.00', () => {
    const t = pct('1', {
      profitMethod: 'PERCENT_PER_PERIOD', profitPeriod: 'MONTHLY',
      durationValue: 3, durationUnit: 'MONTHS', payoutTiming: 'AT_MATURITY',
    });
    expect(fromSen(project(toSen('1000'), t, '2026-12-15').totalProfit)).toBe('30.00');
  });

  it('dates: across year end, leap year, normal year', () => {
    expect(maturityDate('2026-12-15', 28, 'DAYS')).toBe('2027-01-12');
    expect(maturityDate('2028-02-01', 28, 'DAYS')).toBe('2028-02-29');
    expect(maturityDate('2027-02-01', 28, 'DAYS')).toBe('2027-03-01');
  });

  it('dates: short month and the next payout after it', () => {
    expect(addMonths('2027-01-31', 1)).toBe('2027-02-28');
    expect(addMonths('2027-01-31', 2)).toBe('2027-03-31');
    expect(addMonths('2028-01-31', 1)).toBe('2028-02-29');
  });

  it('uneven split: RM 100 in 3 payouts -> 33.33, 33.33, 33.34', () => {
    expect(splitEqually(toSen('100'), 3).map(fromSen)).toEqual(['33.33', '33.33', '33.34']);
  });

  it('small daily split: RM 10 in 28 payouts -> 27 x 0.35, then 0.55', () => {
    const parts = splitEqually(toSen('10'), 28).map(fromSen);
    expect(parts.slice(0, 27).every((x) => x === '0.35')).toBe(true);
    expect(parts[27]).toBe('0.55');
  });

  it('weekly payouts: 15 Dec 2026, 28 days -> 22 Dec, 29 Dec, 5 Jan, 12 Jan', () => {
    const t = pct('80', { payoutTiming: 'WEEKLY' });
    const p = project(toSen('100'), t, '2026-12-15');
    expect(p.schedule.map((r) => r.dueDate)).toEqual(['2026-12-22', '2026-12-29', '2027-01-05', '2027-01-12']);
    expect(p.schedule.reduce((s, r) => s + r.profit, 0n)).toBe(toSen('80'));
    expect(fromSen(p.schedule[3]!.principal)).toBe('100.00');
  });

  it('daily payouts: last payout on the maturity date, principal with the last profit', () => {
    const p = project(toSen('100'), pct('80', { payoutTiming: 'DAILY' }), '2026-12-15');
    expect(p.schedule).toHaveLength(28);
    expect(p.schedule[0]!.dueDate).toBe('2026-12-16');
    expect(p.schedule[27]!.dueDate).toBe('2027-01-12');
    expect(p.schedule.reduce((s, r) => s + r.profit, 0n)).toBe(toSen('80'));
  });

  it('principal paid separately adds its own row on the maturity date', () => {
    const p = project(toSen('100'), pct('80', { principalRule: 'SEPARATE' }), '2026-12-15');
    expect(p.schedule).toHaveLength(2);
    expect(p.schedule[1]).toMatchObject({ dueDate: '2027-01-12', profit: 0n, principal: toSen('100') });
  });

  it('monthly payouts follow the short-month rule from the start date', () => {
    const t = pct('1', {
      profitMethod: 'PERCENT_PER_PERIOD', profitPeriod: 'MONTHLY',
      durationValue: 3, durationUnit: 'MONTHS', payoutTiming: 'MONTHLY',
    });
    const p = project(toSen('1000'), t, '2027-01-31');
    expect(p.schedule.map((r) => r.dueDate)).toEqual(['2027-02-28', '2027-03-31', '2027-04-30']);
  });

  it('accrued profit: RM 80 after 10 of 28 days -> RM 28.57', () => {
    expect(fromSen(accruedProfit(toSen('80'), 28, 10))).toBe('28.57');
    expect(fromSen(accruedProfit(toSen('80'), 28, 99))).toBe('80.00');
    expect(fromSen(accruedProfit(toSen('80'), 28, -3))).toBe('0.00');
  });

  it('commission: RM 1,000 at 2.5% (test value only) -> RM 25.00', () => {
    expect(fromSen(commissionAmount(toSen('1000'), '2.5'))).toBe('25.00');
  });

  it('rejects invalid plan combinations', () => {
    expect(() => project(toSen('100'), pct('80', { payoutTiming: 'WEEKLY', durationValue: 10 }), '2026-12-15')).toThrow();
    expect(() => project(toSen('100'), pct('80', { payoutTiming: 'MONTHLY' }), '2026-12-15')).toThrow();
    expect(() => project(toSen('100'), pct('1', { durationUnit: 'MONTHS', durationValue: 3, payoutTiming: 'WEEKLY' }), '2026-12-15')).toThrow();
  });

  it('formats money and dates', () => {
    expect(formatRM(toSen('1000'))).toBe('RM 1,000.00');
    expect(formatDate('2026-12-15')).toBe('15 Dec 2026');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });

  it('refuses more than two decimals of money', () => {
    expect(() => toSen('1.005')).toThrow();
  });
});
