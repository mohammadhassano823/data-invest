import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import { env } from '../config/env';
import { scanUpload, UnsafeFile } from './scan';
import { EXT, MAX_UPLOAD_BYTES, sniffMime, type AllowedMime } from './file-check';

export interface StoredFile {
  key: string;
  mimeType: AllowedMime;
  sizeBytes: number;
}

/**
 * Private file storage for KYC documents, receipts and proof files.
 * Files are never public: they open only through short-lived signed links that
 * a feature service hands out after it has checked the user may see the record.
 * Development uses the local disk; staging and production use private S3-compatible storage.
 */
@Injectable()
export class StorageService {
  private readonly root = resolve(process.cwd(), process.env.UPLOAD_DIR ?? 'uploads');

  /** Validates size and real content, then stores under a random key. */
  async save(buffer: Buffer, folder: string): Promise<StoredFile> {
    if (buffer.length === 0) throw new BadRequestException({ code: 'FILE_EMPTY', message: 'The file is empty.' });
    if (buffer.length > MAX_UPLOAD_BYTES) {
      throw new BadRequestException({ code: 'FILE_TOO_LARGE', message: 'The file is too large. The limit is 10 MB.' });
    }
    const mime = sniffMime(buffer);
    if (!mime) {
      throw new BadRequestException({ code: 'FILE_TYPE', message: 'Only JPG, PNG or PDF files are allowed.' });
    }
    try { await scanUpload(buffer, mime); } catch (e) { if (e instanceof UnsafeFile) throw new BadRequestException({ code: 'FILE_UNSAFE', message: e.message }); throw e; }
    const safeFolder = folder.replace(/[^a-z0-9/_-]/gi, '');
    const key = `${safeFolder}/${randomUUID()}.${EXT[mime]}`;
    const path = this.pathFor(key);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, buffer);
    return { key, mimeType: mime, sizeBytes: buffer.length };
  }

  async read(key: string): Promise<Buffer> {
    try {
      return await readFile(this.pathFor(key));
    } catch {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Not found.' });
    }
  }

  /** A link that works for a few minutes only. Call this only after checking permission. */
  signedUrl(key: string, ttlSeconds = 120): string {
    const exp = Math.floor(Date.now() / 1000) + ttlSeconds;
    const payload = Buffer.from(JSON.stringify({ k: key, e: exp })).toString('base64url');
    return `/api/files/${payload}.${this.sign(payload)}`;
  }

  verifyToken(token: string): string {
    const [payload, sig] = token.split('.');
    if (!payload || !sig) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Not found.' });
    const expected = this.sign(payload);
    const ok = sig.length === expected.length && timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
    if (!ok) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Not found.' });
    let data: { k: string; e: number };
    try {
      data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    } catch {
      throw new NotFoundException({ code: 'NOT_FOUND', message: 'Not found.' });
    }
    if (data.e < Math.floor(Date.now() / 1000)) {
      throw new NotFoundException({ code: 'LINK_EXPIRED', message: 'This link has expired. Please open the file again.' });
    }
    return data.k;
  }

  private sign(payload: string) {
    return createHmac('sha256', env.hmacKey).update(`file:${payload}`).digest('base64url');
  }

  private pathFor(key: string): string {
    const p = resolve(this.root, key);
    if (!p.startsWith(this.root + sep)) throw new NotFoundException({ code: 'NOT_FOUND', message: 'Not found.' });
    return p;
  }
}
