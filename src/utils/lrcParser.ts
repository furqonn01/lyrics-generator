import type { LyricLine } from '../types';

const TIMESTAMP_REGEX = /\[(\d{2}):(\d{2})\.(\d{2,3})\]/g;
const OFFSET_TAG_REGEX = /^\[offset:([+-]?\d+)\]$/i;

interface RawLrcEntry {
  startTime: number;
  text: string;
}

/**
 * Parse an `.lrc` string into sorted `LyricLine[]` with computed `endTime`.
 * Handles 2-digit and 3-digit fractional timestamps, multiple timestamps per line,
 * `[offset:±ms]` header tags, and empty timestamped break markers.
 */
export function parseLrc(lrcContent: string, trackDuration?: number): LyricLine[] {
  if (!lrcContent || !lrcContent.trim()) {
    return [];
  }

  const lines = lrcContent.split(/\r?\n/);
  let offsetSeconds = 0;
  const rawEntries: RawLrcEntry[] = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;

    const offsetMatch = trimmed.match(OFFSET_TAG_REGEX);
    if (offsetMatch) {
      const ms = Number.parseInt(offsetMatch[1], 10);
      if (!Number.isNaN(ms)) {
        offsetSeconds = ms / 1000;
      }
      continue;
    }

    TIMESTAMP_REGEX.lastIndex = 0;
    const timestamps: number[] = [];
    let match: RegExpExecArray | null;

    while ((match = TIMESTAMP_REGEX.exec(trimmed)) !== null) {
      const minutes = Number.parseInt(match[1], 10);
      const seconds = Number.parseInt(match[2], 10);
      const fraction = Number.parseFloat(`0.${match[3]}`);
      const time = minutes * 60 + seconds + fraction;
      timestamps.push(time);
    }

    if (timestamps.length === 0) {
      continue;
    }

    const text = trimmed.replace(TIMESTAMP_REGEX, '').trim();
    for (const ts of timestamps) {
      rawEntries.push({
        startTime: Math.max(0, Number((ts + offsetSeconds).toFixed(3))),
        text,
      });
    }
  }

  if (rawEntries.length === 0) {
    return [];
  }

  rawEntries.sort((a, b) => a.startTime - b.startTime);

  const validDuration =
    typeof trackDuration === 'number' && Number.isFinite(trackDuration) && trackDuration > 0
      ? trackDuration
      : undefined;

  const parsed: LyricLine[] = [];
  let lineCounter = 0;

  for (let i = 0; i < rawEntries.length; i++) {
    const current = rawEntries[i];
    if (!current.text) {
      // Empty timestamped lines serve only to cap the previous line's endTime.
      continue;
    }

    const next = rawEntries[i + 1];
    let endTime = next
      ? Math.max(current.startTime + 0.1, next.startTime)
      : validDuration && validDuration > current.startTime
        ? validDuration
        : current.startTime + 5;

    if (validDuration && endTime > validDuration && validDuration > current.startTime) {
      endTime = validDuration;
    }

    parsed.push({
      id: `line-${lineCounter}-${Math.round(current.startTime * 100)}`,
      startTime: current.startTime,
      endTime: Number(endTime.toFixed(3)),
      text: current.text,
    });
    lineCounter++;
  }

  return parsed;
}

/**
 * Sort lyric lines chronologically and recalculate non-overlapping `endTime` values.
 */
export function normalizeLyricTimings(
  lines: LyricLine[],
  trackDuration?: number
): LyricLine[] {
  if (lines.length === 0) return [];

  const validDuration =
    typeof trackDuration === 'number' && Number.isFinite(trackDuration) && trackDuration > 0
      ? trackDuration
      : undefined;

  const sorted = [...lines].sort((a, b) => a.startTime - b.startTime);

  return sorted.map((line, index) => {
    const startTime = Math.max(0, Number(line.startTime.toFixed(2)));
    const next = sorted[index + 1];
    let endTime = next
      ? Math.max(startTime + 0.1, next.startTime)
      : validDuration && validDuration > startTime
        ? validDuration
        : startTime + 5;

    if (validDuration && endTime > validDuration && validDuration > startTime) {
      endTime = validDuration;
    }

    return {
      ...line,
      startTime,
      endTime: Number(endTime.toFixed(2)),
    };
  });
}

/**
 * Shift all lyric timestamps globally by `deltaSeconds`, clamped to >= 0.
 */
export function applySyncOffset(
  lines: LyricLine[],
  deltaSeconds: number,
  trackDuration?: number
): LyricLine[] {
  const validDuration =
    typeof trackDuration === 'number' && Number.isFinite(trackDuration) && trackDuration > 0
      ? trackDuration
      : undefined;

  return lines.map((line) => {
    const nextStart = Math.max(0, Number((line.startTime + deltaSeconds).toFixed(3)));
    let nextEnd = Math.max(nextStart + 0.1, Number((line.endTime + deltaSeconds).toFixed(3)));
    if (validDuration && nextEnd > validDuration && validDuration > nextStart) {
      nextEnd = validDuration;
    }
    return {
      ...line,
      startTime: nextStart,
      endTime: nextEnd,
    };
  });
}

/**
 * Format seconds as `mm:ss`.
 */
export function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) {
    return '00:00';
  }
  const totalSeconds = Math.floor(seconds);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

/**
 * Format seconds as `[mm:ss.xx]` for LRC display & export.
 */
export function formatLrcTime(seconds: number): string {
  const clamped = Number.isFinite(seconds) && seconds > 0 ? seconds : 0;
  const mins = Math.floor(clamped / 60);
  const secs = Math.floor(clamped % 60);
  const centis = Math.floor((clamped - Math.floor(clamped)) * 100 + 0.0001);
  return `[${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(centis).padStart(2, '0')}]`;
}

/**
 * Serialize `LyricLine[]` back into standard `.lrc` text format.
 */
export function serializeLrc(lines: LyricLine[]): string {
  return [...lines]
    .sort((a, b) => a.startTime - b.startTime)
    .map((line) => `${formatLrcTime(line.startTime)}${line.text}`)
    .join('\n');
}
