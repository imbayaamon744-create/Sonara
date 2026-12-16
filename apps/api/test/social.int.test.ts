import type {
  EpisodeDetail,
  FriendActivity,
  LyricsResponse,
  PodcastBrowseResponse,
  PodcastDetail,
  PodcastDirectoryResult,
  PublicProfile,
  StreamResponse,
} from '@sonara/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CatalogImporter } from '../src/modules/catalog/catalog.importer.js';
import { LyricsService } from '../src/modules/lyrics/lyrics.service.js';
import { PodcastsService } from '../src/modules/podcasts/podcasts.service.js';
import { fakeTrack } from './support/fake-providers.js';
import { createTestApp, type TestApp, type TestClient } from './support/test-app.js';

const FEED_URL = 'http://93.184.216.34/feed.xml';
const FEED = `<?xml version="1.0"?>
<rss version="2.0" xmlns:itunes="http://www.itunes.com/dtds/podcast-1.0.dtd" xmlns:content="http://purl.org/rss/1.0/modules/content/">
<channel>
  <title>Night Signals</title>
  <itunes:author>Harbor Radio</itunes:author>
  <description>Stories &amp; sounds after dark.</description>
  <itunes:image href="https://img.example.com/show.jpg"/>
  <itunes:category text="Music"/>
  <item>
    <title>Episode 2: Static</title>
    <guid>ep-2</guid>
    <pubDate>Tue, 10 Nov 2026 10:00:00 GMT</pubDate>
    <enclosure url="https://cdn.example.com/ep2.mp3" type="audio/mpeg" length="1"/>
    <itunes:duration>45:00</itunes:duration>
    <content:encoded><![CDATA[<p>Show notes <a href="https://example.com">link</a></p><script>alert(1)</script><img src=x onerror=alert(1)>]]></content:encoded>
  </item>
  <item>
    <title>Episode 1: Hello</title>
    <guid>ep-1</guid>
    <pubDate>Mon, 02 Nov 2026 10:00:00 GMT</pubDate>
    <enclosure url="https://cdn.example.com/ep1.mp3" type="audio/mpeg" length="1"/>
    <itunes:duration>1800</itunes:duration>
    <description>First one.</description>
  </item>
  <item><title>Video only</title><enclosure url="https://cdn.example.com/v.mp4" type="video/mp4"/></item>
</channel></rss>`;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

describe('lyrics, social and podcasts (integration)', () => {
  let t: TestApp;
  let ana: TestClient;
  let ben: TestClient;
  let ids: string[];
  const lrclibCalls: string[] = [];

  beforeAll(async () => {
    t = await createTestApp();
    ids = await t.app
      .get(CatalogImporter)
      .importTracks([
        fakeTrack('Alpha (feat. Someone)', 'Neon Harbor'),
        fakeTrack('Bravo', 'Neon Harbor'),
      ]);
    await t.prisma.track.update({ where: { id: ids[0] }, data: { durationMs: 200_000 } });
    t.app.get(LyricsService).fetchImpl = (input) => {
      const url = String(input instanceof Request ? input.url : input);
      lrclibCalls.push(url);
      if (url.includes('/api/get?')) return Promise.resolve(json({ message: 'nope' }, 404));
      if (url.includes('track_name=Alpha&'))
        return Promise.resolve(
          json([
            {
              trackName: 'Alpha',
              artistName: 'Neon Harbor',
              duration: 230,
              instrumental: false,
              plainLyrics: 'wrong',
              syncedLyrics: null,
            },
            {
              trackName: 'Alpha',
              artistName: 'Neon Harbor',
              duration: 201,
              instrumental: false,
              plainLyrics: 'one\ntwo',
              syncedLyrics: '[00:01.00]one\n[00:02.50]two',
            },
          ]),
        );
      return Promise.resolve(json([]));
    };
    t.app.get(PodcastsService).fetchImpl = (input) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.startsWith('https://itunes.apple.com/search'))
        return Promise.resolve(
          json({
            results: [
              {
                collectionId: 42,
                collectionName: 'Night Signals',
                artistName: 'Harbor Radio',
                feedUrl: FEED_URL,
                genres: ['Music', 'Podcasts'],
              },
            ],
          }),
        );
      if (url.startsWith('https://itunes.apple.com/lookup?id=42'))
        return Promise.resolve(
          json({
            results: [{ collectionId: 42, collectionName: 'Night Signals', feedUrl: FEED_URL }],
          }),
        );
      if (url.startsWith('https://itunes.apple.com/lookup?id=666'))
        return Promise.resolve(
          json({
            results: [
              { collectionId: 666, collectionName: 'Sneaky', feedUrl: 'http://127.0.0.1:80/admin' },
            ],
          }),
        );
      if (url === FEED_URL)
        return Promise.resolve(
          new Response(FEED, { headers: { 'content-type': 'application/rss+xml' } }),
        );
      return Promise.resolve(new Response('not found', { status: 404 }));
    };
    ana = await t.signUp('Ana Listener');
    ben = await t.signUp('Ben Friend');
  }, 180_000);

  afterAll(async () => t?.close());

  it('serves synced lyrics via the fuzzy search fallback and caches the answer', async () => {
    const r = await ana.get<LyricsResponse>(`/api/tracks/${ids[0]}/lyrics`);
    expect(r.status).toBe(200);
    expect(r.body.synced).toEqual([
      { timeMs: 1000, text: 'one' },
      { timeMs: 2500, text: 'two' },
    ]);
    // "(feat. …)" is dropped for the search.
    expect(lrclibCalls.some((u) => u.includes('/search?track_name=Alpha&'))).toBe(true);
    const calls = lrclibCalls.length;
    await ana.get(`/api/tracks/${ids[0]}/lyrics`);
    expect(lrclibCalls.length).toBe(calls);

    const none = await ana.get<{ code: string }>(`/api/tracks/${ids[1]}/lyrics`);
    expect(none.status).toBe(404);
    expect(none.body.code).toBe('NO_LYRICS');
    expect((await ana.get('/api/tracks/missing/lyrics')).status).toBe(404);
  });

  it('follows users and lists followers / following', async () => {
    expect((await ana.send('PUT', `/api/me/following/${ana.userId}`)).status).toBe(400);
    expect((await ana.send('PUT', `/api/me/following/nobody`)).status).toBe(404);
    expect((await ana.send('PUT', `/api/me/following/${ben.userId}`)).status).toBe(204);
    expect((await ana.send('PUT', `/api/me/following/${ben.userId}`)).status).toBe(204);

    const benProfile = await ana.get<PublicProfile>(`/api/users/${await username(ben)}`);
    expect(benProfile.body).toMatchObject({ followedByMe: true, followerCount: 1 });
    const followers = await ben.get<{ id: string; followedByMe: boolean }[]>(
      `/api/users/${await username(ben)}/followers`,
    );
    expect(followers.body).toEqual([
      expect.objectContaining({ id: ana.userId, followedByMe: false }),
    ]);
  });

  it('shows friends’ live and recent listening, respecting their privacy setting', async () => {
    // Ben listened earlier…
    await ben.send('POST', '/api/me/player/history', {
      trackId: ids[1],
      msPlayed: 60_000,
      completed: true,
      context: null,
    });
    let feed = await ana.get<FriendActivity[]>('/api/me/friends/activity');
    expect(feed.body).toEqual([
      expect.objectContaining({ live: false, track: expect.objectContaining({ title: 'Bravo' }) }),
    ]);
    // …and is playing something now.
    expect(
      (
        await ben.send('POST', '/api/me/player/now-playing', {
          trackId: ids[0],
          context: { type: 'album', id: 'x' },
        })
      ).status,
    ).toBe(204);
    feed = await ana.get<FriendActivity[]>('/api/me/friends/activity');
    expect(feed.body[0]).toMatchObject({
      live: true,
      user: { id: ben.userId },
      context: { type: 'album' },
    });

    await ben.send('PATCH', '/api/me/preferences', { showListeningActivity: false });
    feed = await ana.get<FriendActivity[]>('/api/me/friends/activity');
    expect(feed.body).toEqual([]);
  });

  it('finds shows in the directory, imports a feed with sanitised notes, and tracks progress', async () => {
    const found = await ana.get<PodcastDirectoryResult[]>('/api/podcasts/discover?q=night');
    expect(found.body).toEqual([expect.objectContaining({ itunesId: 42, podcastId: null })]);

    const imported = await ana.send<{ id: string }>('POST', '/api/podcasts/import', {
      itunesId: 42,
    });
    expect(imported.status).toBe(201);
    const id = imported.body.id;
    // Importing again returns the same show.
    expect(
      (await ana.send<{ id: string }>('POST', '/api/podcasts/import', { itunesId: 42 })).body.id,
    ).toBe(id);

    const show = await ana.get<PodcastDetail>(`/api/podcasts/${id}`);
    expect(show.body).toMatchObject({
      title: 'Night Signals',
      publisher: 'Harbor Radio',
      categories: ['Music'],
      subscribed: false,
    });
    expect(show.body.episodes.map((e) => e.title)).toEqual([
      'Episode 2: Static',
      'Episode 1: Hello',
    ]);
    expect(show.body.episodes[0]).toMatchObject({
      durationMs: 2_700_000,
      summary: 'Show notes link',
    });

    const epId = show.body.episodes[0]!.id;
    const ep = await ana.get<EpisodeDetail>(`/api/episodes/${epId}`);
    expect(ep.body.notesHtml).toContain(
      '<a href="https://example.com" target="_blank" rel="noopener noreferrer nofollow">link</a>',
    );
    expect(ep.body.notesHtml).not.toMatch(/script|onerror|<img/);

    const stream = await ana.get<StreamResponse>(`/api/episodes/${epId}/stream`);
    expect(stream.body).toMatchObject({
      trackId: `ep:${epId}`,
      url: 'https://cdn.example.com/ep2.mp3',
      kind: 'FULL',
    });

    expect((await ana.send('PUT', `/api/me/podcasts/${id}`)).status).toBe(204);
    expect(
      (await ana.send('PUT', `/api/me/episodes/${epId}/progress`, { positionMs: 600_000 })).status,
    ).toBe(204);
    let browse = await ana.get<PodcastBrowseResponse>('/api/podcasts');
    expect(browse.body.subscriptions.map((p) => p.id)).toEqual([id]);
    expect(browse.body.continueListening[0]).toMatchObject({
      id: epId,
      progress: { positionMs: 600_000, completed: false },
    });

    // Near the end counts as finished and leaves "continue listening".
    await ana.send('PUT', `/api/me/episodes/${epId}/progress`, { positionMs: 2_690_000 });
    browse = await ana.get<PodcastBrowseResponse>('/api/podcasts');
    expect(browse.body.continueListening).toEqual([]);
    expect((await ana.get<EpisodeDetail>(`/api/episodes/${epId}`)).body.progress).toEqual({
      positionMs: 0,
      completed: true,
    });
  });

  it('refuses feeds that point at private addresses', async () => {
    const r = await ana.send<{ code: string }>('POST', '/api/podcasts/import', { itunesId: 666 });
    expect(r.status).toBe(404);
    expect(r.body.code).toBe('FEED_UNAVAILABLE');
  });

  async function username(c: TestClient): Promise<string> {
    const me = await c.get<{ profile: { username: string } }>('/api/auth/me');
    return me.body.profile.username;
  }
});
