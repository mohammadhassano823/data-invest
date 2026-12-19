import { describe, expect, it } from 'vitest';
import { scanUpload, UnsafeFile } from '../src/storage/scan';
import { PNG } from './helpers';

describe('upload scan', () => {
  it('lets a plain picture and a plain PDF through', async () => {
    await scanUpload(PNG, 'image/png');
    await scanUpload(Buffer.from('%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n%%EOF'), 'application/pdf');
  });
  it('blocks a PDF with a script, a launch action or an attached file', async () => {
    for (const bad of ['/JavaScript (app.alert(1))', '/Launch /Win', '/EmbeddedFile', '/OpenAction 5 0 R']) {
      await expect(scanUpload(Buffer.from(`%PDF-1.4\n<< ${bad} >>\n%%EOF`), 'application/pdf')).rejects.toBeInstanceOf(UnsafeFile);
    }
  });
  it('blocks an image with code or hidden data after it', async () => {
    await expect(scanUpload(Buffer.concat([PNG, Buffer.from('<script>alert(1)</script>')]), 'image/png')).rejects.toBeInstanceOf(UnsafeFile);
    await expect(scanUpload(Buffer.concat([PNG, Buffer.alloc(500, 65)]), 'image/png')).rejects.toBeInstanceOf(UnsafeFile);
  });
});
