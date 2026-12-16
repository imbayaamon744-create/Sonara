import { describe, expect, it } from 'vitest';
import { entityKey, idColumns } from './catalog.persist.js';

describe('seed persistence helpers', () => {
  it('maps provider ids to columns', () => {
    expect(idColumns({ deezer: '1', audius: 'a' })).toEqual({ deezerId: '1', audiusId: 'a' });
    expect(idColumns({})).toEqual({});
  });

  it('derives a stable entity key with provider precedence', () => {
    expect(entityKey({ audius: 'a', deezer: '1' })).toBe('deezer:1');
    expect(entityKey({ jamendo: 'j' })).toBe('jamendo:j');
    expect(entityKey({})).toBeNull();
  });
});
