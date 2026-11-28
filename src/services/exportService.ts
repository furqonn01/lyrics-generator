import type { ExportProgress } from '../types';
import { createWorkerTicker } from '../utils/workerTimer';

interface AudioPipeline {
  audioCtx: AudioContext;
  sourceNode: MediaElementAudioSourceNode;
  destinationNode: MediaStreamAudioDestinationNode;
  monitorGainNode: GainNode;
}

interface CaptureVideoTrack extends MediaStreamTrack {
  requestFrame?: () => void;
}

// WeakMap prevents calling createMediaElementSource twice on the same <audio> element.
const audioPipelineCache = new WeakMap<HTMLAudioElement, AudioPipeline>();

function getOrCreateAudioPipeline(audioElement: HTMLAudioElement): AudioPipeline {
  const existing = audioPipelineCache.get(audioElement);
  if (existing) {
    return existing;
  }

  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const audioCtx = new AudioCtx();
  const sourceNode = audioCtx.createMediaElementSource(audioElement);
  const destinationNode = audioCtx.createMediaStreamDestination();
  const monitorGainNode = audioCtx.createGain();

  // Route audio directly to MediaRecorder destination and via GainNode to speakers
  sourceNode.connect(destinationNode);
  sourceNode.connect(monitorGainNode);
  monitorGainNode.connect(audioCtx.destination);

  const pipeline = { audioCtx, sourceNode, destinationNode, monitorGainNode };
  audioPipelineCache.set(audioElement, pipeline);
  return pipeline;
}

export function getSupportedMimeType(): {
  mimeType: string;
  extension: 'mp4' | 'webm';
} {
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: '', extension: 'webm' };
  }

  // Prefer High/Main Level 4.2 H.264 (supports up to 1080p60) or lightweight WebM H.264/VP8.
  // Never pick avc1.42E01E (Level 3.0) which caps at 720x480@30fps and stalls HD exports.
  const candidates: Array<{ mimeType: string; extension: 'mp4' | 'webm' }> = [
    { mimeType: 'video/mp4;codecs=avc1.64002A,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1.4D402A,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4;codecs=avc1,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/mp4', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=h264,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
  ];

  for (const candidate of candidates) {
    if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
      return candidate;
    }
  }

  return { mimeType: '', extension: 'webm' };
}

export function computeExportVideoBitrate(
  width: number,
  height: number,
  fps: number
): number {
  const pixels = Math.max(1, width * height);
  const areaRatio = pixels / (1280 * 720);
  const resScale = areaRatio <= 1 ? areaRatio : 1 + (areaRatio - 1) * (2 / 3.75);
  const fpsFactor = fps >= 50 ? 1.5 : fps >= 28 ? 1.0 : 0.85;
  const rawBitrate = Math.round(3_000_000 * resScale * fpsFactor);
  return Math.max(1_500_000, Math.min(8_000_000, rawBitrate));
}

function sanitizeFilename(name: string): string {
  const cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, '_')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || 'lyric-video';
}

export interface ExportVideoOptions {
  canvas: HTMLCanvasElement;
  audioElement: HTMLAudioElement;
  bgVideoElement?: HTMLVideoElement | null;
  onRenderFrame?: () => void;
  filename: string;
  fps?: number;
  startTime?: number;
  endTime?: number;
  onProgress: (progress: ExportProgress) => void;
  signal?: AbortSignal;
}

async function waitForVideoFrameReady(video: HTMLVideoElement | null | undefined) {
  if (!video || !video.src) return;
  if (!video.seeking && video.readyState >= 2) return;

  await new Promise<void>((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      video.removeEventListener('seeked', checkReady);
      video.removeEventListener('canplay', checkReady);
      window.clearTimeout(timer);
      resolve();
    };
    const checkReady = () => {
      if (!video.seeking && video.readyState >= 2) {
        finish();
      }
    };
    const timer = window.setTimeout(finish, 1200);
    video.addEventListener('seeked', checkReady);
    video.addEventListener('canplay', checkReady);
    checkReady();
  });
}

function waitAnimationFrames(count = 2): Promise<void> {
  return new Promise((resolve) => {
    let remaining = count;
    const step = () => {
      remaining -= 1;
      if (remaining <= 0) {
        resolve();
      } else {
        requestAnimationFrame(step);
      }
    };
    requestAnimationFrame(step);
  });
}

function createSafeMediaRecorder(
  stream: MediaStream,
  mimeType: string,
  videoBitsPerSecond: number
): MediaRecorder {
  const audioBitsPerSecond = 128_000;
  if (mimeType) {
    try {
      return new MediaRecorder(stream, {
        mimeType,
        videoBitsPerSecond,
        audioBitsPerSecond,
      });
    } catch {
      // Fall through to default mime options
    }
  }

  try {
    return new MediaRecorder(stream, {
      videoBitsPerSecond,
      audioBitsPerSecond,
    });
  } catch {
    return new MediaRecorder(stream);
  }
}

function triggerDownload(chunks: BlobPart[], mimeType: string, filename: string, extension: string) {
  const blobType = mimeType || 'video/webm';
  const outputBlob = new Blob(chunks, { type: blobType });
  if (outputBlob.size === 0) {
    return false;
  }

  const downloadUrl = URL.createObjectURL(outputBlob);
  const anchor = document.createElement('a');
  anchor.href = downloadUrl;
  anchor.download = `${sanitizeFilename(filename)}.${extension}`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);

  window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 5000);
  return true;
}

/**
 * Record the live HTML5 `<canvas>` + `<audio>` stream (full track or cropped range)
 * using a backpressure-safe Web Worker ticker + `requestFrame()` with stall & mid-stop recovery.
 */
export async function exportLyricVideo({
  canvas,
  audioElement,
  bgVideoElement,
  onRenderFrame,
  filename,
  fps = 30,
  startTime = 0,
  endTime,
  onProgress,
  signal,
}: ExportVideoOptions): Promise<void> {
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Browser ini tidak mendukung MediaRecorder API.');
  }

  if (typeof canvas.captureStream !== 'function') {
    throw new Error('Browser ini tidak mendukung canvas.captureStream untuk export video.');
  }

  const duration = audioElement.duration;
  if (!Number.isFinite(duration) || duration <= 0) {
    throw new Error('Durasi audio belum siap untuk diekspor.');
  }

  const targetFps = Math.max(15, Math.min(60, Math.round(fps)));
  const clipStart = Math.max(0, Math.min(duration - 0.1, startTime));
  const clipEnd =
    typeof endTime === 'number' && Number.isFinite(endTime) && endTime > clipStart
      ? Math.min(duration, endTime)
      : duration;
  const clipDuration = Math.max(0.1, clipEnd - clipStart);

  if (signal?.aborted) {
    throw new DOMException('Export dibatalkan.', 'AbortError');
  }

  onProgress({
    status: 'preparing',
    percent: 0,
    message: `Menyiapkan stream ${targetFps} fps...`,
  });

  // Preserve user's speaker volume via monitorGainNode while keeping <audio> unmuted for capture
  const prevMuted = audioElement.muted;
  const prevVolume = audioElement.volume;
  audioElement.muted = false;
  audioElement.volume = 1;

  // Acquire optional Screen Wake Lock to avoid mobile/desktop sleep during export
  let wakeLock: WakeLockSentinel | null = null;
  try {
    if ('wakeLock' in navigator && typeof navigator.wakeLock?.request === 'function') {
      wakeLock = await navigator.wakeLock.request('screen');
    }
  } catch {
    // Ignore wake lock errors if unsupported or denied
  }

  const { audioCtx, destinationNode, monitorGainNode } = getOrCreateAudioPipeline(audioElement);
  monitorGainNode.gain.value = prevMuted ? 0 : prevVolume;
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume();
  }

  let useManualFrames = Boolean(onRenderFrame);
  let videoStream = canvas.captureStream(useManualFrames ? 0 : targetFps);
  let videoTracks = videoStream.getVideoTracks() as CaptureVideoTrack[];
  let primaryVideoTrack = videoTracks[0];

  if (useManualFrames && typeof primaryVideoTrack?.requestFrame !== 'function') {
    videoTracks.forEach((t) => t.stop());
    useManualFrames = false;
    videoStream = canvas.captureStream(targetFps);
    videoTracks = videoStream.getVideoTracks() as CaptureVideoTrack[];
    primaryVideoTrack = videoTracks[0];
  }

  const combinedStream = new MediaStream([
    ...videoTracks,
    ...destinationNode.stream.getAudioTracks(),
  ]);

  const { mimeType, extension } = getSupportedMimeType();
  const videoBitsPerSecond = computeExportVideoBitrate(
    canvas.width || 720,
    canvas.height || 1280,
    targetFps
  );
  const recorder = createSafeMediaRecorder(combinedStream, mimeType, videoBitsPerSecond);
  const effectiveMime = recorder.mimeType || mimeType || 'video/webm';
  const effectiveExt: 'mp4' | 'webm' = effectiveMime.includes('mp4') ? 'mp4' : extension;
  const chunks: BlobPart[] = [];

  recorder.ondataavailable = (event) => {
    if (event.data && event.data.size > 0) {
      chunks.push(event.data);
    }
  };

  // Seek audio cleanly to clipStart
  audioElement.pause();
  if (Math.abs(audioElement.currentTime - clipStart) > 0.05) {
    await new Promise<void>((resolve) => {
      const onSeeked = () => resolve();
      audioElement.addEventListener('seeked', onSeeked, { once: true });
      audioElement.currentTime = clipStart;
      window.setTimeout(resolve, 600);
    });
  } else {
    audioElement.currentTime = clipStart;
  }

  // Wait for background <video> seek & paint the first canvas frame before recording starts
  await waitForVideoFrameReady(bgVideoElement);
  if (onRenderFrame) {
    onRenderFrame();
    if (useManualFrames) {
      primaryVideoTrack?.requestFrame?.();
    }
  } else {
    await waitAnimationFrames(2);
  }

  return new Promise<void>((resolve, reject) => {
    let stopWorkerTicker: (() => void) | null = null;
    let finalizeTimer: number | null = null;
    let settled = false;
    let stopping = false;
    let pauseRetries = 0;
    let lastAudioTime = audioElement.currentTime;
    let lastAdvanceMs = performance.now();
    let lastRecoveryMs = 0;
    let lastReportedPercent = -1;
    let lastProgressEmitMs = 0;

    const cleanup = () => {
      if (stopWorkerTicker) {
        stopWorkerTicker();
        stopWorkerTicker = null;
      }
      if (finalizeTimer !== null) {
        window.clearTimeout(finalizeTimer);
        finalizeTimer = null;
      }
      audioElement.removeEventListener('ended', handleEnded);
      audioElement.removeEventListener('timeupdate', handleTimeUpdate);
      audioElement.removeEventListener('pause', handleUnexpectedPause);
      signal?.removeEventListener('abort', handleAbort);
      videoTracks.forEach((track) => track.stop());
      monitorGainNode.gain.value = 1;
      audioElement.muted = prevMuted;
      audioElement.volume = prevVolume;
      if (wakeLock) {
        void wakeLock.release().catch(() => {});
        wakeLock = null;
      }
    };

    const failExport = (message: string) => {
      if (settled) return;
      settled = true;
      stopping = true;
      audioElement.pause();
      bgVideoElement?.pause();
      recorder.onstop = null;
      recorder.onerror = null;
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // Ignore stop errors during failure cleanup
        }
      }
      cleanup();
      onProgress({ status: 'error', percent: 0, message });
      reject(new Error(message));
    };

    const finalizeAndSave = () => {
      if (settled) return;
      settled = true;
      cleanup();

      const ok = triggerDownload(chunks, effectiveMime, filename, effectiveExt);
      if (!ok) {
        const msg = 'Hasil rekaman kosong. Coba ganti resolusi ke 720p atau FPS 30.';
        onProgress({ status: 'error', percent: 0, message: msg });
        reject(new Error(msg));
        return;
      }

      onProgress({
        status: 'done',
        percent: 100,
        message: `Video ${targetFps} fps siap! (${effectiveExt.toUpperCase()})`,
      });
      resolve();
    };

    const handleEnded = () => {
      if (settled || stopping) return;
      stopping = true;

      // Stop ticker first so no more frames fire while finalizing
      if (stopWorkerTicker) {
        stopWorkerTicker();
        stopWorkerTicker = null;
      }

      if (onRenderFrame) {
        onRenderFrame();
        if (useManualFrames) {
          primaryVideoTrack?.requestFrame?.();
        }
      }

      audioElement.pause();
      bgVideoElement?.pause();
      onProgress({
        status: 'finalizing',
        percent: 99,
        message: 'Menyelesaikan file video...',
      });

      finalizeTimer = window.setTimeout(() => {
        if (settled) return;
        if (chunks.length > 0) {
          finalizeAndSave();
        } else {
          failExport(
            'Gagal menyelesaikan file video (timeout). Coba turunkan resolusi ke 720p atau FPS 30.'
          );
        }
      }, 8000);

      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          if (chunks.length > 0) {
            finalizeAndSave();
          } else {
            failExport('Gagal menghentikan perekam video.');
          }
        }
      } else {
        finalizeAndSave();
      }
    };

    const checkEndCondition = () => {
      if (settled || stopping) return true;
      if (audioElement.ended || audioElement.currentTime >= clipEnd - 0.04) {
        handleEnded();
        return true;
      }
      return false;
    };

    const handleTimeUpdate = () => {
      if (checkEndCondition()) return;
      if (Math.abs(audioElement.currentTime - lastAudioTime) > 0.01) {
        lastAudioTime = audioElement.currentTime;
        lastAdvanceMs = performance.now();
      }
    };

    const handleUnexpectedPause = () => {
      if (settled || stopping) return;
      if (checkEndCondition()) return;

      if (pauseRetries < 3) {
        pauseRetries += 1;
        if (audioCtx.state === 'suspended') {
          void audioCtx.resume().catch(() => {});
        }
        audioElement.play().catch(() => {
          failExport(
            'Playback audio terjeda di tengah proses export. Coba turunkan FPS (30/24 fps) atau pilih 720p.'
          );
        });
      } else {
        failExport(
          'Playback audio berulang kali terhenti saat export. Coba pilih resolusi 720p atau FPS 30.'
        );
      }
    };

    const handleRenderTick = () => {
      if (settled || stopping) return;

      if (onRenderFrame) {
        onRenderFrame();
        if (useManualFrames) {
          primaryVideoTrack?.requestFrame?.();
        }
      }

      if (checkEndCondition()) return;

      const now = performance.now();
      if (Math.abs(audioElement.currentTime - lastAudioTime) > 0.01) {
        lastAudioTime = audioElement.currentTime;
        lastAdvanceMs = now;
      } else {
        const stalledMs = now - lastAdvanceMs;
        if (stalledMs > 10_000) {
          failExport(
            'Playback audio terhenti di tengah proses export. Coba turunkan FPS (30/24 fps) atau pilih resolusi 720p.'
          );
          return;
        }
        if (stalledMs > 3000 && now - lastRecoveryMs > 2500) {
          lastRecoveryMs = now;
          if (audioCtx.state === 'suspended') {
            void audioCtx.resume().catch(() => {});
          }
          if (audioElement.paused && !audioElement.ended) {
            void audioElement.play().catch(() => {});
          }
        }
      }

      const elapsed = Math.max(0, audioElement.currentTime - clipStart);
      const pct = Math.min(99, Math.max(0, Math.round((elapsed / clipDuration) * 100)));
      if (
        pct !== lastReportedPercent &&
        (now - lastProgressEmitMs >= 200 || pct === 0 || pct === 99)
      ) {
        lastReportedPercent = pct;
        lastProgressEmitMs = now;
        onProgress({
          status: 'recording',
          percent: pct,
          message: `Merekam ${targetFps} fps... ${pct}%`,
        });
      }
    };

    const handleAbort = () => {
      if (settled) return;
      settled = true;
      stopping = true;
      audioElement.pause();
      bgVideoElement?.pause();
      audioElement.currentTime = clipStart;
      recorder.onstop = null;
      recorder.onerror = null;
      if (recorder.state !== 'inactive') {
        try {
          recorder.stop();
        } catch {
          // Ignore stop errors on abort
        }
      }
      cleanup();
      onProgress({
        status: 'idle',
        percent: 0,
        message: '',
      });
      reject(new DOMException('Export dibatalkan oleh pengguna.', 'AbortError'));
    };

    recorder.onerror = () => {
      failExport(
        'Terjadi kesalahan encoder saat merekam video. Coba pilih resolusi 720p atau turunkan FPS.'
      );
    };

    recorder.onstop = () => {
      if (settled) return;

      const atClipEnd =
        stopping || audioElement.ended || audioElement.currentTime >= clipEnd - 0.35;

      if (!atClipEnd) {
        const elapsed = Math.max(0, audioElement.currentTime - clipStart);
        const pct = Math.min(99, Math.max(0, Math.round((elapsed / clipDuration) * 100)));
        failExport(
          `Rekaman berhenti di tengah jalan (${pct}%). Coba pilih resolusi 720p atau FPS lebih rendah (30/24 fps).`
        );
        return;
      }

      finalizeAndSave();
    };

    signal?.addEventListener('abort', handleAbort, { once: true });
    audioElement.addEventListener('ended', handleEnded, { once: true });
    audioElement.addEventListener('timeupdate', handleTimeUpdate);
    audioElement.addEventListener('pause', handleUnexpectedPause);

    stopWorkerTicker = createWorkerTicker(targetFps, handleRenderTick);

    onProgress({
      status: 'recording',
      percent: 0,
      message: `Merekam ${targetFps} fps... 0%`,
    });

    recorder.start(1000);
    audioElement.play().catch((playErr) => {
      const message =
        playErr instanceof Error
          ? `Gagal memutar audio untuk export: ${playErr.message}`
          : 'Gagal memutar audio untuk export.';
      failExport(message);
    });
  });
}
