import type {
  AdminPage as Page,
  AdminReport,
  AdminTrack,
  AdminUser,
  AdminUserUpdate,
  ReportStatusType,
} from '@sonara/shared';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ShieldAlert } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { useSession } from '@/features/auth/hooks';
import { PageError } from '@/features/errors/PageStates';
import { ApiError } from '@/lib/api';
import { useDebouncedValue } from '@/lib/hooks/use-debounced-value';
import { timeAgo } from '@/lib/relative-time';
import { toast } from '@/lib/toast';
import { adminApi, adminKeys } from './api';

const fmt = new Intl.NumberFormat();
const onError = (e: unknown) =>
  toast.error(e instanceof ApiError ? e.message : 'Something went wrong. Try again.');

/** Admin dashboard: overview, users, catalog takedowns and content reports. */
export default function AdminPage() {
  const { user } = useSession();
  if (user?.role !== 'ADMIN') {
    return (
      <div role="alert" className="flex flex-col items-center gap-3 px-6 pt-32 text-center">
        <ShieldAlert className="size-10 text-muted" aria-hidden />
        <h1 className="font-display text-2xl font-bold">Admins only</h1>
        <p className="max-w-md text-muted">Your account doesn’t have access to this page.</p>
        <Link to="/" className="font-semibold underline">
          Go home
        </Link>
      </div>
    );
  }
  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-6 px-4 pb-16 pt-20 sm:px-6">
      <h1 className="font-display text-3xl font-bold">Admin</h1>
      <Tabs defaultValue="overview">
        <TabsList aria-label="Admin sections">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="users">Users</TabsTrigger>
          <TabsTrigger value="tracks">Tracks</TabsTrigger>
          <TabsTrigger value="reports">Reports</TabsTrigger>
        </TabsList>
        <TabsContent value="overview">
          <Overview />
        </TabsContent>
        <TabsContent value="users">
          <Users selfId={user.id} />
        </TabsContent>
        <TabsContent value="tracks">
          <Tracks />
        </TabsContent>
        <TabsContent value="reports">
          <Reports />
        </TabsContent>
      </Tabs>
    </div>
  );
}

// ── Overview ───────────────────────────────────────────────────────────────────

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl bg-surface p-4">
      <dt className="text-xs font-semibold uppercase tracking-wide text-muted">{label}</dt>
      <dd className="mt-1 font-display text-2xl font-bold tabular-nums">{fmt.format(value)}</dd>
    </div>
  );
}

function StatGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-bold">{title}</h2>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{children}</dl>
    </section>
  );
}

function Overview() {
  const q = useQuery({ queryKey: adminKeys.stats, queryFn: adminApi.stats });
  if (q.error) return <PageError error={q.error} onRetry={() => void q.refetch()} />;
  if (!q.data) return <Skeleton className="h-64 w-full rounded-xl" />;
  const s = q.data;
  return (
    <div className="flex flex-col gap-8">
      <StatGroup title="Listeners">
        <Stat label="Accounts" value={s.users.total} />
        <Stat label="Premium" value={s.users.premium} />
        <Stat label="New this week" value={s.users.newLast7Days} />
        <Stat label="Admins" value={s.users.admins} />
        <Stat label="Disabled" value={s.users.disabled} />
      </StatGroup>
      <StatGroup title="Activity">
        <Stat label="Plays, last 24 h" value={s.activity.listensLast24h} />
        <Stat label="Plays, last 7 days" value={s.activity.listensLast7Days} />
        <Stat label="Active listeners, 7 days" value={s.activity.activeListenersLast7Days} />
        <Stat label="Open reports" value={s.reports.open} />
      </StatGroup>
      <StatGroup title="Catalog">
        <Stat label="Tracks" value={s.catalog.tracks} />
        <Stat label="Full-length" value={s.catalog.fullTracks} />
        <Stat label="Previews" value={s.catalog.previewTracks} />
        <Stat label="Taken down" value={s.catalog.hiddenTracks} />
        <Stat label="Artists" value={s.catalog.artists} />
        <Stat label="Albums" value={s.catalog.albums} />
        <Stat label="Podcasts" value={s.catalog.podcasts} />
        <Stat label="Episodes" value={s.catalog.episodes} />
      </StatGroup>
    </div>
  );
}

// ── Shared list chrome ─────────────────────────────────────────────────────────

function SearchInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <input
      type="search"
      aria-label={label}
      placeholder={label}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="h-11 w-full max-w-sm rounded-full border border-foreground/15 bg-elevated px-4 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent"
    />
  );
}

function Pager<T>({ data, onPage }: { data: Page<T> | undefined; onPage: (page: number) => void }) {
  if (!data || data.total <= data.pageSize) return null;
  const last = Math.ceil(data.total / data.pageSize) - 1;
  return (
    <nav aria-label="Pages" className="flex items-center justify-end gap-3 text-sm">
      <span className="text-muted">
        Page {data.page + 1} of {last + 1}
      </span>
      <Button
        size="sm"
        variant="outline"
        disabled={data.page === 0}
        onClick={() => onPage(data.page - 1)}
      >
        Previous
      </Button>
      <Button
        size="sm"
        variant="outline"
        disabled={data.page >= last}
        onClick={() => onPage(data.page + 1)}
      >
        Next
      </Button>
    </nav>
  );
}

function ListState<T>({
  query,
  empty,
  children,
}: {
  query: { data?: Page<T>; error: unknown; refetch: () => unknown };
  empty: string;
  children: (items: T[]) => ReactNode;
}) {
  if (query.error) return <PageError error={query.error} onRetry={() => void query.refetch()} />;
  if (!query.data) return <Skeleton className="h-48 w-full rounded-xl" />;
  if (!query.data.items.length) return <p className="py-8 text-center text-muted">{empty}</p>;
  return <>{children(query.data.items)}</>;
}

const th = 'px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted';
const td = 'px-3 py-2 align-middle';

// ── Users ──────────────────────────────────────────────────────────────────────

function Users({ selfId }: { selfId: string }) {
  const [text, setText] = useState('');
  const [page, setPage] = useState(0);
  const q = useDebouncedValue(text.trim(), 300);
  const qc = useQueryClient();
  const users = useQuery({
    queryKey: adminKeys.users(q, page),
    queryFn: () => adminApi.users(q, page),
    placeholderData: keepPreviousData,
  });
  const update = useMutation({
    mutationFn: ({ id, body }: { id: string; body: AdminUserUpdate }) =>
      adminApi.updateUser(id, body),
    onSuccess: (u) => {
      toast.success(`Updated ${u.displayName}`);
      void qc.invalidateQueries({ queryKey: adminKeys.all });
    },
    onError,
  });

  return (
    <div className="flex flex-col gap-4">
      <SearchInput
        label="Search users by name or email"
        value={text}
        onChange={(v) => {
          setText(v);
          setPage(0);
        }}
      />
      <ListState query={users} empty="No users found.">
        {(items: AdminUser[]) => (
          <div className="overflow-x-auto rounded-xl bg-surface">
            <table className="w-full min-w-[40rem] text-sm">
              <thead>
                <tr className="border-b hairline">
                  <th className={th}>User</th>
                  <th className={th}>Plan</th>
                  <th className={th}>Role</th>
                  <th className={th}>Joined</th>
                  <th className={th}>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((u) => {
                  const self = u.id === selfId;
                  const busy = update.isPending && update.variables?.id === u.id;
                  return (
                    <tr key={u.id} className="border-b hairline last:border-0">
                      <td className={td}>
                        <Link to={`/user/${u.username}`} className="font-semibold hover:underline">
                          {u.displayName}
                        </Link>
                        <div className="break-all text-xs text-muted">{u.email}</div>
                        {u.disabled && (
                          <Badge variant="neutral" className="mt-1">
                            Disabled
                          </Badge>
                        )}
                      </td>
                      <td className={td}>
                        <select
                          aria-label={`Plan for ${u.displayName}`}
                          value={u.plan}
                          disabled={busy}
                          onChange={(e) =>
                            update.mutate({
                              id: u.id,
                              body: { plan: e.target.value as AdminUser['plan'] },
                            })
                          }
                          className="h-11 rounded-lg border border-foreground/15 bg-elevated px-2"
                        >
                          <option value="FREE">Free</option>
                          <option value="PREMIUM">Premium</option>
                        </select>
                      </td>
                      <td className={td}>
                        <select
                          aria-label={`Role for ${u.displayName}`}
                          value={u.role}
                          disabled={busy || self}
                          onChange={(e) =>
                            update.mutate({
                              id: u.id,
                              body: { role: e.target.value as AdminUser['role'] },
                            })
                          }
                          className="h-11 rounded-lg border border-foreground/15 bg-elevated px-2"
                        >
                          <option value="USER">User</option>
                          <option value="ADMIN">Admin</option>
                        </select>
                      </td>
                      <td className={`${td} whitespace-nowrap text-muted`}>
                        {timeAgo(u.createdAt)}
                      </td>
                      <td className={`${td} text-right`}>
                        {!self && (
                          <Button
                            size="sm"
                            variant={u.disabled ? 'outline' : 'ghost'}
                            disabled={busy}
                            aria-label={`${u.disabled ? 'Enable' : 'Disable'} ${u.displayName}`}
                            onClick={() =>
                              update.mutate({ id: u.id, body: { disabled: !u.disabled } })
                            }
                          >
                            {u.disabled ? 'Enable' : 'Disable'}
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </ListState>
      <Pager data={users.data} onPage={setPage} />
    </div>
  );
}

// ── Tracks ─────────────────────────────────────────────────────────────────────

function Tracks() {
  const [text, setText] = useState('');
  const [page, setPage] = useState(0);
  const q = useDebouncedValue(text.trim(), 300);
  const qc = useQueryClient();
  const tracks = useQuery({
    queryKey: adminKeys.tracks(q, page),
    queryFn: () => adminApi.tracks(q, page),
    placeholderData: keepPreviousData,
  });
  const hide = useMutation({
    mutationFn: ({ id, hidden }: { id: string; hidden: boolean }) =>
      adminApi.setTrackHidden(id, hidden),
    onSuccess: (_, v) => {
      toast.success(v.hidden ? 'Track taken down' : 'Track restored');
      void qc.invalidateQueries({ queryKey: adminKeys.all });
      // Catalog pages may show it as playable; refetch them on next view.
      void qc.invalidateQueries({
        predicate: (query) => query.queryKey[0] !== 'admin' && query.queryKey[0] !== 'auth',
      });
    },
    onError,
  });

  return (
    <div className="flex flex-col gap-4">
      <SearchInput
        label="Search tracks by title or artist"
        value={text}
        onChange={(v) => {
          setText(v);
          setPage(0);
        }}
      />
      <ListState query={tracks} empty="No tracks found.">
        {(items: AdminTrack[]) => (
          <div className="overflow-x-auto rounded-xl bg-surface">
            <table className="w-full min-w-[40rem] text-sm">
              <thead>
                <tr className="border-b hairline">
                  <th className={th}>Track</th>
                  <th className={th}>Stream</th>
                  <th className={th}>Sources</th>
                  <th className={`${th} text-right`}>Plays</th>
                  <th className={th}>
                    <span className="sr-only">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {items.map((t) => (
                  <tr key={t.id} className="border-b hairline last:border-0">
                    <td className={td}>
                      <div className="font-semibold">{t.title}</div>
                      <div className="text-xs text-muted">
                        {t.artists}
                        {t.album ? ` · ${t.album}` : ''}
                      </div>
                    </td>
                    <td className={td}>
                      {t.hidden ? (
                        <Badge variant="neutral">Taken down</Badge>
                      ) : (
                        <Badge variant={t.streamKind === 'FULL' ? 'accent' : 'preview'}>
                          {t.streamKind === 'FULL'
                            ? 'Full'
                            : t.streamKind === 'PREVIEW'
                              ? 'Preview'
                              : 'None'}
                        </Badge>
                      )}
                    </td>
                    <td className={`${td} text-xs text-muted`}>{t.sources.join(', ')}</td>
                    <td className={`${td} text-right tabular-nums`}>{fmt.format(t.plays)}</td>
                    <td className={`${td} text-right`}>
                      <Button
                        size="sm"
                        variant={t.hidden ? 'outline' : 'ghost'}
                        disabled={hide.isPending && hide.variables?.id === t.id}
                        aria-label={`${t.hidden ? 'Restore' : 'Take down'} ${t.title}`}
                        onClick={() => hide.mutate({ id: t.id, hidden: !t.hidden })}
                      >
                        {t.hidden ? 'Restore' : 'Take down'}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </ListState>
      <Pager data={tracks.data} onPage={setPage} />
    </div>
  );
}

// ── Reports ────────────────────────────────────────────────────────────────────

const TARGET_HREF: Partial<Record<string, (id: string) => string>> = {
  ALBUM: (id) => `/album/${id}`,
  ARTIST: (id) => `/artist/${id}`,
  PLAYLIST: (id) => `/playlist/${id}`,
  EPISODE: (id) => `/episode/${id}`,
};

function Reports() {
  const [status, setStatus] = useState<ReportStatusType>('OPEN');
  const [page, setPage] = useState(0);
  const qc = useQueryClient();
  const reports = useQuery({
    queryKey: adminKeys.reports(status, page),
    queryFn: () => adminApi.reports(status, page),
    placeholderData: keepPreviousData,
  });
  const update = useMutation({
    mutationFn: ({ id, next }: { id: string; next: ReportStatusType }) =>
      adminApi.updateReport(id, next),
    onSuccess: (_, v) => {
      toast.success(
        v.next === 'RESOLVED'
          ? 'Marked resolved'
          : v.next === 'DISMISSED'
            ? 'Dismissed'
            : 'Reopened',
      );
      void qc.invalidateQueries({ queryKey: adminKeys.all });
    },
    onError,
  });

  return (
    <div className="flex flex-col gap-4">
      <Tabs
        value={status}
        onValueChange={(v) => {
          setStatus(v as ReportStatusType);
          setPage(0);
        }}
      >
        <TabsList variant="underline" aria-label="Report status">
          <TabsTrigger value="OPEN">Open</TabsTrigger>
          <TabsTrigger value="RESOLVED">Resolved</TabsTrigger>
          <TabsTrigger value="DISMISSED">Dismissed</TabsTrigger>
        </TabsList>
      </Tabs>
      <ListState query={reports} empty="Nothing here.">
        {(items: AdminReport[]) => (
          <ul className="flex flex-col gap-3">
            {items.map((r) => {
              const href = TARGET_HREF[r.targetType]?.(r.targetId);
              const label = r.targetLabel ?? '(removed)';
              return (
                <li
                  key={r.id}
                  className="flex flex-col gap-2 rounded-xl bg-surface p-4 sm:flex-row sm:items-start sm:justify-between"
                >
                  <div className="min-w-0">
                    <p className="text-xs font-semibold uppercase tracking-wide text-muted">
                      {r.targetType.toLowerCase()} · {timeAgo(r.createdAt)}
                    </p>
                    <p className="font-semibold">
                      {href ? (
                        <Link to={href} className="hover:underline">
                          {label}
                        </Link>
                      ) : (
                        label
                      )}
                    </p>
                    <p className="text-sm">{r.reason}</p>
                    {r.details && (
                      <p className="mt-1 whitespace-pre-line text-sm text-muted">{r.details}</p>
                    )}
                    <p className="mt-1 text-xs text-muted">
                      Reported by {r.reporter?.displayName ?? 'a deleted account'}
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    {status === 'OPEN' ? (
                      <>
                        <Button
                          size="sm"
                          onClick={() => update.mutate({ id: r.id, next: 'RESOLVED' })}
                        >
                          Resolve
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => update.mutate({ id: r.id, next: 'DISMISSED' })}
                        >
                          Dismiss
                        </Button>
                      </>
                    ) : (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => update.mutate({ id: r.id, next: 'OPEN' })}
                      >
                        Reopen
                      </Button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </ListState>
      <Pager data={reports.data} onPage={setPage} />
    </div>
  );
}
