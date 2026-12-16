import { act, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { json, mockApi } from '@/test/fake-api';
import { renderRoute } from '@/test/render';
import { resources } from './resources';
import { i18n, setLanguage } from '.';

const keysOf = (o: object, prefix = ''): string[] =>
  Object.entries(o).flatMap(([k, v]) =>
    typeof v === 'object' && v ? keysOf(v as object, `${prefix}${k}.`) : [`${prefix}${k}`],
  );

afterEach(() => act(() => setLanguage('en')));

describe('i18n', () => {
  it('translates every key in every language', () => {
    const en = keysOf(resources.en).sort();
    for (const [lng, messages] of Object.entries(resources)) {
      expect(keysOf(messages).sort(), lng).toEqual(en);
    }
  });

  it('follows the account language and sets <html lang>', async () => {
    mockApi({
      signedIn: true,
      overrides: {
        'GET /api/me/preferences': () =>
          json(200, {
            language: 'sw',
            streamingQuality: 'auto',
            allowExplicit: true,
            showListeningActivity: true,
            showRecentlyPlayed: true,
          }),
      },
    });
    renderRoute('/settings');
    expect(
      await screen.findByRole('heading', { name: 'Mipangilio', level: 1 }),
    ).toBeInTheDocument();
    expect(document.documentElement.lang).toBe('sw');
    const nav = screen.getAllByRole('navigation', { name: 'Kuu' })[0]!;
    expect(within(nav).getByRole('link', { name: 'Nyumbani' })).toBeInTheDocument();
    expect(i18n.language).toBe('sw');
  });
});
