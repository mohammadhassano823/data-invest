import { Controller, Get, Header, Param, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Public } from '../common/decorators';
import { sniffMime } from './file-check';
import { StorageService } from './storage.service';

@Controller('files')
export class FilesController {
  constructor(private readonly storage: StorageService) {}

  /** Opens a private file through a signed, expiring link. */
  @Public() @Get(':token')
  @Header('Cache-Control', 'private, no-store')
  @Header('X-Content-Type-Options', 'nosniff')
  async open(@Param('token') token: string, @Res() res: Response) {
    const key = this.storage.verifyToken(token);
    const data = await this.storage.read(key);
    res.type(sniffMime(data) ?? 'application/octet-stream').send(data);
  }
}
