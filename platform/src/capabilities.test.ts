import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectCapabilities } from './capabilities.js';
import { pickHlsStrategy } from './codecs.js';
import { isIOS } from './env.js';
import { requestWakeLock } from './wake-lock.js';
import { setMediaActionHandlers, setPositionState } from './media-session.js';
import { __resetAudioUnlockForTests, installAudioUnlock, isAudioUnlocked } from './audio-unlock.js';

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  __resetAudioUnlockForTests();
});

describe('detectCapabilities', () => {
  it('never throws in a minimal DOM (jsdom lacks most media APIs)', () => {
    const caps = detectCapabilities();
    expect(caps.browser).toBe(true);
    expect(caps.wakeLock).toBe(false);
    expect(caps.mediaSession).toBe(false);
    expect(typeof caps.codecs.mp3).toBe('boolean');
  });
});

describe('pickHlsStrategy', () => {
  const base = { mp3: true, aac: true, opus: false, ogg: false };
  it('prefers native HLS when available (Safari/iOS)', () => {
    expect(pickHlsStrategy({ ...base, nativeHls: true })).toBe('native');
  });
  it('falls back to hls.js when MediaSource exists', () => {
    vi.stubGlobal('MediaSource', function MediaSource() {});
    expect(pickHlsStrategy({ ...base, nativeHls: false })).toBe('hls.js');
  });
  it('reports unsupported without MSE or native HLS', () => {
    expect(pickHlsStrategy({ ...base, nativeHls: false })).toBe('unsupported');
  });
});

describe('isIOS', () => {
  it('detects iPadOS masquerading as Mac', () => {
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15',
    );
    Object.defineProperty(navigator, 'maxTouchPoints', { value: 5, configurable: true });
    try {
      expect(isIOS()).toBe(true);
    } finally {
      Reflect.deleteProperty(navigator, 'maxTouchPoints');
    }
  });
});

describe('graceful degradation', () => {
  it('wake lock resolves null when unsupported', async () => {
    await expect(requestWakeLock()).resolves.toBeNull();
  });
  it('media session helpers are no-ops when unsupported', () => {
    expect(() => setPositionState({ duration: 10, position: 2 })).not.toThrow();
    const cleanup = setMediaActionHandlers({ play: () => undefined });
    expect(() => cleanup()).not.toThrow();
  });
  it('unlocks audio on first gesture without throwing', () => {
    vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
    const onUnlock = vi.fn();
    const cleanup = installAudioUnlock(onUnlock);
    document.dispatchEvent(new Event('pointerdown'));
    document.dispatchEvent(new Event('pointerdown'));
    expect(isAudioUnlocked()).toBe(true);
    expect(onUnlock).toHaveBeenCalledTimes(1);
    cleanup();
  });
});
