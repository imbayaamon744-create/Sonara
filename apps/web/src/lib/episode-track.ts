import type { EpisodeSummary, PodcastSummary, TrackSummary } from '@sonara/shared';

/**
 * Episodes ride through the music player as track-shaped items with an `ep:` id prefix.
 * Their "artist" is the show (id = podcast id) and their "album" points at the episode.
 */
export const EPISODE_PREFIX = 'ep:';

export const isEpisodeId = (id: string): boolean => id.startsWith(EPISODE_PREFIX);
export const episodeIdOf = (trackId: string): string => trackId.slice(EPISODE_PREFIX.length);

export function episodeToTrack(
  ep: Pick<EpisodeSummary, 'id' | 'title' | 'durationMs' | 'explicit' | 'imageUrl'>,
  podcast: Pick<PodcastSummary, 'id' | 'title' | 'publisher' | 'imageUrl'>,
): TrackSummary {
  return {
    id: `${EPISODE_PREFIX}${ep.id}`,
    title: ep.title,
    durationMs: ep.durationMs ?? 0,
    explicit: ep.explicit,
    streamKind: 'FULL',
    popularity: 0,
    artists: [{ id: podcast.id, name: podcast.title }],
    album: { id: ep.id, title: podcast.publisher, imageUrl: ep.imageUrl ?? podcast.imageUrl },
  };
}

/** Where a track's "album" line links: the album, or the episode page for podcasts. */
export function albumHref(track: { id: string; album?: { id: string } | null }): string | null {
  if (!track.album) return null;
  return isEpisodeId(track.id) ? `/episode/${track.album.id}` : `/album/${track.album.id}`;
}

/** Where a track's artist links: the artist, or the show for podcasts. */
export function artistHref(track: Pick<TrackSummary, 'id'>, artistId: string): string {
  return isEpisodeId(track.id) ? `/podcast/${artistId}` : `/artist/${artistId}`;
}
