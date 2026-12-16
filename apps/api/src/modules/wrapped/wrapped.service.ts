import { Injectable } from '@nestjs/common';
import type { WrappedSummary } from '@sonara/shared';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../../infra/prisma/prisma.service.js';
import { artistSelect, toArtist, toTrack, trackSelect } from '../catalog/catalog.mappers.js';

const DAY = 86_400_000;
const minutes = (ms: number) => Math.round(ms / 60_000);

@Injectable()
export class WrappedService {
  constructor(private readonly prisma: PrismaService) {}

  async summary(userId: string, tz: string, requestedYear?: number): Promise<WrappedSummary> {
    const years = await this.prisma.$queryRaw<{ y: number }[]>`
      SELECT DISTINCT EXTRACT(YEAR FROM played_at AT TIME ZONE ${tz})::int AS y
      FROM listening_history WHERE user_id = ${userId} ORDER BY y DESC`;
    const availableYears = years.map((r) => r.y);
    const thisYear = Number(
      new Intl.DateTimeFormat('en', { timeZone: tz, year: 'numeric' }).format(new Date()),
    );
    const year = requestedYear ?? availableYears[0] ?? thisYear;

    // The year's listens in the listener's local time. The UTC window is widened by a day
    // on each side so the (user_id, played_at) index narrows the scan before the exact test.
    const from = new Date(Date.UTC(year, 0, 1) - DAY);
    const to = new Date(Date.UTC(year + 1, 0, 1) + DAY);
    const h = Prisma.sql`
      SELECT * FROM (
        SELECT track_id, ms_played AS ms, (ms_played >= 30000 OR completed) AS counted,
               played_at AT TIME ZONE ${tz} AS local
        FROM listening_history
        WHERE user_id = ${userId} AND played_at >= ${from} AND played_at < ${to}
      ) x
      WHERE local >= make_timestamp(${year}::int, 1, 1, 0, 0, 0)
        AND local < make_timestamp(${year + 1}::int, 1, 1, 0, 0, 0)`;

    const [totals, artistsCount, topTracks, topArtists, genres, hours, days, months] =
      await Promise.all([
        this.prisma.$queryRaw<{ ms: number; plays: number; tracks: number }[]>`
          WITH h AS (${h})
          SELECT COALESCE(SUM(ms), 0)::float8 AS ms,
                 COUNT(*) FILTER (WHERE counted)::int AS plays,
                 COUNT(DISTINCT track_id)::int AS tracks
          FROM h`,
        this.prisma.$queryRaw<{ n: number }[]>`
          WITH h AS (${h})
          SELECT COUNT(DISTINCT ta.artist_id)::int AS n
          FROM h JOIN track_artists ta ON ta.track_id = h.track_id`,
        this.prisma.$queryRaw<{ id: string; plays: number }[]>`
          WITH h AS (${h})
          SELECT track_id AS id, COUNT(*) FILTER (WHERE counted)::int AS plays
          FROM h GROUP BY track_id
          HAVING COUNT(*) FILTER (WHERE counted) > 0
          ORDER BY plays DESC, SUM(ms) DESC, track_id LIMIT 5`,
        this.prisma.$queryRaw<{ id: string; plays: number; ms: number }[]>`
          WITH h AS (${h})
          SELECT ta.artist_id AS id, COUNT(*) FILTER (WHERE counted)::int AS plays,
                 SUM(h.ms)::float8 AS ms
          FROM h JOIN track_artists ta ON ta.track_id = h.track_id AND ta.position = 0
          GROUP BY ta.artist_id
          ORDER BY ms DESC, plays DESC, ta.artist_id LIMIT 5`,
        this.prisma.$queryRaw<{ name: string; slug: string; ms: number }[]>`
          WITH h AS (${h})
          SELECT g.name, g.slug, SUM(h.ms)::float8 AS ms
          FROM h JOIN track_genres tg ON tg.track_id = h.track_id
          JOIN genres g ON g.id = tg.genre_id
          GROUP BY g.id, g.name, g.slug
          ORDER BY ms DESC, g.slug LIMIT 5`,
        this.prisma.$queryRaw<{ hour: number; ms: number }[]>`
          WITH h AS (${h})
          SELECT EXTRACT(HOUR FROM local)::int AS hour, SUM(ms)::float8 AS ms
          FROM h GROUP BY 1 ORDER BY ms DESC, hour LIMIT 1`,
        this.prisma.$queryRaw<{ day: string; ms: number }[]>`
          WITH h AS (${h})
          SELECT to_char(local, 'YYYY-MM-DD') AS day, SUM(ms)::float8 AS ms
          FROM h GROUP BY 1 ORDER BY ms DESC, day LIMIT 1`,
        this.prisma.$queryRaw<{ month: number; ms: number }[]>`
          WITH h AS (${h})
          SELECT EXTRACT(MONTH FROM local)::int AS month, SUM(ms)::float8 AS ms
          FROM h GROUP BY 1`,
      ]);

    const [trackRows, artistRows] = await Promise.all([
      this.prisma.track.findMany({
        where: { id: { in: topTracks.map((t) => t.id) } },
        select: trackSelect,
      }),
      this.prisma.artist.findMany({
        where: { id: { in: topArtists.map((a) => a.id) } },
        select: artistSelect,
      }),
    ]);
    const tracksById = new Map(trackRows.map((t) => [t.id, t]));
    const artistsById = new Map(artistRows.map((a) => [a.id, a]));

    const totalMs = totals[0]?.ms ?? 0;
    const monthlyMinutes = Array.from({ length: 12 }, () => 0);
    for (const m of months) monthlyMinutes[m.month - 1] = minutes(m.ms);
    const peak = hours[0];
    const busiest = days[0];

    return {
      year,
      availableYears,
      totalMinutes: minutes(totalMs),
      totalPlays: totals[0]?.plays ?? 0,
      uniqueTracks: totals[0]?.tracks ?? 0,
      uniqueArtists: artistsCount[0]?.n ?? 0,
      topTracks: topTracks.flatMap((t) => {
        const row = tracksById.get(t.id);
        return row ? [{ track: toTrack(row), plays: t.plays }] : [];
      }),
      topArtists: topArtists.flatMap((a) => {
        const row = artistsById.get(a.id);
        return row ? [{ artist: toArtist(row), plays: a.plays, minutes: minutes(a.ms) }] : [];
      }),
      topGenres: totalMs
        ? genres.map((g) => ({ name: g.name, slug: g.slug, share: Math.min(1, g.ms / totalMs) }))
        : [],
      peakHour: peak && peak.ms > 0 ? peak.hour : null,
      busiestDay:
        busiest && busiest.ms > 0 ? { date: busiest.day, minutes: minutes(busiest.ms) } : null,
      monthlyMinutes,
    };
  }
}
