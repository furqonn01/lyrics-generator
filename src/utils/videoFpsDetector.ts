import type { ExportFpsOption, ExportResolutionOption, VideoStyleConfig } from '../types';

export const DEFAULT_EXPORT_FPS = 30;
export const EXPORT_FPS_OPTIONS: ExportFpsOption[] = ['auto', 24, 30, 60];
export const EXPORT_RESOLUTION_OPTIONS: ExportResolutionOption[] = ['720p', '1080p'];

export interface CanvasResolutionInfo {
  logicalWidth: number;
  logicalHeight: number;
  physicalWidth: number;
  physicalHeight: number;
  scale: number;
}

export function getCanvasResolution(
  aspectRatio: VideoStyleConfig['aspectRatio'],
  resolution: ExportResolutionOption = '720p'
): CanvasResolutionInfo {
  const isPortrait = aspectRatio === '9:16';
  const logicalWidth = isPortrait ? 1080 : 1920;
  const logicalHeight = isPortrait ? 1920 : 1080;

  if (resolution === '1080p') {
    return {
      logicalWidth,
      logicalHeight,
      physicalWidth: logicalWidth,
      physicalHeight: logicalHeight,
      scale: 1,
    };
  }

  const physicalWidth = isPortrait ? 720 : 1280;
  const physicalHeight = isPortrait ? 1280 : 720;
  return {
    logicalWidth,
    logicalHeight,
    physicalWidth,
    physicalHeight,
    scale: physicalWidth / logicalWidth,
  };
}

export interface ResolvedFpsInfo {
  fps: number;
  source: 'manual' | 'bg-video' | 'default';
}

export function snapToStandardFps(rawFps: number): number {
  if (!Number.isFinite(rawFps) || rawFps <= 0) return DEFAULT_EXPORT_FPS;
  if (rawFps >= 22.5 && rawFps < 24.5) return 24;
  if (rawFps >= 24.5 && rawFps < 26.5) return 25;
  if (rawFps >= 28 && rawFps < 32) return 30;
  if (rawFps >= 47 && rawFps < 53) return 50;
  if (rawFps >= 55 && rawFps <= 66) return 60;
  return Math.max(15, Math.min(60, Math.round(rawFps)));
}

export function resolveExportFps(
  option: ExportFpsOption,
  backgroundType: VideoStyleConfig['backgroundType'],
  detectedBgVideoFps: number | null
): ResolvedFpsInfo {
  if (option !== 'auto') {
    return { fps: option, source: 'manual' };
  }

  if (
    backgroundType === 'custom-video' &&
    typeof detectedBgVideoFps === 'number' &&
    Number.isFinite(detectedBgVideoFps) &&
    detectedBgVideoFps > 0
  ) {
    return { fps: detectedBgVideoFps, source: 'bg-video' };
  }

  return { fps: DEFAULT_EXPORT_FPS, source: 'default' };
}

/**
 * Sample frame timestamps via `requestVideoFrameCallback` on an offscreen `<video>`
 * to estimate a custom background video's native FPS. Returns `null` if unavailable.
 */
export function detectVideoFps(videoUrl: string): Promise<number | null> {
  if (typeof document === 'undefined' || !videoUrl) {
    return Promise.resolve(null);
  }

  const video = document.createElement('video');
  if (typeof video.requestVideoFrameCallback !== 'function') {
    return Promise.resolve(null);
  }

  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';
  if (!videoUrl.startsWith('blob:') && !videoUrl.startsWith('data:')) {
    video.crossOrigin = 'anonymous';
  }

  return new Promise<number | null>((resolve) => {
    let settled = false;
    let rvfcHandle: number | null = null;
    let lastMediaTime: number | null = null;
    const deltas: number[] = [];

    const cleanup = () => {
      window.clearTimeout(timer);
      if (rvfcHandle !== null && typeof video.cancelVideoFrameCallback === 'function') {
        try {
          video.cancelVideoFrameCallback(rvfcHandle);
        } catch {
          // Ignore cleanup errors
        }
      }
      video.pause();
      video.removeAttribute('src');
      video.load();
    };

    const finish = (fps: number | null) => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(fps);
    };

    const timer = window.setTimeout(() => {
      if (deltas.length >= 3) {
        const sorted = [...deltas].sort((a, b) => a - b);
        const median = sorted[Math.floor(sorted.length / 2)];
        finish(snapToStandardFps(1 / median));
      } else {
        finish(null);
      }
    }, 1400);

    const onFrame = (_now: number, metadata: VideoFrameCallbackMetadata) => {
      if (settled) return;
      if (lastMediaTime !== null) {
        const dt = metadata.mediaTime - lastMediaTime;
        if (dt > 0.005 && dt < 0.25) {
          deltas.push(dt);
        }
      }
      lastMediaTime = metadata.mediaTime;

      if (deltas.length >= 10) {
        const sorted = [...deltas].sort((a, b) => a - b);
        const median = sorted[Math.floor(sorted.length / 2)];
        finish(snapToStandardFps(1 / median));
        return;
      }

      rvfcHandle = video.requestVideoFrameCallback(onFrame);
    };

    video.addEventListener(
      'error',
      () => finish(null),
      { once: true }
    );

    video.addEventListener(
      'loadeddata',
      () => {
        if (settled) return;
        rvfcHandle = video.requestVideoFrameCallback(onFrame);
        video.play().catch(() => finish(null));
      },
      { once: true }
    );

    video.src = videoUrl;
  });
}
