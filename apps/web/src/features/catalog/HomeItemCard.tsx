import type { HomeItem } from '@sonara/shared';
import { PlayableCard } from '@/features/player/PlayableCard';
import { albumCard, artistCard, playlistCard } from './to-ui';
import { GenreTile } from './GenreTile';

/** Renders any home-feed item as the right card type. */
export function HomeItemCard({
  item,
  layout = 'tile',
  priority,
}: {
  item: HomeItem;
  layout?: 'tile' | 'compact';
  priority?: boolean;
}) {
  switch (item.type) {
    case 'album':
      return (
        <PlayableCard
          {...albumCard(item.album)}
          layout={layout}
          priority={priority}
          play={{ type: 'album', id: item.album.id }}
        />
      );
    case 'playlist':
      return (
        <PlayableCard
          {...playlistCard(item.playlist)}
          kind={item.playlist.kind === 'MIX' ? 'mix' : 'playlist'}
          layout={layout}
          priority={priority}
          play={{ type: 'playlist', id: item.playlist.id }}
        />
      );
    case 'artist':
      return (
        <PlayableCard
          {...artistCard(item.artist)}
          layout={layout}
          priority={priority}
          play={{ type: 'artist', id: item.artist.id }}
        />
      );
    case 'genre':
      return <GenreTile genre={item.genre} />;
  }
}
