import { registerDecorator, type ValidationOptions } from 'class-validator';

/**
 * Rejects account numbers that are obviously made up (0000…, 1234567890, 11223344, 12121212, 12341234 …).
 * Real banks issue numbers that do not look like this. A number that passes is still checked by a person, because no
 * software can prove an account exists without the bank.
 */
export function fakeAccountProblem(raw: string): string | null {
  const s = String(raw ?? '').replace(/[\s-]/g, '');
  if (!/^\d+$/.test(s)) return 'Enter the account number using digits only.';
  if (s.length < 8 || s.length > 20) return 'An account number has 8 to 20 digits. Please check it.';
  if (/^(\d)\1+$/.test(s)) return 'This looks like a dummy account number. Please enter the real one.';
  if (new Set(s).size < 4) return 'This looks like a dummy account number. Please enter the real one.';
  const sequential = (t: string) => t.length >= 4 && [...t].every((c, i) => i === 0 || (Number(c) - Number(t[i - 1]) + 10) % 10 === 1) || (t.length >= 4 && [...t].every((c, i) => i === 0 || (Number(t[i - 1]) - Number(c) + 10) % 10 === 1));
  if (sequential(s)) return 'This looks like a dummy account number. Please enter the real one.';
  const collapsed = s.replace(/(\d)\1+/g, '$1');
  if (sequential(collapsed)) return 'This looks like a dummy account number. Please enter the real one.';
  for (let len = 1; len <= Math.floor(s.length / 2); len++) {
    if (s.length % len === 0 && s.slice(0, len).repeat(s.length / len) === s) return 'This looks like a dummy account number. Please enter the real one.';
  }
  if (/^0{4,}/.test(s)) return 'This looks like a dummy account number. Please enter the real one.';
  return null;
}

export function IsRealAccountNumber(options?: ValidationOptions) {
  return (object: object, propertyName: string) => {
    registerDecorator({
      name: 'isRealAccountNumber', target: object.constructor, propertyName, options,
      validator: {
        validate: (v: unknown) => typeof v === 'string' && fakeAccountProblem(v) === null,
        defaultMessage: (a) => fakeAccountProblem(String(a?.value ?? '')) ?? 'Enter a real account number.',
      },
    });
  };
}
