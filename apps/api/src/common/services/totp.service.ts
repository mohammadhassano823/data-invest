import { Injectable } from '@nestjs/common';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { PrismaService } from '../../prisma/prisma.service';
import { CryptoService } from './crypto.service';

const ALPHA = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const b32 = (buf: Buffer) => { let bits = '', out = ''; for (const b of buf) bits += b.toString(2).padStart(8, '0'); for (let i = 0; i < bits.length; i += 5) out += ALPHA[parseInt(bits.slice(i, i + 5).padEnd(5, '0'), 2)]; return out; };
const unb32 = (s: string) => { let bits = ''; for (const c of s) bits += ALPHA.indexOf(c).toString(2).padStart(5, '0'); const bytes: number[] = []; for (let i = 0; i + 8 <= bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8), 2)); return Buffer.from(bytes); };

/** Time-based codes (RFC 6238) for Google Authenticator, Microsoft Authenticator, Authy and similar apps. */
export function codeFor(secretB32: string, step: number): string {
  const msg = Buffer.alloc(8); msg.writeBigUInt64BE(BigInt(step));
  const h = createHmac('sha1', unb32(secretB32)).update(msg).digest();
  const o = h[h.length - 1]! & 0xf;
  const n = ((h[o]! & 0x7f) << 24) | (h[o + 1]! << 16) | (h[o + 2]! << 8) | h[o + 3]!;
  return String(n % 1_000_000).padStart(6, '0');
}

@Injectable()
export class TotpService {
  constructor(private readonly prisma: PrismaService, private readonly crypto: CryptoService) {}

  newSecret() { return b32(randomBytes(20)); }
  uri(email: string, secret: string) { return `otpauth://totp/DataNexaPro:${encodeURIComponent(email)}?secret=${secret}&issuer=DataNexaPro&algorithm=SHA1&digits=6&period=30`; }

  /** Accepts the current code and one step either side. A code that was already used is refused. */
  async check(secretB32: string, code: string, lastStep: number | null): Promise<number | null> {
    if (!/^\d{6}$/.test(code)) return null;
    const now = Math.floor(Date.now() / 30_000);
    for (const step of [now, now - 1, now + 1]) {
      if (lastStep !== null && step <= lastStep) continue;
      const a = Buffer.from(codeFor(secretB32, step)); const b = Buffer.from(code);
      if (a.length === b.length && timingSafeEqual(a, b)) return step;
    }
    return null;
  }

  async verifyLogin(user: { id: string; totpSecretEnc: string | null; totpLastStep: number | null }, code: string): Promise<boolean> {
    if (!user.totpSecretEnc) return false;
    const step = await this.check(this.crypto.decrypt(user.totpSecretEnc), code, user.totpLastStep);
    if (step === null) return false;
    const r = await this.prisma.user.updateMany({ where: { id: user.id, OR: [{ totpLastStep: null }, { totpLastStep: { lt: step } }] }, data: { totpLastStep: step } });
    return r.count === 1; // two people using the same code at the same moment: only one wins
  }
}
