import type { PlayContext } from '../schemas/player.js';
import type { TrackSummary } from './catalog.js';

export interface LyricLine {
  /** Start time of the line in milliseconds. */
  timeMs: number;
  text: string;
}

export interface LyricsResponse {
  source: 'lrclib';
  /** Time-stamped lines (LRC) when available. */
  synced: LyricLine[] | null;
  /** Unsynced text fallback. */
  plain: string | null;
  instrumental: boolean;
}

export interface UserRef {
  id: string;
  username: string;
  displayName: string;
  avatarUrl: string | null;
}

export interface FriendActivity {
  user: UserRef;
  track: TrackSummary;
  context: PlayContext | null;
  /** ISO time the listen was recorded (or the live update arrived). */
  playedAt: string;
  /** Listening right now (updated within the last few minutes). */
  live: boolean;
}

export interface JamMember extends UserRef {
  isHost: boolean;
}

export interface JamState {
  code: string;
  hostId: string;
  members: JamMember[];
  tracks: TrackSummary[];
  index: number;
  isPlaying: boolean;
  /** Position at `updatedAt` (server clock, epoch ms). */
  positionMs: number;
  updatedAt: number;
  /** Server clock when this message was sent — lets clients correct for clock skew. */
  serverNow: number;
  /** Increments on every change, so clients can drop stale messages. */
  version: number;
}
