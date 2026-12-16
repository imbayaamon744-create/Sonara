import { Controller, Get, Header, NotFoundException, Param } from '@nestjs/common';
import type { LyricsResponse } from '@sonara/shared';
import { LyricsService } from './lyrics.service.js';

@Controller('tracks')
export class LyricsController {
  constructor(private readonly lyrics: LyricsService) {}

  @Get(':id/lyrics')
  @Header('Cache-Control', 'private, max-age=3600')
  async get(@Param('id') id: string): Promise<LyricsResponse> {
    const res = await this.lyrics.forTrack(id);
    if (!res)
      throw new NotFoundException({ code: 'NO_LYRICS', message: 'No lyrics for this song' });
    return res;
  }
}
