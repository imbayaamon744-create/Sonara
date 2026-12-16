import { zodResolver } from '@hookform/resolvers/zod';
import { updateProfileSchema, type AuthUser, type PublicProfile } from '@sonara/shared';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Flag, Link2, Lock, Pencil, User } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useParams } from 'react-router-dom';
import { z } from 'zod';
import { FollowButton } from '@/components/page/actions';
import { ActionBar, PageHero } from '@/components/page/PageHero';
import { Rail, RailItem } from '@/components/page/Rail';
import { Avatar } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { ActionMenuButton } from '@/components/ui/menu';
import { Switch } from '@/components/ui/switch';
import { TextField } from '@/components/ui/text-field';
import { authKeys } from '@/features/auth/auth-api';
import { artistCard, playlistCard } from '@/features/catalog/to-ui';
import { PageError, PageLoading } from '@/features/errors/PageStates';
import { libraryApi, libraryKeys } from '@/features/library/api';
import { PlayableCard } from '@/features/player/PlayableCard';
import { useFollowUser } from '@/features/social/hooks';
import { ApiError } from '@/lib/api';
import { copyLink } from '@/lib/share';
import { useReport } from '@/features/reports/report-store';
import { toast } from '@/lib/toast';

export default function ProfilePage() {
  const { username = '' } = useParams();
  const [editing, setEditing] = useState(false);
  const {
    data: p,
    isPending,
    error,
    refetch,
  } = useQuery({
    queryKey: libraryKeys.profile(username),
    queryFn: () => libraryApi.profile(username),
  });
  if (isPending) return <PageLoading />;
  if (error || !p) return <PageError error={error} onRetry={() => void refetch()} />;
  const hidden = p.isPrivate && !p.isMe;
  return (
    <div className="pb-10">
      <PageHero
        eyebrow="Profile"
        title={p.displayName}
        imageUrl={p.avatarUrl}
        fallbackIcon={User}
        round
        art={
          <Avatar
            name={p.displayName}
            src={p.avatarUrl}
            size="xl"
            className="!size-48 shadow-lift md:!size-56 text-5xl"
          />
        }
        description={p.bio}
        meta={
          <>
            {p.isPrivate && <Lock aria-label="Private profile" className="size-4" />}
            <span className="text-muted">
              {p.playlists.filter((x) => x.isPublic).length} public playlists • {p.followerCount}{' '}
              followers • {p.followingCount} following
            </span>
          </>
        }
      />
      <ActionBar>
        {p.isMe ? (
          <Button variant="outline" size="sm" onClick={() => setEditing(true)}>
            <Pencil aria-hidden /> Edit profile
          </Button>
        ) : (
          <ProfileFollowButton profile={p} />
        )}
        <ActionMenuButton
          label={`More options for ${p.displayName}`}
          size="lg"
          items={[
            {
              id: 'share',
              label: 'Copy link to profile',
              icon: Link2,
              onSelect: () => void copyLink(`/user/${p.username}`, p.displayName),
            },
            ...(p.isMe
              ? []
              : [
                  {
                    id: 'report',
                    label: 'Report profile',
                    icon: Flag,
                    onSelect: () =>
                      useReport
                        .getState()
                        .openReport({ type: 'USER' as const, id: p.id, label: p.displayName }),
                  },
                ]),
          ]}
        />
      </ActionBar>
      {hidden ? (
        <p className="px-4 text-muted sm:px-6">This profile is private.</p>
      ) : (
        <div className="flex flex-col gap-10">
          {p.topArtists.length > 0 && (
            <Rail
              id="top-artists"
              title="Top artists this month"
              subtitle={p.isMe ? 'Only visible to you' : undefined}
            >
              {p.topArtists.map((a) => (
                <RailItem key={a.id}>
                  <PlayableCard {...artistCard(a)} play={{ type: 'artist', id: a.id }} />
                </RailItem>
              ))}
            </Rail>
          )}
          {p.playlists.length > 0 ? (
            <section aria-labelledby="profile-playlists" className="px-4 sm:px-6">
              <h2 id="profile-playlists" className="mb-4 font-display text-2xl font-bold">
                {p.isMe ? 'Your playlists' : 'Public playlists'}
              </h2>
              <ul className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6">
                {p.playlists.map((pl) => (
                  <li key={pl.id}>
                    <PlayableCard {...playlistCard(pl)} play={{ type: 'playlist', id: pl.id }} />
                  </li>
                ))}
              </ul>
            </section>
          ) : (
            <p className="px-4 text-muted sm:px-6">No public playlists yet.</p>
          )}
        </div>
      )}
      {p.isMe && <EditProfileDialog open={editing} onOpenChange={setEditing} profile={p} />}
    </div>
  );
}

const formSchema = z.object({
  displayName: z.string().trim().min(1, 'Enter a name').max(50, 'Keep it under 50 characters'),
  bio: z.string().trim().max(300, 'Keep it under 300 characters'),
});
type Form = z.infer<typeof formSchema>;

function EditProfileDialog({
  open,
  onOpenChange,
  profile,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  profile: { username: string; displayName: string; bio: string | null; isPrivate: boolean };
}) {
  const qc = useQueryClient();
  const [isPrivate, setPrivate] = useState(profile.isPrivate);
  const form = useForm<Form>({
    resolver: zodResolver(formSchema),
    values: { displayName: profile.displayName, bio: profile.bio ?? '' },
  });
  const save = useMutation({
    mutationFn: (f: Form) =>
      libraryApi.updateProfile(
        updateProfileSchema.parse({ displayName: f.displayName, bio: f.bio || null, isPrivate }),
      ),
    onSuccess: (user: AuthUser) => {
      qc.setQueryData(authKeys.me, user);
      void qc.invalidateQueries({ queryKey: libraryKeys.profile(profile.username) });
      onOpenChange(false);
      toast.success('Profile updated');
    },
    onError: (e) => toast.error(e instanceof ApiError ? e.message : 'Couldn’t save your profile.'),
  });
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-bold">Profile details</DialogTitle>
          <DialogDescription className="text-sm text-muted">
            This is how other people see you on Sonara.
          </DialogDescription>
        </DialogHeader>
        <form
          noValidate
          onSubmit={form.handleSubmit((f) => save.mutate(f))}
          className="flex flex-col gap-4"
        >
          <TextField
            label="Display name"
            autoComplete="nickname"
            error={form.formState.errors.displayName?.message}
            {...form.register('displayName')}
          />
          <TextField
            label="Bio"
            autoComplete="off"
            error={form.formState.errors.bio?.message}
            {...form.register('bio')}
          />
          <Switch
            label="Private profile"
            description="Hide your playlists and listening from others."
            checked={isPrivate}
            onCheckedChange={setPrivate}
          />
          <DialogFooter>
            <Button type="submit" disabled={save.isPending}>
              {save.isPending ? 'Saving…' : 'Save'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ProfileFollowButton({ profile }: { profile: PublicProfile }) {
  const follow = useFollowUser(profile.id, profile.username);
  return (
    <FollowButton
      following={profile.followedByMe}
      name={profile.displayName}
      onToggle={() => follow.mutate(!profile.followedByMe)}
    />
  );
}
