import { parseBlob } from 'music-metadata';
import type { TrackMetadata } from '../types';

const NOISE_PATTERNS: RegExp[] = [
  /\((?:official\s*(?:music\s*)?(?:video|audio|lyric\s*video|visualizer)|lyrics?|audio|hd|hq|mv|live|remix\s*audio)\)/gi,
  /\[(?:official\s*(?:music\s*)?(?:video|audio|lyric\s*video|visualizer)|mp3|flac|wav|m4a|aac|320\s*kbps|256\s*kbps|192\s*kbps|128\s*kbps|hd|hq|lyrics?)\]/gi,
  /\b(?:320|256|192|128)\s*kbps\b/gi,
  /\((?:ft\.?|feat\.?|featuring)\s+[^)]+\)/gi,
  /\[(?:ft\.?|feat\.?|featuring)\s+[^\]]+\]/gi,
];

const WEBSITE_TAG_PATTERNS: RegExp[] = [
  /\s*[-–—|]\s*(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|id|co|io|info|xyz|me|tv|cc|biz|online|site|web\.id|co\.id)\b(?:\/\S*)?/gi,
  /\(\s*(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|id|co|io|info|xyz|me|tv|cc|biz|online|site|web\.id|co\.id)\b[^)]*\)/gi,
  /\[\s*(?:https?:\/\/)?(?:www\.)?[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|id|co|io|info|xyz|me|tv|cc|biz|online|site|web\.id|co\.id)\b[^\]]*\]/gi,
  /(?:https?:\/\/|www\.)[a-z0-9-]+(?:\.[a-z0-9-]+)*\.(?:com|net|org|id|co|io|info|xyz|me|tv|cc|biz|online|site|web\.id|co\.id)\b(?:\/\S*)?/gi,
];

/**
 * Strip website domains/URLs and common download noise tags from an ID3 title/artist tag
 * while preserving legitimate hyphenated words like "Hati-Hati di Jalan".
 */
export function cleanTrackTag(raw: string): string {
  let cleaned = raw;

  for (const pattern of WEBSITE_TAG_PATTERNS) {
    cleaned = cleaned.replace(pattern, ' ');
  }

  for (const pattern of NOISE_PATTERNS) {
    cleaned = cleaned.replace(pattern, ' ');
  }

  return cleaned
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s\-–—|]+|[\s\-–—|]+$/g, '')
    .trim();
}

/**
 * Remove file extensions and common download/video noise tags from an audio filename.
 */
export function cleanFilename(filename: string): string {
  const withoutExt = filename.replace(/\.[^/.]+$/, '').replace(/_/g, ' ');
  return cleanTrackTag(withoutExt);
}

/**
 * Extract `artist` and `title` from a cleaned filename (e.g., "Artist - Title").
 */
export function parseArtistTitleFromFilename(filename: string): {
  artist: string;
  title: string;
} {
  const cleaned = cleanFilename(filename);
  const parts = cleaned.split(/\s+[-–—]\s+/);

  if (parts.length >= 2) {
    const artist = parts[0].trim();
    const title = parts.slice(1).join(' - ').trim();
    if (artist && title) {
      return { artist, title };
    }
  }

  return {
    artist: '',
    title: cleaned || 'Untitled Track',
  };
}

function probeAudioDuration(audioUrl: string): Promise<number> {
  return new Promise((resolve) => {
    const audio = new Audio();
    let settled = false;

    const finish = (duration: number) => {
      if (settled) return;
      settled = true;
      audio.removeAttribute('src');
      audio.load();
      resolve(Number.isFinite(duration) && duration > 0 ? duration : 0);
    };

    const timer = window.setTimeout(() => finish(0), 3000);

    audio.addEventListener(
      'loadedmetadata',
      () => {
        window.clearTimeout(timer);
        finish(audio.duration);
      },
      { once: true }
    );

    audio.addEventListener(
      'error',
      () => {
        window.clearTimeout(timer);
        finish(0);
      },
      { once: true }
    );

    audio.src = audioUrl;
  });
}

/**
 * Extract ID3 metadata (title, artist, duration, cover art) from an audio file
 * with automatic fallback to regex-cleaned filename parsing.
 */
export async function extractAudioMetadata(file: File): Promise<TrackMetadata> {
  const audioUrl = URL.createObjectURL(file);
  const fallback = parseArtistTitleFromFilename(file.name);

  let title = '';
  let artist = '';
  let duration = 0;
  let coverUrl: string | null = null;

  try {
    const metadata = await parseBlob(file);
    const rawTitle = metadata.common.title?.trim() ?? '';
    const rawArtist = metadata.common.artist?.trim() ?? '';
    title = rawTitle ? cleanTrackTag(rawTitle) || rawTitle : '';
    artist = rawArtist ? cleanTrackTag(rawArtist) || rawArtist : '';
    duration =
      typeof metadata.format.duration === 'number' && Number.isFinite(metadata.format.duration)
        ? metadata.format.duration
        : 0;

    const picture = metadata.common.picture?.[0];
    if (picture && picture.data && picture.data.length > 0) {
      const blob = new Blob([new Uint8Array(picture.data)], {
        type: picture.format || 'image/jpeg',
      });
      coverUrl = URL.createObjectURL(blob);
    }
  } catch (err) {
    console.warn('Gagal membaca ID3 tag, menggunakan nama file sebagai fallback:', err);
  }

  if (!duration || duration <= 0) {
    duration = await probeAudioDuration(audioUrl);
  }

  return {
    title: title || fallback.title,
    artist: artist || fallback.artist,
    duration,
    coverUrl,
    audioUrl,
  };
}
