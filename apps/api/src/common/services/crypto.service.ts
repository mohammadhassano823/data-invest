import { Injectable } from '@nestjs/common';
import { createCipheriv, createDecipheriv, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';
import { env } from '../../config/env';

/** Encryption for ID and bank account numbers (stored encrypted, shown as last 4 digits only). */
@Injectable()
export class CryptoService {
  private readonly key = Buffer.from(env.fieldEncryptionKey, 'hex');

  encrypt(plain: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    const ct = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return ['v1', iv.toString('base64'), tag.toString('base64'), ct.toString('base64')].join(':');
  }

  decrypt(payload: string): string {
    const [v, iv, tag, ct] = payload.split(':');
    if (v !== 'v1' || !iv || !tag || !ct) throw new Error('Unsupported ciphertext');
    const d = createDecipheriv('aes-256-gcm', this.key, Buffer.from(iv, 'base64'));
    d.setAuthTag(Buffer.from(tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(ct, 'base64')), d.final()]).toString('utf8');
  }

  /** Keyed hash, used to detect the same ID / bank number on two accounts without decrypting. */
  hmac(value: string): string {
    return createHmac('sha256', env.hmacKey).update(value.replace(/\s+/g, '').toUpperCase()).digest('hex');
  }

  last4(value: string): string {
    return value.replace(/\s+/g, '').slice(-4);
  }

  /** Random numeric OTP, e.g. 6 digits. */
  otp(digits = 6): string {
    return randomInt(0, 10 ** digits).toString().padStart(digits, '0');
  }

  token(bytes = 48): string {
    return randomBytes(bytes).toString('base64url');
  }

  sha256(value: string): string {
    return createHmac('sha256', env.hmacKey).update(value).digest('hex');
  }

  safeEqual(a: string, b: string): boolean {
    const ab = Buffer.from(a);
    const bb = Buffer.from(b);
    return ab.length === bb.length && timingSafeEqual(ab, bb);
  }
}
