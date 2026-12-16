import { MediaCard, type MediaCardProps } from '@/components/ui/media-card';
import { selectIsPlaying, usePlayer } from './player-store';
import { usePlayActions } from './use-play-actions';

export interface PlayTarget {
  type: 'album' | 'playlist' | 'artist';
  id: string;
}

/** A MediaCard whose play button starts (or pauses) that album / playlist / artist. */
export function PlayableCard({
  play,
  ...card
}: Omit<MediaCardProps, 'onPlay' | 'isActive' | 'isPlaying'> & { play: PlayTarget }) {
  const isActive = usePlayer((s) => s.context?.type === play.type && s.context.id === play.id);
  const isPlaying = usePlayer(selectIsPlaying);
  const actions = usePlayActions();
  const onPlay = () => {
    if (isActive) {
      usePlayer.getState().toggle();
      return;
    }
    if (play.type === 'album') void actions.playAlbum(play.id);
    else if (play.type === 'playlist') void actions.playPlaylist(play.id);
    else void actions.playArtist(play.id);
  };
  return (
    <MediaCard {...card} onPlay={onPlay} isActive={isActive} isPlaying={isActive && isPlaying} />
  );
}
