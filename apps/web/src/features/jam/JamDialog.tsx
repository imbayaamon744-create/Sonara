import { jamCodeSchema } from '@sonara/shared';
import { Copy, Crown, LogOut, Radio, Users } from 'lucide-react';
import { useState, type FormEvent } from 'react';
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
import { TextField } from '@/components/ui/text-field';
import { copyLink } from '@/lib/share';
import { useSession } from '@/features/auth/hooks';
import { endJam, jamInviteUrl, joinJam, leaveJam, startJam, useJam } from './jam-client';

/** Start, join, share and leave a Jam (a listening session everyone controls together). */
export function JamDialog() {
  const open = useJam((s) => s.dialogOpen);
  const setOpen = useJam((s) => s.setDialogOpen);
  const status = useJam((s) => s.status);
  const jam = useJam((s) => s.jam);
  const { user } = useSession();
  const isHost = !!jam && jam.hostId === user?.id;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{jam ? 'Your Jam' : 'Start a Jam'}</DialogTitle>
          <DialogDescription>
            {jam
              ? 'Everyone in the Jam hears the same thing and can play, pause, skip and add songs.'
              : 'Listen together in real time. Invite friends with a link or a code.'}
          </DialogDescription>
        </DialogHeader>
        {jam ? (
          <div className="flex flex-col gap-5">
            <div className="flex items-center justify-between gap-3 rounded-xl bg-elevated p-4">
              <div>
                <p className="text-xs font-semibold uppercase tracking-wide text-muted">Code</p>
                <p
                  className="font-mono text-3xl font-bold tracking-[0.2em]"
                  aria-label={`Jam code ${jam.code.split('').join(' ')}`}
                >
                  {jam.code}
                </p>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={() => void copyLink(jamInviteUrl(jam.code), 'Join my Jam on Sonara')}
              >
                <Copy aria-hidden /> Invite link
              </Button>
            </div>
            <section aria-labelledby="jam-members">
              <h3 id="jam-members" className="mb-2 flex items-center gap-2 text-sm font-bold">
                <Users aria-hidden className="size-4" /> {jam.members.length} listening
              </h3>
              <ul className="flex flex-col gap-2">
                {jam.members.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 text-sm">
                    <Avatar name={m.displayName} src={m.avatarUrl} size="sm" decorative />
                    <span className="truncate">
                      {m.displayName}
                      {m.id === user?.id && <span className="text-muted"> (you)</span>}
                    </span>
                    {m.isHost && (
                      <span className="ml-auto flex items-center gap-1 text-xs text-muted">
                        <Crown aria-hidden className="size-3.5" /> Host
                      </span>
                    )}
                  </li>
                ))}
              </ul>
            </section>
            <DialogFooter>
              {isHost ? (
                <Button variant="outline" onClick={() => void endJam().then(() => setOpen(false))}>
                  <LogOut aria-hidden /> End Jam for everyone
                </Button>
              ) : (
                <Button
                  variant="outline"
                  onClick={() => void leaveJam().then(() => setOpen(false))}
                >
                  <LogOut aria-hidden /> Leave Jam
                </Button>
              )}
            </DialogFooter>
          </div>
        ) : (
          <div className="flex flex-col gap-6">
            <Button block loading={status === 'joining'} onClick={() => void startJam()}>
              <Radio aria-hidden /> Start a Jam
            </Button>
            <JoinByCode onJoined={() => undefined} />
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function JoinByCode({ onJoined }: { onJoined: () => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();
  const status = useJam((s) => s.status);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const parsed = jamCodeSchema.safeParse(code);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message);
      return;
    }
    setError(undefined);
    void joinJam(parsed.data).then((ok) => ok && onJoined());
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-3 border-t hairline pt-5" noValidate>
      <TextField
        label="Join with a code"
        value={code}
        onChange={(e) => setCode(e.target.value.toUpperCase())}
        maxLength={6}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        placeholder="ABC123"
        error={error}
      />
      <Button type="submit" variant="outline" loading={status === 'joining'}>
        Join
      </Button>
    </form>
  );
}
