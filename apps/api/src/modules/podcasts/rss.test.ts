import { describe, expect, it } from 'vitest';
import { isPrivateAddress } from '../../lib/safe-url.js';
import { cleanTitle } from '../lyrics/lyrics.service.js';
import { notesExcerpt, parseDuration, sanitizeNotes } from './rss.js';

describe('podcast feed helpers', () => {
  it('parses iTunes durations', () => {
    expect(parseDuration('3600')).toBe(3_600_000);
    expect(parseDuration('61:05')).toBe(3_665_000);
    expect(parseDuration('1:01:05')).toBe(3_665_000);
    expect(parseDuration('abc')).toBeNull();
    expect(parseDuration('')).toBeNull();
  });

  it('keeps only safe markup in show notes', () => {
    const html = sanitizeNotes(
      '<p onclick="x()">Hi <a href="javascript:alert(1)">bad</a> <a href="https://ok.example">ok</a></p><iframe src="x"></iframe>',
    );
    expect(html).toBe(
      '<p>Hi <a target="_blank" rel="noopener noreferrer nofollow">bad</a> <a href="https://ok.example" target="_blank" rel="noopener noreferrer nofollow">ok</a></p>',
    );
    expect(notesExcerpt('<p>One</p><p>Two   three</p>', 9)).toBe('One Two…');
    expect(sanitizeNotes('   ')).toBeNull();
  });
});

describe('isPrivateAddress', () => {
  it.each([
    ['127.0.0.1', true],
    ['10.1.2.3', true],
    ['172.20.0.1', true],
    ['192.168.1.1', true],
    ['169.254.169.254', true],
    ['100.64.0.1', true],
    ['::1', true],
    ['fd00::1', true],
    ['::ffff:127.0.0.1', true],
    ['93.184.216.34', false],
    ['2606:4700::1111', false],
  ])('%s → %s', (ip, expected) => expect(isPrivateAddress(ip)).toBe(expected));
});

describe('cleanTitle', () => {
  it('drops featuring credits and remaster suffixes', () => {
    expect(cleanTitle('Song (feat. Someone)')).toBe('Song');
    expect(cleanTitle('Song [with X]')).toBe('Song');
    expect(cleanTitle('Song - Remastered 2011')).toBe('Song');
    expect(cleanTitle('Song - Live')).toBe('Song');
    expect(cleanTitle('Plain')).toBe('Plain');
  });
});
