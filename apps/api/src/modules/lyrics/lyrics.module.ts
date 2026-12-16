import { Module } from '@nestjs/common';
import { LyricsController } from './lyrics.controller.js';
import { LyricsService } from './lyrics.service.js';

@Module({ controllers: [LyricsController], providers: [LyricsService], exports: [LyricsService] })
export class LyricsModule {}
