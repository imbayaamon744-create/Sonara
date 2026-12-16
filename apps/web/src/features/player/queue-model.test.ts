import { describe, expect, it } from 'vitest';
import { track } from '@/test/fake-engine';
import * as Q from './queue-model';

const tracks = ['A', 'B', 'C', 'D', 'E'].map((t) => track(t));
const titles = (q: Q.QueueState) => q.items.map((i) => i.track.title);
const current = (q: Q.QueueState) => q.items[q.index]?.track.title;
/** Deterministic "random": always picks index 0 → reverses the list. */
const rng0 = () => 0;

describe('queue model', () => {
  it('starts a queue at the chosen track', () => {
    const q = Q.startQueue(Q.EMPTY_QUEUE, tracks, 2);
    expect(titles(q)).toEqual(['A', 'B', 'C', 'D', 'E']);
    expect(current(q)).toBe('C');
  });

  it('with shuffle on, plays the chosen track first and shuffles the rest', () => {
    const q = Q.startQueue({ ...Q.EMPTY_QUEUE, shuffle: true }, tracks, 2, rng0);
    expect(current(q)).toBe('C');
    expect(q.index).toBe(0);
    expect(titles(q).slice(1).sort()).toEqual(['A', 'B', 'D', 'E']);
  });

  it('shuffle keeps history in place and restores the original order when turned off', () => {
    let q = Q.startQueue(Q.EMPTY_QUEUE, tracks, 1);
    q = Q.setShuffle(q, true, rng0);
    expect(titles(q).slice(0, 2)).toEqual(['A', 'B']);
    expect(current(q)).toBe('B');
    q = Q.addToQueue(q, [track('F')]);
    q = Q.setShuffle(q, false);
    expect(titles(q)).toEqual(['A', 'B', 'C', 'D', 'E', 'F']);
    expect(current(q)).toBe('B');
  });

  it('computes next for each repeat mode', () => {
    const q = Q.startQueue(Q.EMPTY_QUEUE, tracks, 4);
    expect(Q.nextIndex(q, 'auto')).toBe(-1);
    expect(Q.nextIndex({ ...q, repeat: 'ALL' }, 'auto')).toBe(0);
    expect(Q.nextIndex({ ...q, repeat: 'ONE' }, 'auto')).toBe(4);
    // Next always moves on, even with repeat-one.
    expect(Q.nextIndex({ ...q, index: 1, repeat: 'ONE' }, 'manual')).toBe(2);
  });

  it('previous restarts after 3 seconds, otherwise goes back', () => {
    const q = Q.startQueue(Q.EMPTY_QUEUE, tracks, 2);
    expect(Q.previousIndex(q, 5000)).toBe('restart');
    expect(Q.previousIndex(q, 1000)).toBe(1);
    expect(Q.previousIndex({ ...q, index: 0 }, 0)).toBe('restart');
    expect(Q.previousIndex({ ...q, index: 0, repeat: 'ALL' }, 0)).toBe(4);
  });

  it('play next inserts after the current track; add to queue appends', () => {
    let q = Q.startQueue(Q.EMPTY_QUEUE, tracks.slice(0, 3), 0);
    q = Q.playNext(q, [track('X')]);
    q = Q.addToQueue(q, [track('Y')]);
    expect(titles(q)).toEqual(['A', 'X', 'B', 'C', 'Y']);
    expect(current(q)).toBe('A');
  });

  it('allows duplicates with distinct ids', () => {
    let q = Q.startQueue(Q.EMPTY_QUEUE, [tracks[0]!], 0);
    q = Q.addToQueue(q, [tracks[0]!]);
    expect(new Set(q.items.map((i) => i.uid)).size).toBe(2);
  });

  it('removes items and keeps the current track selected', () => {
    let q = Q.startQueue(Q.EMPTY_QUEUE, tracks, 2);
    q = Q.removeItem(q, q.items[0]!.uid);
    expect(current(q)).toBe('C');
    q = Q.removeItem(q, q.items[q.index]!.uid); // remove current → next becomes current
    expect(current(q)).toBe('D');
    q = Q.removeItem(Q.startQueue(Q.EMPTY_QUEUE, tracks.slice(0, 2), 1), 'missing');
    expect(current(q)).toBe('B');
  });

  it('removing the last track while it plays selects the new last one', () => {
    let q = Q.startQueue(Q.EMPTY_QUEUE, tracks.slice(0, 2), 1);
    q = Q.removeItem(q, q.items[1]!.uid);
    expect(current(q)).toBe('A');
    q = Q.removeItem(q, q.items[0]!.uid);
    expect(q.index).toBe(-1);
  });

  it('moves items (drag-and-drop / Move up / Move down) and follows the current track', () => {
    let q = Q.startQueue(Q.EMPTY_QUEUE, tracks, 1);
    q = Q.moveItem(q, 4, 2);
    expect(titles(q)).toEqual(['A', 'B', 'E', 'C', 'D']);
    q = Q.moveItem(q, 1, 3);
    expect(current(q)).toBe('B');
    expect(q.index).toBe(3);
    expect(Q.moveItem(q, 0, 99)).toBe(q);
  });

  it('clears everything after the current track', () => {
    const q = Q.clearUpcoming(Q.startQueue(Q.EMPTY_QUEUE, tracks, 1));
    expect(titles(q)).toEqual(['A', 'B']);
  });

  it('cycles repeat off → all → one → off', () => {
    expect(Q.cycleRepeat('OFF')).toBe('ALL');
    expect(Q.cycleRepeat('ALL')).toBe('ONE');
    expect(Q.cycleRepeat('ONE')).toBe('OFF');
  });
});
