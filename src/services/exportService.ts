import type { ExportProgress } from '../types';

interface AudioPipeline {
  audioCtx: AudioContext;
  sourceNode: MediaElementAudioSourceNode;
  destinationNode: MediaStreamAudioDestinationNode;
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
 * into a downloadable video file.
 */
export async function exportLyricVideo({
  canvas,
  audioElement,
  bgVideoElement,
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
    message: 'Menyiapkan stream audio & kanvas...',
  });

  // Ensure audio isn't muted during MediaElementAudioSourceNode capture
  const prevMuted = audioElement.muted;
  const prevVolume = audioElement.volume;
  audioElement.muted = false;
  if (audioElement.volume <= 0.01) {
    audioElement.volume = 1;
  }

  const { audioCtx, destinationNode } = getOrCreateAudioPipeline(audioElement);
  if (audioCtx.state === 'suspended') {
    await audioCtx.resume();
  }

  const videoStream = canvas.captureStream(fps);
  const combinedStream = new MediaStream([
    ...videoStream.getVideoTracks(),
    ...destinationNode.stream.getAudioTracks(),
  ]);

  const { mimeType, extension } = getSupportedMimeType();
  const recorderOptions: MediaRecorderOptions = {
    videoBitsPerSecond: 6_000_000,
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

  // Wait for any background <video> seek & paint the first canvas frame before recording starts
  await waitForVideoFrameReady(bgVideoElement);
  await waitAnimationFrames(2);

  return new Promise<void>((resolve, reject) => {
    let progressTimer: number | null = null;
    let settled = false;
    let stopping = false;

    const cleanup = () => {
      if (progressTimer !== null) {
        window.clearInterval(progressTimer);
        progressTimer = null;
      }
      audioElement.removeEventListener('ended', handleEnded);
      audioElement.removeEventListener('timeupdate', handleTick);
      signal?.removeEventListener('abort', handleAbort);
      videoStream.getTracks().forEach((track) => track.stop());
      audioElement.muted = prevMuted;
      audioElement.volume = prevVolume;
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
      const elapsed = Math.max(0, audioElement.currentTime - clipStart);
      const pct = Math.min(99, Math.max(0, Math.round((elapsed / clipDuration) * 100)));
      onProgress({
        status: 'recording',
        percent: pct,
        message: `Merekam video... ${pct}%`,
      });

      if (isCropped && audioElement.currentTime >= clipEnd - 0.03) {
        handleEnded();
      }
    };

    const handleAbort = () => {
      if (settled) return;
      settled = true;
      audioElement.pause();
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
        message: `Video siap! (${extension.toUpperCase()})`,
      });
      resolve();
    };

    signal?.addEventListener('abort', handleAbort, { once: true });
    audioElement.addEventListener('ended', handleEnded, { once: true });
    audioElement.addEventListener('timeupdate', handleTick);
    progressTimer = window.setInterval(handleTick, 50);

    onProgress({
      status: 'recording',
      percent: 0,
      message: 'Merekam video... 0%',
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
