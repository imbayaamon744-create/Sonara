import { Injectable } from '@nestjs/common';
import type { Server } from 'socket.io';

export const userRoom = (userId: string) => `user:${userId}`;
export const jamRoom = (code: string) => `jam:${code}`;

/** Lets services push events without depending on the gateway class. */
@Injectable()
export class RealtimeService {
  server: Server | null = null;

  toUsers(userIds: readonly string[], event: string, payload: unknown): void {
    if (!this.server || !userIds.length) return;
    this.server.to(userIds.map(userRoom)).emit(event, payload);
  }

  toRoom(room: string, event: string, payload: unknown): void {
    this.server?.to(room).emit(event, payload);
  }
}
