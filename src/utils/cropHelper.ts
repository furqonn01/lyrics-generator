import type { BgVideoCropConfig, CropConfig, LyricLine } from '../types';

export const DEFAULT_CROP_LENGTH = 30;
export const CROP_LENGTH_PRESETS = [15, 30, 45, 60] as const;
const GLOBAL_CROP_STORAGE_KEY = 'lyric-studio-crop-length';

export const DEFAULT_BG_VIDEO_CROP: BgVideoCropConfig = {
  enabled: false,
  startTime: 0,
  endTime: 0,
  offsetX: 50,
  offsetY: 50,
  zoom: 1,
};

export function clampBgVideoCrop(
  crop: BgVideoCropConfig,
  videoDuration: number
): BgVideoCropConfig {
  const offsetX = Number.isFinite(crop.offsetX)
    ? Math.max(0, Math.min(100, Math.round(crop.offsetX)))
    : 50;
  const offsetY = Number.isFinite(crop.offsetY)
    ? Math.max(0, Math.min(100, Math.round(crop.offsetY)))
    : 50;
  const zoom = Number.isFinite(crop.zoom)
    ? Number(Math.max(1, Math.min(2.5, crop.zoom)).toFixed(2))
    : 1;

  if (!Number.isFinite(videoDuration) || videoDuration <= 0) {
    return {
      ...crop,
      startTime: 0,
      endTime: 0,
      offsetX,
      offsetY,
      zoom,
    };
  }

  const minSpan = Math.min(0.5, videoDuration);
  let startTime = Number.isFinite(crop.startTime) ? Math.max(0, crop.startTime) : 0;
  let endTime =
    Number.isFinite(crop.endTime) && crop.endTime > 0
      ? Math.min(videoDuration, crop.endTime)
      : videoDuration;

  startTime = Math.min(startTime, Math.max(0, videoDuration - minSpan));
  endTime = Math.max(startTime + minSpan, Math.min(videoDuration, endTime));

  return {
    ...crop,
    startTime: Number(startTime.toFixed(2)),
    endTime: Number(endTime.toFixed(2)),
    offsetX,
    offsetY,
    zoom,
  };
}

export function computeBgVideoPlaybackTime(
  audioTime: number,
  audioCropStart: number,
  bgCrop: BgVideoCropConfig,
  bgDuration: number
): number {
  const rel = Math.max(0, audioTime - audioCropStart);

  if (!bgCrop.enabled || bgCrop.endTime <= bgCrop.startTime) {
    if (!Number.isFinite(bgDuration) || bgDuration <= 0) return 0;
    return Number((rel % bgDuration).toFixed(3));
  }

  const span = Math.max(0.5, bgCrop.endTime - bgCrop.startTime);
  return Number((bgCrop.startTime + (rel % span)).toFixed(3));
}

export function clampClipLength(seconds: number): number {
  if (!Number.isFinite(seconds)) return DEFAULT_CROP_LENGTH;
  return Math.max(5, Math.min(300, Math.round(seconds)));
}

export function loadGlobalCropLength(): number {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return DEFAULT_CROP_LENGTH;
    }
    const raw = window.localStorage.getItem(GLOBAL_CROP_STORAGE_KEY);
    if (!raw) return DEFAULT_CROP_LENGTH;
    const parsed = Number.parseFloat(raw);
    return Number.isFinite(parsed) ? clampClipLength(parsed) : DEFAULT_CROP_LENGTH;
  } catch {
    return DEFAULT_CROP_LENGTH;
  }
}

export function saveGlobalCropLength(seconds: number): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return;
    window.localStorage.setItem(GLOBAL_CROP_STORAGE_KEY, String(clampClipLength(seconds)));
  } catch {
    // Ignore storage errors (e.g., private browsing or restricted contexts)
  }
}

export function clampCropConfig(crop: CropConfig, duration: number): CropConfig {
  const clipLength = clampClipLength(crop.clipLength);

  if (!Number.isFinite(duration) || duration <= 0) {
    return {
      ...crop,
      clipLength,
      startTime: 0,
      endTime: 0,
    };
  }

  const minSpan = Math.min(1, duration);
  let startTime = Number.isFinite(crop.startTime) ? Math.max(0, crop.startTime) : 0;
  let endTime = Number.isFinite(crop.endTime)
    ? Math.min(duration, crop.endTime)
    : Math.min(duration, startTime + clipLength);

  if (endTime <= startTime + minSpan * 0.5) {
    if (startTime + clipLength <= duration) {
      endTime = startTime + clipLength;
    } else if (duration > minSpan) {
      endTime = Math.min(duration, Math.max(startTime + minSpan, duration));
      if (endTime - startTime < minSpan) {
        startTime = Math.max(0, endTime - Math.min(clipLength, duration));
      }
    } else {
      startTime = 0;
      endTime = duration;
    }
  }

  startTime = Math.min(startTime, Math.max(0, duration - minSpan));
  endTime = Math.max(startTime + minSpan, Math.min(duration, endTime));

  return {
    ...crop,
    clipLength,
    startTime: Number(startTime.toFixed(2)),
    endTime: Number(endTime.toFixed(2)),
  };
}

export function applyGlobalCropLength(
  crop: CropConfig,
  newLength: number,
  duration: number
): CropConfig {
  const clipLength = clampClipLength(newLength);

  if (!Number.isFinite(duration) || duration <= 0) {
    return {
      ...crop,
      clipLength,
      startTime: 0,
      endTime: 0,
    };
  }

  const effectiveLen = Math.min(clipLength, duration);
  let startTime = Math.max(0, Math.min(crop.startTime, duration - effectiveLen));
  let endTime = Math.min(duration, startTime + effectiveLen);

  if (endTime - startTime < effectiveLen) {
    startTime = Math.max(0, endTime - effectiveLen);
  }

  return clampCropConfig(
    {
      ...crop,
      clipLength,
      startTime: Number(startTime.toFixed(2)),
      endTime: Number(endTime.toFixed(2)),
    },
    duration
  );
}

function normalizeLyricForChorus(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Non-AI heuristic that detects the strongest chorus / lyric-dense window of `clipLength` seconds.
 */
export function detectBestCropRange(
  lyrics: LyricLine[],
  duration: number,
  clipLength: number
): { startTime: number; endTime: number; reason: string } {
  const targetLen = clampClipLength(clipLength);

  if (!Number.isFinite(duration) || duration <= 0) {
    return {
      startTime: 0,
      endTime: 0,
      reason: 'Durasi audio belum tersedia',
    };
  }

  const effectiveLen = Math.min(targetLen, duration);

  if (duration <= effectiveLen + 0.5) {
    return {
      startTime: 0,
      endTime: Number(duration.toFixed(2)),
      reason: 'Durasi lagu lebih pendek dari panjang crop',
    };
  }

  if (lyrics.length === 0) {
    const startTime = Math.max(0, Math.min(duration - effectiveLen, duration * 0.3));
    return {
      startTime: Number(startTime.toFixed(2)),
      endTime: Number((startTime + effectiveLen).toFixed(2)),
      reason: 'Bagian tengah lagu dipilih otomatis',
    };
  }

  const freqMap = new Map<string, number>();
  for (const line of lyrics) {
    const key = normalizeLyricForChorus(line.text);
    if (key.length >= 4) {
      freqMap.set(key, (freqMap.get(key) ?? 0) + 1);
    }
  }

  let bestScore = -Infinity;
  let bestStart = 0;

  for (const anchor of lyrics) {
    const winStart = Math.max(0, Math.min(duration - effectiveLen, anchor.startTime - 0.3));
    const winEnd = winStart + effectiveLen;

    let lineCount = 0;
    let vocalCoverage = 0;
    let repeatBonus = 0;

    for (const line of lyrics) {
      const overlapStart = Math.max(winStart, line.startTime);
      const overlapEnd = Math.min(winEnd, line.endTime);
      if (overlapEnd > overlapStart) {
        lineCount += 1;
        vocalCoverage += overlapEnd - overlapStart;

        const freq = freqMap.get(normalizeLyricForChorus(line.text)) ?? 1;
        if (freq >= 2) {
          repeatBonus += (freq - 1) * 2.2;
        }
      }
    }

    const ratio = winStart / duration;
    const sweetSpotBonus = ratio >= 0.22 && ratio <= 0.68 ? 2.5 : 0;
    const score = lineCount * 1.4 + vocalCoverage * 0.45 + repeatBonus + sweetSpotBonus;

    if (score > bestScore) {
      bestScore = score;
      bestStart = winStart;
    }
  }

  const startTime = Number(bestStart.toFixed(2));
  const endTime = Number(Math.min(duration, startTime + effectiveLen).toFixed(2));

  return {
    startTime,
    endTime,
    reason: 'Bagian reff / lirik terpadat dipilih otomatis',
  };
}
