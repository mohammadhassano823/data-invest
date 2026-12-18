import { fromSen, toSen } from '@datainvest/shared';

/** Money as text with exactly two decimals ("250.00"). Decimal values from the database drop trailing zeros. */
export const rm = (d: { toString(): string }): string => fromSen(toSen(d.toString()));
