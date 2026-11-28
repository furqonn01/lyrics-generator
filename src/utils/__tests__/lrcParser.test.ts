import { describe, expect, it } from 'vitest';
import {
  applySyncOffset,
  formatLrcTime,
  formatTime,
  normalizeLyricTimings,
  parseLrc,
  serializeLrc,
} from '../lrcParser';

describe('lrcParser', () => {
  it('parses 2-digit and 3-digit fractional timestamps accurately', () => {
    const lrc = `
[00:12.50]First line
[01:05.250]Second line
`;
    const result = parseLrc(lrc, 90);
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({
      startTime: 12.5,
      endTime: 65.25,
      text: 'First line',
    });
    expect(result[1]).toMatchObject({
      startTime: 65.25,
      endTime: 90,
      text: 'Second line',
    });
  });

  it('expands multi-timestamp lines and sorts chronologically', () => {
    const lrc = `
[00:10.00][00:40.00]Chorus line
[00:25.00]Verse line
`;
    const result = parseLrc(lrc, 60);
    expect(result).toHaveLength(3);
    expect(result.map((l) => [l.startTime, l.endTime, l.text])).toEqual([
      [10, 25, 'Chorus line'],
      [25, 40, 'Verse line'],
      [40, 60, 'Chorus line'],
    ]);
  });

  it('applies [offset:±ms] header tags and clamps to >= 0', () => {
    const lrc = `
[offset:-500]
[00:00.20]Early start
[00:05.00]Next line
`;
    const result = parseLrc(lrc, 10);
    expect(result[0].startTime).toBe(0);
    expect(result[1].startTime).toBe(4.5);
  });

  it('uses empty timestamped lines to terminate previous line endTime without emitting empty text', () => {
    const lrc = `
[00:02.00]Sing here
[00:08.00]
[00:15.00]Resume here
`;
    const result = parseLrc(lrc, 20);
    expect(result).toHaveLength(2);
    expect(result[0]).toMatchObject({
      startTime: 2,
      endTime: 8,
      text: 'Sing here',
    });
    expect(result[1]).toMatchObject({
      startTime: 15,
      endTime: 20,
      text: 'Resume here',
    });
  });

  it('shifts timestamps via applySyncOffset and roundtrips via serializeLrc', () => {
    const base = parseLrc('[00:01.00]Hello\n[00:04.50]World', 10);
    const shifted = applySyncOffset(base, -1.5, 10);
    expect(shifted[0].startTime).toBe(0);
    expect(shifted[1].startTime).toBe(3);

    const serialized = serializeLrc(shifted);
    expect(serialized).toBe('[00:00.00]Hello\n[00:03.00]World');
  });

  it('normalizes out-of-order lyric timestamps and recalculates non-overlapping endTime values', () => {
    const unsorted = [
      { id: 'b', startTime: 12, endTime: 18, text: 'Second' },
      { id: 'a', startTime: 4, endTime: 20, text: 'First' },
    ];
    const normalized = normalizeLyricTimings(unsorted, 25);
    expect(normalized.map((l) => [l.id, l.startTime, l.endTime])).toEqual([
      ['a', 4, 12],
      ['b', 12, 25],
    ]);
  });

  it('formats display and LRC timestamps cleanly', () => {
    expect(formatTime(0)).toBe('00:00');
    expect(formatTime(75)).toBe('01:15');
    expect(formatLrcTime(65.25)).toBe('[01:05.25]');
  });
});
