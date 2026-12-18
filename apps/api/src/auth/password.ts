import * as argon2 from 'argon2';

const COMMON = new Set([
  'password', 'password1', 'password123', '1234567890', '12345678910', 'qwertyuiop', 'qwerty12345',
  'iloveyou123', 'admin12345', 'welcome123', 'letmein123', 'abc1234567', 'passw0rd123', '0123456789',
  'changeme123', 'datainvest', 'datainvest123', 'investment', 'malaysia123', 'monkey12345', 'dragon12345',
  'football123', 'baseball123', 'superman123', '1q2w3e4r5t', 'zaq12wsxcde3', 'trustno1234', 'master12345',
]);

export const MIN_PASSWORD = 10;

/** At least 10 characters and not a common password (section 11). Returns an error text or null. */
export function passwordProblem(pw: string, email?: string): string | null {
  if (pw.length < MIN_PASSWORD) return `Password must be at least ${MIN_PASSWORD} characters.`;
  const lower = pw.toLowerCase();
  if (COMMON.has(lower) || /^(.)\1+$/.test(pw)) return 'That password is too common. Please choose a different one.';
  if (email && lower.includes(email.split('@')[0]!.toLowerCase()) && email.split('@')[0]!.length >= 4) {
    return 'Your password should not contain your email name.';
  }
  return null;
}

export const hashPassword = (pw: string) => argon2.hash(pw, { type: argon2.argon2id });
export const verifyPassword = (hash: string, pw: string) => argon2.verify(hash, pw).catch(() => false);
// Used to keep timing equal when the email does not exist.
export const DUMMY_HASH =
  '$argon2id$v=19$m=65536,t=3,p=4$c29tZXNhbHRzb21lc2FsdA$ZmFrZWhhc2hmYWtlaGFzaGZha2VoYXNoZmFrZWhhc2g';
