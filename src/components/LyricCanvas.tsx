import { useCallback, useEffect, useRef, type RefObject } from 'react';
import type {
  BgVideoCropConfig,
  CropConfig,
  LyricLine,
  TrackMetadata,
  VideoStyleConfig,
} from '../types';
import {
  createCanvasRenderCache,
  drawCoverVideo,
  renderTemplateFrame,
  type CanvasRenderCache,
} from '../utils/canvasRenderers';
import { computeBgVideoPlaybackTime } from '../utils/cropHelper';
import { getTemplatePreset } from '../utils/templates';
import { getCanvasResolution } from '../utils/videoFpsDetector';

interface LyricCanvasProps {
  audioRef: RefObject<HTMLAudioElement | null>;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  bgVideoRef?: RefObject<HTMLVideoElement | null>;
  renderFrameRef?: RefObject<(() => void) | null>;
  lyrics: LyricLine[];
  track: TrackMetadata;
  styleConfig: VideoStyleConfig;
  cropConfig: CropConfig;
  bgVideoCrop: BgVideoCropConfig;
  resolvedFps: number;
  isExporting: boolean;
  onTogglePlay?: () => void;
  onBgVideoDurationChange?: (duration: number) => void;
}

function loadSafeImage(
  url: string | null,
  onReady: (img: HTMLImageElement | null) => void,
  keepPreviousWhileLoading = false
): () => void {
  if (!url) {
    onReady(null);
    return () => {};
  }

  let cancelled = false;
  const img = new Image();

  // Set crossOrigin before src for remote URLs to avoid Tainted Canvas on captureStream()
  if (!url.startsWith('blob:') && !url.startsWith('data:')) {
    img.crossOrigin = 'anonymous';
  }

  img.onload = () => {
    if (!cancelled) {
      onReady(img);
    }
  };

  img.onerror = () => {
    if (!cancelled && !keepPreviousWhileLoading) {
      onReady(null);
    }
  };

  img.src = url;

  return () => {
    cancelled = true;
  };
}

export function LyricCanvas({
  audioRef,
  canvasRef,
  bgVideoRef: externalBgVideoRef,
  renderFrameRef,
  lyrics,
  track,
  styleConfig,
  cropConfig,
  bgVideoCrop,
  resolvedFps,
  isExporting,
  onTogglePlay,
  onBgVideoDurationChange,
}: LyricCanvasProps) {
  const coverImgRef = useRef<HTMLImageElement | null>(null);
  const customBgImgRef = useRef<HTMLImageElement | null>(null);
  const internalBgVideoRef = useRef<HTMLVideoElement | null>(null);
  const bgVideoRef = externalBgVideoRef ?? internalBgVideoRef;

  const bgVideoCacheCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const hasCachedBgVideoFrameRef = useRef(false);
  const renderCacheRef = useRef<CanvasRenderCache | null>(null);
  const ctxRef = useRef<CanvasRenderingContext2D | null>(null);

  const isPortrait = styleConfig.aspectRatio === '9:16';
  const resolution = getCanvasResolution(
    styleConfig.aspectRatio,
    styleConfig.exportResolution
  );
  const activePreset = getTemplatePreset(styleConfig.template);

  const latestPropsRef = useRef({
    lyrics,
    track,
    styleConfig,
    cropConfig,
    bgVideoCrop,
    resolution,
  });
  latestPropsRef.current = {
    lyrics,
    track,
    styleConfig,
    cropConfig,
    bgVideoCrop,
    resolution,
  };

  useEffect(() => {
    return loadSafeImage(track.coverUrl, (img) => {
      coverImgRef.current = img;
    });
  }, [track.coverUrl]);

  useEffect(() => {
    return loadSafeImage(
      styleConfig.customBgUrl,
      (img) => {
        customBgImgRef.current = img;
      },
      true
    );
  }, [styleConfig.customBgUrl]);

  // Reset cached video frame only when the video source itself changes or is cleared
  useEffect(() => {
    hasCachedBgVideoFrameRef.current = false;
  }, [styleConfig.customBgVideoUrl]);

  // Synchronize optional background <video> playback & seek position with <audio>
  useEffect(() => {
    const audio = audioRef.current;
    const video = bgVideoRef.current;
    if (!audio || !video || !styleConfig.customBgVideoUrl) return;

    const syncVideoTime = () => {
      const { cropConfig: crop, bgVideoCrop: bgCrop } = latestPropsRef.current;
      const target = computeBgVideoPlaybackTime(
        audio.currentTime,
        crop.enabled ? crop.startTime : 0,
        bgCrop,
        video.duration
      );
      if (
        Number.isFinite(target) &&
        video.readyState >= 1 &&
        Math.abs(video.currentTime - target) > 0.12
      ) {
        video.currentTime = target;
      }
    };

    const handlePlay = () => {
      syncVideoTime();
      void video.play().catch(() => {});
    };

    const handlePause = () => {
      video.pause();
    };

    const handleSeeked = () => {
      syncVideoTime();
    };

    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('ended', handlePause);
    audio.addEventListener('seeked', handleSeeked);

    if (!audio.paused) {
      handlePlay();
    }

    return () => {
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('ended', handlePause);
      audio.removeEventListener('seeked', handleSeeked);
      video.pause();
    };
  }, [audioRef, bgVideoRef, styleConfig.customBgVideoUrl]);

  // Live preview when dragging Background Video trim sliders while audio is paused
  useEffect(() => {
    const video = bgVideoRef.current;
    const audio = audioRef.current;
    if (!video || !styleConfig.customBgVideoUrl || video.readyState < 1) return;
    if (audio && !audio.paused) return;

    if (bgVideoCrop.enabled && bgVideoCrop.endTime > bgVideoCrop.startTime) {
      if (
        video.currentTime < bgVideoCrop.startTime ||
        video.currentTime > bgVideoCrop.endTime
      ) {
        video.currentTime = Math.max(0.001, bgVideoCrop.startTime);
      }
    }
  }, [
    audioRef,
    bgVideoRef,
    styleConfig.customBgVideoUrl,
    bgVideoCrop.enabled,
    bgVideoCrop.startTime,
    bgVideoCrop.endTime,
  ]);

  // Resize canvas only when NOT exporting to avoid resetting captureStream() mid-recording
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || isExporting) return;
    if (
      canvas.width !== resolution.physicalWidth ||
      canvas.height !== resolution.physicalHeight
    ) {
      canvas.width = resolution.physicalWidth;
      canvas.height = resolution.physicalHeight;
      ctxRef.current = null;
    }
  }, [canvasRef, resolution.physicalWidth, resolution.physicalHeight, isExporting]);

  const drawFrame = useCallback(() => {
    if (!bgVideoCacheCanvasRef.current && typeof document !== 'undefined') {
      bgVideoCacheCanvasRef.current = document.createElement('canvas');
    }
    if (!renderCacheRef.current) {
      renderCacheRef.current = createCanvasRenderCache();
    }

    const canvas = canvasRef.current;
    const audio = audioRef.current;
    const bgVideo = bgVideoRef.current;
    const {
      lyrics: currentLyrics,
      track: currentTrack,
      styleConfig: cfg,
      cropConfig: crop,
      bgVideoCrop: bgCrop,
      resolution: res,
    } = latestPropsRef.current;

    let captureBgSnapshot = !hasCachedBgVideoFrameRef.current;

    if (bgVideo && cfg.backgroundType === 'custom-video') {
      // Keep background video playing whenever audio is playing
      if (
        audio &&
        !audio.paused &&
        bgVideo.paused &&
        bgVideo.readyState >= 2 &&
        !bgVideo.seeking
      ) {
        void bgVideo.play().catch(() => {});
      }

      // Frame-accurate looping within trimmed or full background video range
      if (!bgVideo.paused && !bgVideo.seeking) {
        let nextSeekTarget: number | null = null;
        if (bgCrop.enabled && bgCrop.endTime > bgCrop.startTime) {
          if (
            bgVideo.currentTime >= bgCrop.endTime - 0.04 ||
            bgVideo.currentTime < bgCrop.startTime - 0.05
          ) {
            nextSeekTarget = bgCrop.startTime;
          }
        } else if (
          Number.isFinite(bgVideo.duration) &&
          bgVideo.duration > 0.25 &&
          bgVideo.currentTime >= bgVideo.duration - 0.06
        ) {
          nextSeekTarget = 0.001;
        }

        if (nextSeekTarget !== null) {
          // Snapshot current decoded frame immediately before seeking so looping never flashes
          const cacheCanvas = bgVideoCacheCanvasRef.current;
          if (cacheCanvas && bgVideo.readyState >= 2 && bgVideo.videoWidth > 0) {
            const pw = Math.max(1, Math.round(res.logicalWidth * res.scale));
            const ph = Math.max(1, Math.round(res.logicalHeight * res.scale));
            if (cacheCanvas.width !== pw || cacheCanvas.height !== ph) {
              cacheCanvas.width = pw;
              cacheCanvas.height = ph;
            }
            const cacheCtx = cacheCanvas.getContext('2d');
            if (cacheCtx) {
              cacheCtx.setTransform(res.scale, 0, 0, res.scale, 0, 0);
              cacheCtx.clearRect(0, 0, res.logicalWidth, res.logicalHeight);
              drawCoverVideo(
                cacheCtx,
                bgVideo,
                0,
                0,
                res.logicalWidth,
                res.logicalHeight,
                bgCrop
              );
              hasCachedBgVideoFrameRef.current = true;
              captureBgSnapshot = false;
            }
          }
          bgVideo.currentTime = nextSeekTarget;
        }
      }
    }

    if (canvas) {
      if (!ctxRef.current || ctxRef.current.canvas !== canvas) {
        ctxRef.current = canvas.getContext('2d', { alpha: false });
      }
      const ctx = ctxRef.current;
      if (ctx) {
        ctx.setTransform(res.scale, 0, 0, res.scale, 0, 0);
        renderTemplateFrame({
          ctx,
          width: res.logicalWidth,
          height: res.logicalHeight,
          currentTime: audio?.currentTime ?? 0,
          lyrics: currentLyrics,
          track: currentTrack,
          styleConfig: cfg,
          coverImg: coverImgRef.current,
          customBgImg: customBgImgRef.current,
          bgVideo,
          bgVideoCrop: bgCrop,
          bgVideoCacheCanvas: bgVideoCacheCanvasRef.current,
          hasCachedBgVideoFrame: hasCachedBgVideoFrameRef.current,
          onBgVideoFrameDrawn: () => {
            hasCachedBgVideoFrameRef.current = true;
          },
          captureBgVideoSnapshot: captureBgSnapshot,
          renderScale: res.scale,
          renderCache: renderCacheRef.current,
          cropRange: crop.enabled
            ? { startTime: crop.startTime, endTime: crop.endTime }
            : null,
        });
      }
    }
  }, [audioRef, bgVideoRef, canvasRef]);

  // Expose drawFrame to exportService's Web Worker ticker during background-safe recording
  useEffect(() => {
    if (renderFrameRef) {
      renderFrameRef.current = drawFrame;
    }
    return () => {
      if (renderFrameRef && renderFrameRef.current === drawFrame) {
        renderFrameRef.current = null;
      }
    };
  }, [renderFrameRef, drawFrame]);

  // Run rAF preview loop only when NOT exporting (during export, Worker ticker drives drawFrame)
  useEffect(() => {
    if (isExporting) return;

    let rafId = 0;
    const renderLoop = () => {
      drawFrame();
      rafId = requestAnimationFrame(renderLoop);
    };

    rafId = requestAnimationFrame(renderLoop);
    return () => cancelAnimationFrame(rafId);
  }, [drawFrame, isExporting]);

  const bgVideoUrl = styleConfig.customBgVideoUrl;
  const needsCors =
    Boolean(bgVideoUrl) &&
    !bgVideoUrl!.startsWith('blob:') &&
    !bgVideoUrl!.startsWith('data:');

  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden bg-zinc-950/80 p-2 sm:p-4">
      {bgVideoUrl && (
        <video
          ref={bgVideoRef}
          src={bgVideoUrl}
          preload="auto"
          muted
          loop
          playsInline
          aria-hidden="true"
          crossOrigin={needsCors ? 'anonymous' : undefined}
          onLoadedMetadata={(e) => {
            const video = e.currentTarget;
            if (Number.isFinite(video.duration) && video.duration > 0) {
              onBgVideoDurationChange?.(video.duration);
            }
            if (video.paused && video.currentTime === 0) {
              video.currentTime = bgVideoCrop.enabled
                ? Math.max(0.001, bgVideoCrop.startTime)
                : 0.001;
            }
          }}
          onLoadedData={(e) => {
            const audio = audioRef.current;
            const video = e.currentTarget;
            if (audio && !audio.paused) {
              const { cropConfig: crop, bgVideoCrop: bgCrop } = latestPropsRef.current;
              video.currentTime = computeBgVideoPlaybackTime(
                audio.currentTime,
                crop.enabled ? crop.startTime : 0,
                bgCrop,
                video.duration
              );
              void video.play().catch(() => {});
            }
          }}
          className="pointer-events-none fixed -left-[9999px] top-0 h-px w-px opacity-0"
        />
      )}

      <div className="mb-1.5 flex flex-wrap items-center justify-center gap-1.5 text-[11px] text-zinc-400 sm:mb-2 sm:gap-2 sm:text-xs">
        <span className="hidden rounded-md bg-zinc-800 px-2 py-0.5 font-mono text-zinc-300 sm:inline-block">
          {resolution.physicalWidth} × {resolution.physicalHeight}
        </span>
        <span className="rounded-md bg-zinc-800/80 px-1.5 py-0.5 sm:bg-transparent sm:px-0">
          {styleConfig.aspectRatio}
        </span>
        <span className="rounded-md bg-zinc-800 px-2 py-0.5 font-mono text-emerald-300">
          {resolvedFps} fps
        </span>
        <span className="rounded-md bg-indigo-500/15 px-2 py-0.5 text-indigo-300 ring-1 ring-indigo-500/30">
          {activePreset.badge} {activePreset.name}
        </span>
        {isExporting && (
          <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-500/15 px-2.5 py-0.5 text-rose-300 ring-1 ring-rose-500/30">
            <span className="h-2 w-2 animate-pulse rounded-full bg-rose-400" />
            Merekam
          </span>
        )}
      </div>

      <div className="flex min-h-0 w-full flex-1 items-center justify-center">
        <canvas
          ref={canvasRef}
          onClick={() => {
            if (!isExporting && onTogglePlay) {
              onTogglePlay();
            }
          }}
          title={!isExporting && onTogglePlay ? 'Klik untuk Play / Pause' : undefined}
          style={{ aspectRatio: isPortrait ? '9 / 16' : '16 / 9' }}
          className={`max-h-full max-w-full rounded-xl border border-zinc-800 bg-black shadow-2xl shadow-black/80 ${
            !isExporting && onTogglePlay ? 'cursor-pointer' : ''
          }`}
        />
      </div>
    </div>
  );
}
