import { useQuery } from '@tanstack/react-query';
import { Radio, Users } from 'lucide-react';
import { useNavigate, useParams } from 'react-router-dom';
import { Artwork } from '@/components/ui/artwork';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import { ApiError } from '@/lib/api';
import { PageLoading } from '@/features/errors/PageStates';
import { jamApi, joinJam, useJam } from './jam-client';

/** Invite link target: shows who's hosting and what's on, then joins on a tap. */
export default function JoinJamPage() {
  const { code = '' } = useParams();
  const navigate = useNavigate();
  const status = useJam((s) => s.status);
  const current = useJam((s) => s.jam?.code);
  const { data, isPending, error } = useQuery({
    queryKey: ['jam', code.toUpperCase()],
    queryFn: () => jamApi.get(code.toUpperCase()),
    retry: false,
  });

  if (isPending) return <PageLoading />;
  if (error || !data) {
    const gone = error instanceof ApiError && (error.status === 404 || error.status === 400);
    return (
      <div className="flex flex-col items-center gap-4 px-6 pb-10 pt-24 text-center">
        <Radio aria-hidden className="size-12 text-muted" />
        <h1 className="font-display text-2xl font-bold">
          {gone ? 'This Jam has ended' : 'Couldn’t open this Jam'}
        </h1>
        <p className="text-muted">
          {gone
            ? 'Ask the host to start a new one and share the link.'
            : 'Check your connection and try again.'}
        </p>
        <Button variant="outline" onClick={() => navigate('/')}>
          Go home
        </Button>
      </div>
    );
  }

  const host = data.members.find((m) => m.isHost);
  const now = data.tracks[data.index];
  const already = current === data.code;
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-6 px-6 pb-10 pt-24 text-center">
      <span className="flex size-16 items-center justify-center rounded-full bg-accent-gradient text-accent-foreground">
        <Radio aria-hidden className="size-8" />
      </span>
      <div>
        <h1 className="font-display text-3xl font-bold">
          {host ? `${host.displayName}’s Jam` : 'Jam'}
        </h1>
        <p className="mt-1 flex items-center justify-center gap-1.5 text-muted">
          <Users aria-hidden className="size-4" /> {data.members.length} listening
        </p>
      </div>
      <div className="flex -space-x-2" aria-hidden>
        {data.members.slice(0, 6).map((m) => (
          <Avatar
            key={m.id}
            name={m.displayName}
            src={m.avatarUrl}
            size="md"
            decorative
            className="ring-2 ring-background"
          />
        ))}
      </div>
      {now && (
        <div className="flex w-full items-center gap-3 rounded-xl bg-surface p-3 text-left">
          <Artwork src={now.album?.imageUrl ?? null} alt="" className="size-14" />
          <div className="min-w-0">
            <p className="text-xs text-muted">{data.isPlaying ? 'Playing now' : 'Up now'}</p>
            <p className="truncate font-semibold">{now.title}</p>
            <p className="truncate text-sm text-muted">
              {now.artists.map((a) => a.name).join(', ')}
            </p>
          </div>
        </div>
      )}
      <Button
        size="lg"
        block
        loading={status === 'joining'}
        onClick={() => {
          if (already) navigate('/queue');
          else void joinJam(data.code).then((ok) => ok && navigate('/queue'));
        }}
      >
        {already ? 'You’re in — see the queue' : 'Join Jam'}
      </Button>
      <p className="text-xs text-muted">
        Everyone in the Jam can play, pause, skip and add songs. Your own queue is set aside until
        you leave.
      </p>
    </div>
  );
}
