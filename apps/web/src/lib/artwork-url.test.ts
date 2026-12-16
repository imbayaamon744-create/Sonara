import { describe, expect, it } from 'vitest';
import { artworkSrcSet } from './artwork-url';

describe('artworkSrcSet', () => {
  it('derives Deezer sizes', () => {
    const s = artworkSrcSet(
      'https://cdn-images.dzcdn.net/images/cover/abc/1000x1000-000000-80-0-0.jpg',
    );
    expect(s).toContain('/250x250-000000-80-0-0.jpg 250w');
    expect(s).toContain('/1000x1000-000000-80-0-0.jpg 1000w');
  });
  it('derives Audius and Cover Art Archive sizes', () => {
    expect(artworkSrcSet('https://cn.audius.co/content/x/480x480.jpg')).toContain(
      '/150x150.jpg 150w',
    );
    expect(artworkSrcSet('https://coverartarchive.org/release/r/front-500')).toContain(
      '/front-1200 1200w',
    );
  });
  it('leaves unknown URLs alone', () => {
    expect(artworkSrcSet('https://example.com/a.jpg')).toBeUndefined();
    expect(artworkSrcSet(null)).toBeUndefined();
  });
});
