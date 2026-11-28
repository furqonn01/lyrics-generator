import type { ExportProgress } from '../types';
import { createWorkerTicker } from '../utils/workerTimer';

interface AudioPipeline {
  audioCtx: AudioContext;
  sourceNode: MediaElementAudioSourceNode;
  destinationNode: MediaStreamAudioDestinationNode;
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

  // Route audio both to speakers (so user still hears it) and to MediaRecorder destination.
  sourceNode.connect(audioCtx.destination);
  sourceNode.connect(destinationNode);

  const pipeline = { audioCtx, sourceNode, destinationNode };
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

  const candidates: Array<{ mimeType: string; extension: 'mp4' | 'webm' }> = [
    { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', extension: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9,opus', extension: 'webm' },
    { mimeType: 'video/webm;codecs=vp8,opus', extension: 'webm' },
    { mimeType: 'video/webm', extension: 'webm' },
  ];

  for (const candidate of candidates) {
    if (MediaRecorder.isTypeSupported(candidate.mimeType)) {
      return candidate;
    }
  }

  return { mimeType: '', extension: 'webm' };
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

/**
 * Record the live HTML5 `<canvas>` + `<audio>` stream (full track or cropped range)
 * using a Web Worker ticker + `requestFrame()` so recording continues smoothly in background tabs.
 */
export async function exportLyricVideo({
  canvas,
  audioElement,
  bgVideoElement,
  onRenderFrame,
  filename,
  fps = 60,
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
  const isCropped = clipStart > 0.05 || clipEnd < duration - 0.1;

  if (signal?.aborted) {
    throw new DOMException('Export dibatalkan.', 'AbortError');
  }

  onProgress({
    status: 'preparing',
    percent: 0,
    message: `Menyiapkan stream ${targetFps} fps...`,
  });

  // Ensure audio isn't muted during MediaElementAudioSourceNode capture
  const prevMuted = audioElement.muted;
  const prevVolume = audioElement.volume;
  audioElement.muted = false;
  if (audioElement.volume <= 0.01) {
    audioElement.volume = 1;
  }

  // Acquire optional Screen Wake Lock to avoid mobile sleep during export
  let wakeLock: WakeLockSentinel | null = null;
  try {
    if ('wakeLock' in navigator && typeof navigator.wakeLock?.request === 'function') {
      wakeLock = await navigator.wakeLock.request('screen');
    }
  } catch {
    // Ignore wake lock errors if unsupported or denied
  }

  const { audioCtx, destinationNode } = getOrCreateAudioPipeline(audioElement);
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume();
  }

  // Pass 0 when onRenderFrame is provided so we explicitly push frames via requestFrame()
  // from our Web Worker ticker (prevents background tab rAF throttling), or targetFps otherwise.
  const videoStream = canvas.captureStream(onRenderFrame ? 0 : targetFps);
  const videoTracks = videoStream.getVideoTracks() as CaptureVideoTrack[];
  const primaryVideoTrack = videoTracks[0];

  const combinedStream = new MediaStream([
    ...videoTracks,
    ...destinationNode.stream.getAudioTracks(),
  ]);

  const { mimeType, extension } = getSupportedMimeType();
  const recorderOptions: MediaRecorderOptions = {
    videoBitsPerSecond: targetFps >= 50 ? 10_000_000 : 6_000_000,
    audioBitsPerSecond: 192_000,
  };
  if (mimeType) {
    recorderOptions.mimeType = mimeType;
  }

  const recorder = new MediaRecorder(combinedStream, recorderOptions);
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
      window.setTimeout(resolve, 500);
    });
  } else {
    audioElement.currentTime = clipStart;
  }

  // Wait for background <video> seek & paint the first canvas frame before recording starts
  await waitForVideoFrameReady(bgVideoElement);
  if (onRenderFrame) {
    onRenderFrame();
    primaryVideoTrack?.requestFrame?.();
  } else {
    await waitAnimationFrames(2);
  }

  return new Promise<void>((resolve, reject) => {
    let stopWorkerTicker: (() => void) | null = null;
    let settled = false;
    let stopping = false;

    const cleanup = () => {
      if (stopWorkerTicker) {
        stopWorkerTicker();
        stopWorkerTicker = null;
      }
      audioElement.removeEventListener('ended', handleEnded);
      audioElement.removeEventListener('timeupdate', handleTick);
      signal?.removeEventListener('abort', handleAbort);
      videoTracks.forEach((track) => track.stop());
      audioElement.muted = prevMuted;
      audioElement.volume = prevVolume;
      if (wakeLock) {
        void wakeLock.release().catch(() => {});
        wakeLock = null;
      }
    };

    const handleEnded = () => {
      if (settled || stopping) return;
      stopping = true;
      audioElement.pause();
      bgVideoElement?.pause();
      onProgress({
        status: 'finalizing',
        percent: 99,
        message: 'Menyelesaikan file video...',
      });
      if (recorder.state === 'recording') {
        try {
          recorder.requestData();
        } catch {
          // Ignore if requestData is unsupported in current state
        }
        recorder.stop();
      } else if (recorder.state !== 'inactive') {
        recorder.stop();
      }
    };

    const handleTick = () => {
      if (settled || stopping) return;
      if (onRenderFrame) {
        onRenderFrame();
        primaryVideoTrack?.requestFrame?.();
      }

      const elapsed = Math.max(0, audioElement.currentTime - clipStart);
      const pct = Math.min(99, Math.max(0, Math.round((elapsed / clipDuration) * 100)));
      onProgress({
        status: 'recording',
        percent: pct,
        message: `Merekam ${targetFps} fps... ${pct}%`,
      });

      if (isCropped && audioElement.currentTime >= clipEnd - 0.03) {
        handleEnded();
      }
    };

    const handleAbort = () => {
      if (settled) return;
      settled = true;
      audioElement.pause();
      bgVideoElement?.pause();
      audioElement.currentTime = clipStart;
      recorder.onstop = null;
      if (recorder.state !== 'inactive') {
        recorder.stop();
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
      if (settled) return;
      settled = true;
      audioElement.pause();
      bgVideoElement?.pause();
      cleanup();
      const err = new Error('Terjadi kesalahan saat merekam video.');
      onProgress({
        status: 'error',
        percent: 0,
        message: err.message,
      });
      reject(err);
    };

    recorder.onstop = () => {
      if (settled) return;
      settled = true;
      cleanup();

      const blobType = mimeType || 'video/webm';
      const outputBlob = new Blob(chunks, { type: blobType });
      const downloadUrl = URL.createObjectURL(outputBlob);

      const anchor = document.createElement('a');
      anchor.href = downloadUrl;
      anchor.download = `${sanitizeFilename(filename)}.${extension}`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);

      window.setTimeout(() => URL.revokeObjectURL(downloadUrl), 5000);

      onProgress({
        status: 'done',
        percent: 100,
        message: `Video ${targetFps} fps siap! (${extension.toUpperCase()})`,
      });
      resolve();
    };

    signal?.addEventListener('abort', handleAbort, { once: true });
    audioElement.addEventListener('ended', handleEnded, { once: true });
    audioElement.addEventListener('timeupdate', handleTick);

    stopWorkerTicker = createWorkerTicker(targetFps, handleTick);

    onProgress({
      status: 'recording',
      percent: 0,
      message: `Merekam ${targetFps} fps... 0%`,
    });

    recorder.start(250);
    audioElement.play().catch((playErr) => {
      if (settled) return;
      settled = true;
      if (recorder.state !== 'inactive') {
        recorder.stop();
      }
      cleanup();
      const message =
        playErr instanceof Error
          ? `Gagal memutar audio untuk export: ${playErr.message}`
          : 'Gagal memutar audio untuk export.';
      onProgress({ status: 'error', percent: 0, message });
      reject(new Error(message));
    });
  });
}
