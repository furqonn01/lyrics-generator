import { useRef, useState } from 'react';
import {
  Film,
  Gauge,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Scissors,
  Sparkles,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type {
  BgVideoCropConfig,
  CropConfig,
  ExportFpsOption,
  ExportProgress,
  ExportResolutionOption,
} from '../types';
import { CROP_LENGTH_PRESETS } from '../utils/cropHelper';
import { formatTime } from '../utils/lrcParser';

interface AudioPlayerBarProps {
  isPlaying: boolean;
  currentTime: number;
  duration: number;
  volume: number;
  isMuted: boolean;
  exportProgress: ExportProgress;
  cropConfig: CropConfig;
  autoCropMessage: string | null;
  hasBgVideo: boolean;
  bgVideoDuration: number;
  bgVideoCrop: BgVideoCropConfig;
  exportFps: ExportFpsOption;
  resolvedFps: number;
  exportResolution: ExportResolutionOption;
  onTogglePlay: () => void;
  onRestart: () => void;
  onSeek: (time: number) => void;
  onVolumeChange: (volume: number) => void;
  onToggleMute: () => void;
  onExportVideo: () => void;
  onCancelExport: () => void;
  onToggleCrop: (enabled: boolean) => void;
  onChangeGlobalCropLength: (seconds: number) => void;
  onChangeCropRange: (start: number, end: number) => void;
  onAutoCrop: () => void;
  onSetCropStartFromCurrent: () => void;
  onChangeBgVideoCrop: (next: BgVideoCropConfig) => void;
  onUploadBgVideo: (file: File) => void;
  onResetBgVideoCrop: () => void;
  onChangeExportFps: (fps: ExportFpsOption) => void;
  onChangeExportResolution: (res: ExportResolutionOption) => void;
}

export function AudioPlayerBar({
  isPlaying,
  currentTime,
  duration,
  volume,
  isMuted,
  exportProgress,
  cropConfig,
  autoCropMessage,
  hasBgVideo,
  bgVideoDuration,
  bgVideoCrop,
  exportFps,
  resolvedFps,
  exportResolution,
  onTogglePlay,
  onRestart,
  onSeek,
  onVolumeChange,
  onToggleMute,
  onExportVideo,
  onCancelExport,
  onToggleCrop,
  onChangeGlobalCropLength,
  onChangeCropRange,
  onAutoCrop,
  onSetCropStartFromCurrent,
  onChangeBgVideoCrop,
  onUploadBgVideo,
  onResetBgVideoCrop,
  onChangeExportFps,
  onChangeExportResolution,
}: AudioPlayerBarProps) {
  const [isMobileCropOpen, setIsMobileCropOpen] = useState(false);
  const bgVideoInputRef = useRef<HTMLInputElement>(null);

  const isExporting =
    exportProgress.status === 'preparing' ||
    exportProgress.status === 'recording' ||
    exportProgress.status === 'finalizing';

  const clipSpan = Math.max(0, cropConfig.endTime - cropConfig.startTime);
  const effectiveDur = duration > 0 ? duration : 1;
  const cropLeftPct = Math.max(0, Math.min(100, (cropConfig.startTime / effectiveDur) * 100));
  const cropWidthPct = Math.max(
    0,
    Math.min(100 - cropLeftPct, (clipSpan / effectiveDur) * 100)
  );

  const maxStart = Math.max(0, duration - Math.min(1, duration));
  const minEnd = Math.min(duration, cropConfig.startTime + Math.min(1, duration));

  // Background video crop bounds
  const bgMinSpan = Math.min(0.5, bgVideoDuration || 0.5);
  const bgMaxStart = Math.max(0, bgVideoDuration - bgMinSpan);
  const bgMinEnd = Math.min(bgVideoDuration, bgVideoCrop.startTime + bgMinSpan);
  const bgSpan = Math.max(0, bgVideoCrop.endTime - bgVideoCrop.startTime);

  return (
    <footer className="safe-bottom shrink-0 border-t border-zinc-800/80 bg-zinc-900/95 px-3 pt-2 backdrop-blur sm:px-4 sm:pt-2.5">
      <input
        ref={bgVideoInputRef}
        type="file"
        accept="video/*"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onUploadBgVideo(file);
        }}
        className="hidden"
      />

      {/* Crop Strip: collapsible on mobile (< lg), always visible on desktop (lg+) */}
      <div
        className={`${
          isMobileCropOpen ? 'flex' : 'hidden lg:flex'
        } mb-2 max-h-[42dvh] flex-col gap-2 overflow-y-auto border-b border-zinc-800/70 pb-2 lg:max-h-none lg:overflow-visible`}
      >
        {/* Row 1: Crop Lagu */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            <button
              type="button"
              disabled={isExporting || duration <= 0}
              onClick={() => onToggleCrop(!cropConfig.enabled)}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold transition sm:py-1 ${
                cropConfig.enabled
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                  : 'border-zinc-700/80 bg-zinc-800/70 text-zinc-300 hover:bg-zinc-800'
              } disabled:opacity-40`}
            >
              <Scissors className="h-3.5 w-3.5" />
              Crop Lagu: {cropConfig.enabled ? 'Aktif' : 'Off'}
            </button>

            {/* Global Crop Length Preference */}
            <div className="flex flex-wrap items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950/70 px-2 py-1 sm:py-0.5">
              <span className="text-[11px] text-zinc-400">Panjang:</span>
              {CROP_LENGTH_PRESETS.map((presetSec) => (
                <button
                  key={presetSec}
                  type="button"
                  disabled={isExporting}
                  onClick={() => onChangeGlobalCropLength(presetSec)}
                  className={`rounded px-1.5 py-0.5 font-mono text-[11px] transition ${
                    cropConfig.clipLength === presetSec
                      ? 'bg-indigo-500 text-white'
                      : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
                  }`}
                >
                  {presetSec}d
                </button>
              ))}
              <input
                type="number"
                min={5}
                max={300}
                value={cropConfig.clipLength}
                disabled={isExporting}
                onChange={(e) => {
                  const v = Number.parseInt(e.target.value, 10);
                  if (!Number.isNaN(v)) {
                    onChangeGlobalCropLength(v);
                  }
                }}
                title="Panjang crop global (detik)"
                className="ml-1 w-12 rounded border border-zinc-800 bg-zinc-900 px-1 py-0.5 text-center font-mono text-sm text-zinc-200 focus:border-indigo-500 focus:outline-none lg:text-[11px]"
              />
              <span className="text-[10px] text-zinc-500">dtk</span>
            </div>

            <button
              type="button"
              disabled={isExporting || duration <= 0}
              onClick={onAutoCrop}
              className="inline-flex items-center gap-1 rounded-lg border border-indigo-500/40 bg-indigo-500/15 px-2.5 py-1.5 text-[11px] font-semibold text-indigo-200 transition hover:bg-indigo-500/25 disabled:opacity-40 sm:py-1"
            >
              <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
              Auto Crop (Reff)
            </button>

            {autoCropMessage && cropConfig.enabled && (
              <span className="text-[11px] text-emerald-300">{autoCropMessage}</span>
            )}
          </div>

          {cropConfig.enabled && duration > 0 && (
            <div className="flex w-full flex-wrap items-center gap-2 text-[11px] lg:w-auto">
              <div className="flex flex-1 items-center gap-1.5 sm:flex-initial">
                <span className="text-zinc-400">Mulai</span>
                <span className="font-mono text-amber-300">{formatTime(cropConfig.startTime)}</span>
                <input
                  type="range"
                  min={0}
                  max={maxStart}
                  step={0.25}
                  value={Math.min(cropConfig.startTime, maxStart)}
                  disabled={isExporting}
                  onChange={(e) => {
                    const nextStart = Number(e.target.value);
                    const targetLen = Math.min(cropConfig.clipLength, duration);
                    const clampedStart = Math.min(nextStart, Math.max(0, duration - targetLen));
                    const nextEnd = Math.min(duration, clampedStart + targetLen);
                    onChangeCropRange(clampedStart, nextEnd);
                  }}
                  className="h-2 min-w-[72px] flex-1 accent-amber-400 sm:w-24 sm:flex-initial"
                />
              </div>

              <div className="flex flex-1 items-center gap-1.5 sm:flex-initial">
                <span className="text-zinc-400">Selesai</span>
                <span className="font-mono text-amber-300">{formatTime(cropConfig.endTime)}</span>
                <input
                  type="range"
                  min={minEnd}
                  max={duration}
                  step={0.25}
                  value={Math.max(minEnd, Math.min(cropConfig.endTime, duration))}
                  disabled={isExporting}
                  onChange={(e) => {
                    const nextEnd = Number(e.target.value);
                    onChangeCropRange(cropConfig.startTime, nextEnd);
                  }}
                  className="h-2 min-w-[72px] flex-1 accent-amber-400 sm:w-24 sm:flex-initial"
                />
              </div>

              <span className="rounded bg-amber-500/15 px-1.5 py-0.5 font-mono text-amber-300">
                {Math.round(clipSpan)}d
              </span>

              <button
                type="button"
                disabled={isExporting}
                onClick={onSetCropStartFromCurrent}
                className="rounded border border-zinc-700 bg-zinc-800 px-2 py-1 text-[11px] text-zinc-200 hover:bg-zinc-700 sm:py-0.5"
              >
                Mulai dari Playhead
              </button>
            </div>
          )}
        </div>

        {/* Row 2: Crop Video Background */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          {!hasBgVideo ? (
            <div className="flex items-center gap-2 text-[11px] text-zinc-400">
              <Film className="h-3.5 w-3.5 text-sky-400" />
              <span>Video BG:</span>
              <button
                type="button"
                disabled={isExporting}
                onClick={() => bgVideoInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-lg border border-sky-500/40 bg-sky-500/10 px-2.5 py-1 text-[11px] font-medium text-sky-300 transition hover:bg-sky-500/20 disabled:opacity-40"
              >
                <Upload className="h-3 w-3" />
                Pilih Video BG
              </button>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  disabled={isExporting || bgVideoDuration <= 0}
                  onClick={() =>
                    onChangeBgVideoCrop({
                      ...bgVideoCrop,
                      enabled: !bgVideoCrop.enabled,
                      endTime:
                        !bgVideoCrop.enabled && bgVideoCrop.endTime <= bgVideoCrop.startTime
                          ? bgVideoDuration
                          : bgVideoCrop.endTime,
                    })
                  }
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] font-semibold transition ${
                    bgVideoCrop.enabled
                      ? 'border-sky-500/60 bg-sky-500/15 text-sky-300'
                      : 'border-zinc-700/80 bg-zinc-800/70 text-zinc-300 hover:bg-zinc-800'
                  } disabled:opacity-40`}
                >
                  <Film className="h-3.5 w-3.5" />
                  Crop Video BG: {bgVideoCrop.enabled ? 'Aktif' : 'Off'}
                </button>

                {bgVideoCrop.enabled && bgVideoDuration > 0 && (
                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <div className="flex items-center gap-1.5">
                      <span className="text-zinc-400">Mulai</span>
                      <span className="font-mono text-sky-300">
                        {formatTime(bgVideoCrop.startTime)}
                      </span>
                      <input
                        type="range"
                        min={0}
                        max={bgMaxStart}
                        step={0.25}
                        value={Math.min(bgVideoCrop.startTime, bgMaxStart)}
                        disabled={isExporting}
                        onChange={(e) => {
                          const nextStart = Number(e.target.value);
                          const nextEnd = Math.max(
                            Math.min(bgVideoDuration, nextStart + bgMinSpan),
                            bgVideoCrop.endTime
                          );
                          onChangeBgVideoCrop({
                            ...bgVideoCrop,
                            startTime: nextStart,
                            endTime: nextEnd,
                          });
                        }}
                        className="h-2 w-20 accent-sky-400"
                      />
                    </div>

                    <div className="flex items-center gap-1.5">
                      <span className="text-zinc-400">Selesai</span>
                      <span className="font-mono text-sky-300">
                        {formatTime(bgVideoCrop.endTime)}
                      </span>
                      <input
                        type="range"
                        min={bgMinEnd}
                        max={bgVideoDuration}
                        step={0.25}
                        value={Math.max(
                          bgMinEnd,
                          Math.min(bgVideoCrop.endTime, bgVideoDuration)
                        )}
                        disabled={isExporting}
                        onChange={(e) =>
                          onChangeBgVideoCrop({
                            ...bgVideoCrop,
                            endTime: Number(e.target.value),
                          })
                        }
                        className="h-2 w-20 accent-sky-400"
                      />
                    </div>

                    <span className="rounded bg-sky-500/15 px-1.5 py-0.5 font-mono text-sky-300">
                      {Math.round(bgSpan)}d
                    </span>

                    {cropConfig.enabled && clipSpan > 0 && (
                      <button
                        type="button"
                        disabled={isExporting}
                        onClick={() =>
                          onChangeBgVideoCrop({
                            ...bgVideoCrop,
                            endTime: Math.min(
                              bgVideoDuration,
                              bgVideoCrop.startTime + clipSpan
                            ),
                          })
                        }
                        className="rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-200 hover:bg-zinc-700"
                      >
                        Samakan Durasi
                      </button>
                    )}
                  </div>
                )}
              </div>

              {/* Framing Crop (Pan X/Y & Zoom) */}
              <div className="flex w-full flex-wrap items-center gap-2 text-[11px] lg:w-auto">
                <div className="flex items-center gap-1">
                  <span className="text-zinc-400">X</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={bgVideoCrop.offsetX}
                    disabled={isExporting}
                    onChange={(e) =>
                      onChangeBgVideoCrop({ ...bgVideoCrop, offsetX: Number(e.target.value) })
                    }
                    className="h-2 w-16 accent-sky-400"
                  />
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-zinc-400">Y</span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={1}
                    value={bgVideoCrop.offsetY}
                    disabled={isExporting}
                    onChange={(e) =>
                      onChangeBgVideoCrop({ ...bgVideoCrop, offsetY: Number(e.target.value) })
                    }
                    className="h-2 w-16 accent-sky-400"
                  />
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-zinc-400">Zoom</span>
                  <input
                    type="range"
                    min={1}
                    max={2.5}
                    step={0.05}
                    value={bgVideoCrop.zoom}
                    disabled={isExporting}
                    onChange={(e) =>
                      onChangeBgVideoCrop({ ...bgVideoCrop, zoom: Number(e.target.value) })
                    }
                    className="h-2 w-16 accent-sky-400"
                  />
                  <span className="w-8 font-mono text-sky-300">
                    {bgVideoCrop.zoom.toFixed(1)}x
                  </span>
                </div>
                <button
                  type="button"
                  disabled={isExporting}
                  onClick={onResetBgVideoCrop}
                  className="rounded border border-zinc-700 bg-zinc-800 px-2 py-0.5 text-[11px] text-zinc-300 hover:bg-zinc-700"
                >
                  Reset
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Main Playback & Export Row */}
      <div className="flex flex-wrap items-center gap-2.5 sm:gap-4">
        {/* Playback Controls */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            disabled={isExporting}
            onClick={onRestart}
            title={cropConfig.enabled ? 'Ulang dari awal crop' : 'Ulang dari 00:00'}
            className="rounded-lg p-1.5 text-zinc-400 transition hover:bg-zinc-800 hover:text-zinc-100 disabled:opacity-40 sm:p-2"
          >
            <RotateCcw className="h-4 w-4" />
          </button>

          <button
            type="button"
            disabled={isExporting}
            onClick={onTogglePlay}
            className="flex h-10 w-10 items-center justify-center rounded-full bg-indigo-500 text-white shadow-lg shadow-indigo-500/25 transition hover:bg-indigo-400 disabled:opacity-40"
          >
            {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="ml-0.5 h-4 w-4" />}
          </button>
        </div>

        {/* Timeline Scrubber with Crop Window Highlight */}
        <div className="flex min-w-[140px] flex-1 items-center gap-2 sm:gap-3">
          <span className="w-10 text-right font-mono text-[11px] text-zinc-400 sm:w-11 sm:text-xs">
            {formatTime(currentTime)}
          </span>
          <div className="relative flex flex-1 items-center">
            {cropConfig.enabled && duration > 0 && (
              <div
                style={{ left: `${cropLeftPct}%`, width: `${cropWidthPct}%` }}
                className="pointer-events-none absolute top-1/2 h-2.5 -translate-y-1/2 rounded-full border border-amber-400/60 bg-amber-400/25"
              />
            )}
            <input
              type="range"
              min={0}
              max={duration || 1}
              step={0.05}
              value={Math.min(currentTime, duration || 1)}
              disabled={isExporting || duration <= 0}
              onChange={(e) => onSeek(Number(e.target.value))}
              className="relative z-10 h-2 w-full accent-indigo-500 disabled:cursor-not-allowed"
            />
          </div>
          <span className="w-10 font-mono text-[11px] text-zinc-400 sm:w-11 sm:text-xs">
            {formatTime(duration)}
          </span>
        </div>

        {/* Mobile Crop Toggle Button */}
        <button
          type="button"
          onClick={() => setIsMobileCropOpen((v) => !v)}
          title="Pengaturan Crop Lagu & Video BG"
          className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-2 text-xs font-medium transition lg:hidden ${
            cropConfig.enabled || bgVideoCrop.enabled || isMobileCropOpen
              ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
              : 'border-zinc-700/80 bg-zinc-800/80 text-zinc-300'
          }`}
        >
          <Scissors className="h-3.5 w-3.5" />
          {cropConfig.enabled && <span className="font-mono text-[11px]">{Math.round(clipSpan)}d</span>}
        </button>

        {/* Volume (Desktop) */}
        <div className="hidden items-center gap-2 sm:flex">
          <button
            type="button"
            onClick={onToggleMute}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          >
            {isMuted || volume === 0 ? (
              <VolumeX className="h-4 w-4" />
            ) : (
              <Volume2 className="h-4 w-4" />
            )}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={isMuted ? 0 : volume}
            onChange={(e) => onVolumeChange(Number(e.target.value))}
            className="h-1.5 w-20 accent-zinc-300"
          />
        </div>

        {/* Export Button or Progress */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {isExporting ? (
            <div className="flex items-center gap-2 rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-2.5 py-1.5 sm:gap-3 sm:px-3 sm:py-2">
              <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
              <div className="w-28 sm:w-44">
                <div className="flex items-center justify-between text-[11px] font-medium text-indigo-200">
                  <span className="truncate">{exportProgress.message}</span>
                  <span className="ml-1 font-mono">{exportProgress.percent}%</span>
                </div>
                <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-zinc-800">
                  <div
                    className="h-full bg-indigo-500 transition-all duration-200"
                    style={{ width: `${exportProgress.percent}%` }}
                  />
                </div>
              </div>
              <button
                type="button"
                onClick={onCancelExport}
                title="Batalkan render"
                className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 hover:text-rose-300"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <>
              <div className="flex items-center gap-1 rounded-xl border border-zinc-800 bg-zinc-950/80 px-1.5 py-1 sm:px-2">
                <Gauge className="h-3.5 w-3.5 shrink-0 text-emerald-400" />
                <select
                  aria-label="Pilih FPS Export"
                  value={String(exportFps)}
                  onChange={(e) => {
                    const val = e.target.value;
                    onChangeExportFps(
                      val === 'auto' ? 'auto' : (Number(val) as 24 | 30 | 60)
                    );
                  }}
                  title="Framerate Export (FPS)"
                  className="bg-transparent font-mono text-[11px] font-medium text-zinc-200 focus:outline-none"
                >
                  <option value="auto" className="bg-zinc-900 text-zinc-100">
                    Auto ({resolvedFps}fps)
                  </option>
                  <option value="24" className="bg-zinc-900 text-zinc-100">
                    24 fps
                  </option>
                  <option value="30" className="bg-zinc-900 text-zinc-100">
                    30 fps
                  </option>
                  <option value="60" className="bg-zinc-900 text-zinc-100">
                    60 fps
                  </option>
                </select>
                <span className="h-3.5 w-px bg-zinc-800" />
                <button
                  type="button"
                  onClick={() =>
                    onChangeExportResolution(
                      exportResolution === '720p' ? '1080p' : '720p'
                    )
                  }
                  title="Resolusi Export: 720p (Ringan) / 1080p (Full HD)"
                  className={`rounded-md px-1.5 py-0.5 font-mono text-[11px] font-semibold transition ${
                    exportResolution === '720p'
                      ? 'bg-emerald-500/15 text-emerald-300'
                      : 'bg-indigo-500/20 text-indigo-300'
                  }`}
                >
                  {exportResolution}
                </button>
              </div>

              <button
                type="button"
                disabled={duration <= 0}
                onClick={onExportVideo}
                className="inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3 py-2 text-xs font-semibold text-white shadow-lg shadow-emerald-600/20 transition hover:bg-emerald-500 disabled:opacity-40 sm:gap-2 sm:px-4 sm:py-2.5"
              >
                <Film className="h-4 w-4" />
                <span className="hidden sm:inline">
                  {cropConfig.enabled ? `Export Klip (${Math.round(clipSpan)}d)` : 'Export Video'}
                </span>
                <span className="sm:hidden">
                  {cropConfig.enabled ? `Export ${Math.round(clipSpan)}d` : 'Export'}
                </span>
              </button>
            </>
          )}
        </div>
      </div>

      {(exportProgress.status === 'done' || exportProgress.status === 'error') && (
        <div
          className={`mt-1.5 text-xs ${
            exportProgress.status === 'error' ? 'text-rose-400' : 'text-emerald-400'
          }`}
        >
          {exportProgress.message}
        </div>
      )}
    </footer>
  );
}
