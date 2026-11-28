import type { LrcLibTrack, LyricsSearchResult } from '../types';
import { parseLrc } from '../utils/lrcParser';

const LRCLIB_BASE = 'https://lrclib.net/api';

function pickBestSyncedCandidate(
  candidates: LrcLibTrack[],
  duration?: number
): LrcLibTrack | null {
  const withSynced = candidates.filter(
    (item) => typeof item.syncedLyrics === 'string' && item.syncedLyrics.trim().length > 0
  );

  if (withSynced.length === 0) {
    return null;
  }

  if (typeof duration === 'number' && Number.isFinite(duration) && duration > 0) {
    const sorted = [...withSynced].sort((a, b) => {
      const diffA = typeof a.duration === 'number' ? Math.abs(a.duration - duration) : 9999;
      const diffB = typeof b.duration === 'number' ? Math.abs(b.duration - duration) : 9999;
      return diffA - diffB;
    });
    return sorted[0];
  }

  return withSynced[0];
}

/**
 * Search LRCLIB with a free-form query (`artist + title`) and select the best synced match.
 */
export async function searchLyricsManual(
  query: string,
  duration?: number
): Promise<LyricsSearchResult> {
  const cleanQuery = query.trim();
  if (!cleanQuery) {
    return {
      lines: [],
      plainLyrics: null,
      matchedTrack: null,
      candidates: [],
      source: 'none',
    };
  }

  const url = `${LRCLIB_BASE}/search?q=${encodeURIComponent(cleanQuery)}`;
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
  });

  if (!response.ok) {
    throw new Error(`LRCLIB search gagal (${response.status})`);
  }

  const candidates = (await response.json()) as LrcLibTrack[];
  if (!Array.isArray(candidates) || candidates.length === 0) {
    return {
      lines: [],
      plainLyrics: null,
      matchedTrack: null,
      candidates: [],
      source: 'none',
    };
  }

  const bestSynced = pickBestSyncedCandidate(candidates, duration);
  if (bestSynced && bestSynced.syncedLyrics) {
    return {
      lines: parseLrc(bestSynced.syncedLyrics, duration ?? bestSynced.duration),
      plainLyrics: bestSynced.plainLyrics ?? null,
      matchedTrack: bestSynced,
      candidates,
      source: 'search',
    };
  }

  const plainMatch = candidates.find(
    (item) => typeof item.plainLyrics === 'string' && item.plainLyrics.trim().length > 0
  );

  if (plainMatch) {
    return {
      lines: [],
      plainLyrics: plainMatch.plainLyrics,
      matchedTrack: plainMatch,
      candidates,
      source: 'plain-only',
    };
  }

  return {
    lines: [],
    plainLyrics: null,
    matchedTrack: null,
    candidates,
    source: 'none',
  };
}

/**
 * Fetch synced lyrics automatically via LRCLIB `/api/get` with fallback to `/api/search`.
 */
export async function fetchLyricsAuto(
  artist: string,
  title: string,
  duration?: number
): Promise<LyricsSearchResult> {
  const cleanArtist = artist.trim();
  const cleanTitle = title.trim();

  if (cleanArtist && cleanTitle) {
    const params = new URLSearchParams({
      artist_name: cleanArtist,
      track_name: cleanTitle,
    });
    if (typeof duration === 'number' && Number.isFinite(duration) && duration > 0) {
      params.set('duration', String(Math.round(duration)));
    }

    try {
      const response = await fetch(`${LRCLIB_BASE}/get?${params.toString()}`, {
        headers: { Accept: 'application/json' },
      });

      if (response.ok) {
        const track = (await response.json()) as LrcLibTrack;
        if (track.syncedLyrics && track.syncedLyrics.trim().length > 0) {
          return {
            lines: parseLrc(track.syncedLyrics, duration ?? track.duration),
            plainLyrics: track.plainLyrics ?? null,
            matchedTrack: track,
            candidates: [track],
            source: 'exact',
          };
        }
        if (track.plainLyrics && track.plainLyrics.trim().length > 0) {
          const fallback = await searchLyricsManual(`${cleanArtist} ${cleanTitle}`, duration);
          if (fallback.lines.length > 0) {
            return fallback;
          }
          return {
            lines: [],
            plainLyrics: track.plainLyrics,
            matchedTrack: track,
            candidates: [track, ...fallback.candidates],
            source: 'plain-only',
          };
        }
      }
    } catch (err) {
      console.warn('LRCLIB exact match error, falling back to search:', err);
    }
  }

  const fallbackQuery = [cleanArtist, cleanTitle].filter(Boolean).join(' ');
  return searchLyricsManual(fallbackQuery, duration);
}
