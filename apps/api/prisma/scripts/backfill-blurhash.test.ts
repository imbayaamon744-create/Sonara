import { decode } from 'blurhash';
import sharp from 'sharp';
import { describe, expect, it } from 'vitest';
import { blurhashFor } from './backfill-blurhash.js';

describe('blurhash backfill', () => {
  it('encodes a remote image into a decodable placeholder', async () => {
    const png = await sharp({
      create: { width: 64, height: 64, channels: 3, background: { r: 30, g: 215, b: 96 } },
    })
      .png()
      .toBuffer();
    const hash = await blurhashFor('http://93.184.216.34/cover.png', () =>
      Promise.resolve(new Response(new Uint8Array(png))),
    );
    expect(hash).toMatch(/^[0-9A-Za-z#$%*+,\-.:;=?@[\]^_{|}~]{6,}$/);
    const px = decode(hash, 4, 4);
    // Roughly the source green.
    expect(px[0]).toBeLessThan(80);
    expect(px[1]).toBeGreaterThan(170);
  });

  it('refuses private hosts', async () => {
    await expect(blurhashFor('http://127.0.0.1/x.png')).rejects.toThrow();
  });
});
