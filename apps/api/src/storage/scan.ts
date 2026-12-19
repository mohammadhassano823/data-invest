import { Socket } from 'node:net';
import { env } from '../config/env';

export class UnsafeFile extends Error {}

/** A PDF that can run a script, open a program or hide a file inside it is not what an investor or an admin should be sending. */
const PDF_DANGERS = [/\/JavaScript\b/, /\/JS\b/, /\/Launch\b/, /\/EmbeddedFile\b/, /\/OpenAction\b/, /\/RichMedia\b/, /\/XFA\b/];

/** An image is only an image: nothing may follow the end of the picture, and no script tag may hide inside it. */
function imageProblem(b: Buffer, mime: string): string | null {
  const text = b.toString('latin1');
  if (/<\s*script|<\?php|<%|eval\(/i.test(text)) return 'It contains program code.';
  if (mime === 'image/jpeg') {
    const end = b.lastIndexOf(Buffer.from([0xff, 0xd9]));
    if (end >= 0 && b.length - (end + 2) > 64) return 'It has extra data hidden after the picture.';
  }
  if (mime === 'image/png') {
    const end = b.lastIndexOf(Buffer.from('IEND'));
    if (end >= 0 && b.length - (end + 8) > 64) return 'It has extra data hidden after the picture.';
  }
  return null;
}

/** Talks to a ClamAV server (clamd) when CLAMAV_HOST is set. */
function clamScan(buf: Buffer): Promise<string | null> {
  return new Promise((resolve, reject) => {
    const [host, port] = (env.clamavHost ?? '').split(':');
    const s = new Socket(); let out = '';
    s.setTimeout(15_000, () => { s.destroy(); reject(new Error('antivirus timed out')); });
    s.on('error', reject);
    s.on('data', (d) => { out += d.toString(); });
    s.on('close', () => resolve(/FOUND/.test(out) ? out.trim() : null));
    s.connect(Number(port ?? 3310), host!, () => {
      s.write('zINSTREAM\0');
      for (let i = 0; i < buf.length; i += 65_536) { const c = buf.subarray(i, i + 65_536); const len = Buffer.alloc(4); len.writeUInt32BE(c.length); s.write(len); s.write(c); }
      s.write(Buffer.alloc(4));
    });
  });
}

export async function scanUpload(buf: Buffer, mime: string): Promise<void> {
  if (mime === 'application/pdf') {
    const text = buf.toString('latin1');
    if (PDF_DANGERS.some((r) => r.test(text))) throw new UnsafeFile('This PDF contains active content (a script or an attached file). Please send a plain PDF or a photo.');
  } else {
    const p = imageProblem(buf, mime);
    if (p) throw new UnsafeFile(`This image is not safe to store. ${p}`);
  }
  if (env.clamavHost) {
    let found: string | null;
    try { found = await clamScan(buf); } catch { throw new UnsafeFile('We could not scan this file right now. Please try again in a moment.'); }
    if (found) throw new UnsafeFile('This file was blocked by the virus scan.');
  }
}
