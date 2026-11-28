import { useRef, useState } from 'react';
import {
  Film,
  Gauge,
  Image as ImageIcon,
  Layers,
  Music,
  Palette,
  RotateCcw,
  Sparkles,
  Trash2,
  Type,
  Upload,
  Wand2,
} from 'lucide-react';
import { cleanTrackTag } from '../services/metadataService';
import type { LrcLibTrack, TrackMetadata, VideoStyleConfig } from '../types';
import { applyTemplatePreset, TEMPLATE_PRESETS } from '../utils/templates';
import {
  EXPORT_FPS_OPTIONS,
  EXPORT_RESOLUTION_OPTIONS,
  type ResolvedFpsInfo,
} from '../utils/videoFpsDetector';

interface StyleCustomizerProps {
  config: VideoStyleConfig;
  track: TrackMetadata;
  matchedLrcTrack?: LrcLibTrack | null;
  resolvedFpsInfo: ResolvedFpsInfo;
  isDetectingBgFps: boolean;
  onChange: (next: VideoStyleConfig) => void;
  onUpdateTrackMeta: (
    patch: Partial<Pick<TrackMetadata, 'title' | 'artist' | 'coverUrl'>>
  ) => void;
  onApplyLrcMeta?: () => void;
  onResetStyle?: () => void;
  disabled?: boolean;
}

const FONT_OPTIONS = [
  'Inter',
  'Poppins',
  'Fredoka',
  'Montserrat',
  'Playfair Display',
  'Space Grotesk',
  'JetBrains Mono',
];

const BG_SWATCHES = ['#09090b', '#0f172a', '#090318', '#1e1b4b', '#31102f', '#06281e'];
const HIGHLIGHT_SWATCHES = ['#ffffff', '#fde047', '#38bdf8', '#f472b6', '#a78bfa', '#34d399'];

const ANIMATION_OPTIONS = [
  { id: 'none', label: 'None' },
  { id: 'fade', label: 'Fade' },
  { id: 'slide-up', label: 'Slide Up' },
  { id: 'bounce-pop', label: 'Pop Bounce' },
  { id: 'typewriter', label: 'Typewriter' },
  { id: 'karaoke-fill', label: 'Karaoke' },
] as const;

export function StyleCustomizer({
  config,
  track,
  matchedLrcTrack,
  resolvedFpsInfo,
  isDetectingBgFps,
  onChange,
  onUpdateTrackMeta,
  onApplyLrcMeta,
  onResetStyle,
  disabled = false,
}: StyleCustomizerProps) {
  const bgFileInputRef = useRef<HTMLInputElement>(null);
  const bgVideoFileInputRef = useRef<HTMLInputElement>(null);
  const coverFileInputRef = useRef<HTMLInputElement>(null);

  const [urlInput, setUrlInput] = useState(
    config.customBgUrl && !config.customBgUrl.startsWith('blob:') ? config.customBgUrl : ''
  );
  const [videoUrlInput, setVideoUrlInput] = useState(
    config.customBgVideoUrl && !config.customBgVideoUrl.startsWith('blob:')
      ? config.customBgVideoUrl
      : ''
  );

  const update = <K extends keyof VideoStyleConfig>(key: K, value: VideoStyleConfig[K]) => {
    onChange({ ...config, [key]: value });
  };

  const handleCustomBgUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const blobUrl = URL.createObjectURL(file);
    setUrlInput('');
    onChange({
      ...config,
      backgroundType: 'custom-image',
      customBgUrl: blobUrl,
    });
  };

  const handleCustomBgVideoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const blobUrl = URL.createObjectURL(file);
    setVideoUrlInput('');
    onChange({
      ...config,
      backgroundType: 'custom-video',
      customBgVideoUrl: blobUrl,
    });
  };

  const handleCoverUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const blobUrl = URL.createObjectURL(file);
    onUpdateTrackMeta({ coverUrl: blobUrl });
  };

  const handleApplyBgUrl = () => {
    const trimmed = urlInput.trim();
    if (!trimmed) return;
    onChange({
      ...config,
      backgroundType: 'custom-image',
      customBgUrl: trimmed,
    });
  };

  const handleApplyBgVideoUrl = () => {
    const trimmed = videoUrlInput.trim();
    if (!trimmed) return;
    onChange({
      ...config,
      backgroundType: 'custom-video',
      customBgVideoUrl: trimmed,
    });
  };

  const handleRemoveBgVideo = () => {
    setVideoUrlInput('');
    onChange({
      ...config,
      backgroundType: 'cover-blur',
      customBgVideoUrl: null,
    });
  };

  const handleCleanWebTags = () => {
    onUpdateTrackMeta({
      title: cleanTrackTag(track.title) || track.title,
      artist: cleanTrackTag(track.artist),
    });
  };

  const hasLrcDiff =
    Boolean(matchedLrcTrack) &&
    (matchedLrcTrack!.trackName !== track.title ||
      matchedLrcTrack!.artistName !== track.artist);

  return (
    <aside className="flex h-full min-h-0 flex-col space-y-5 overflow-y-auto bg-zinc-900/50 p-4 lg:border-l lg:border-zinc-800/80">
      <input
        ref={bgVideoFileInputRef}
        type="file"
        accept="video/*"
        onChange={handleCustomBgVideoUpload}
        className="hidden"
      />

      {onResetStyle && (
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-bold uppercase tracking-wider text-zinc-400">
            Kustomisasi Video
          </h2>
          <button
            type="button"
            disabled={disabled}
            onClick={onResetStyle}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1 text-[11px] font-medium text-zinc-400 transition hover:border-zinc-700 hover:text-zinc-200 disabled:opacity-40"
          >
            <RotateCcw className="h-3 w-3" />
            Reset Gaya
          </button>
        </div>
      )}

      {/* Info Lagu (Editable Title & Artist + Web Tag Cleaner) */}
      <section className="space-y-2.5 rounded-xl border border-zinc-800 bg-zinc-950/70 p-3">
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-zinc-300">
            <Music className="h-3.5 w-3.5 text-indigo-400" />
            Info Lagu
          </label>
          <input
            ref={coverFileInputRef}
            type="file"
            accept="image/*"
            onChange={handleCoverUpload}
            className="hidden"
          />
          <button
            type="button"
            disabled={disabled}
            onClick={() => coverFileInputRef.current?.click()}
            className="text-[11px] font-medium text-indigo-400 hover:text-indigo-300 disabled:opacity-40"
          >
            Ganti Cover
          </button>
        </div>

        <div className="space-y-1.5">
          <span className="text-[11px] text-zinc-400">Judul Lagu</span>
          <input
            type="text"
            value={track.title}
            disabled={disabled}
            onChange={(e) => onUpdateTrackMeta({ title: e.target.value })}
            placeholder="Masukkan judul lagu..."
            className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-base text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none lg:py-1.5 lg:text-xs"
          />
        </div>

        <div className="space-y-1.5">
          <span className="text-[11px] text-zinc-400">Nama Artis</span>
          <input
            type="text"
            value={track.artist}
            disabled={disabled}
            onChange={(e) => onUpdateTrackMeta({ artist: e.target.value })}
            placeholder="Masukkan nama artis..."
            className="w-full rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-2 text-base text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none lg:py-1.5 lg:text-xs"
          />
        </div>

        <div className="flex flex-wrap gap-1.5 pt-0.5">
          <button
            type="button"
            disabled={disabled}
            onClick={handleCleanWebTags}
            className="inline-flex items-center gap-1 rounded-lg border border-zinc-700/80 bg-zinc-800/80 px-2 py-1 text-[11px] font-medium text-zinc-200 transition hover:bg-zinc-700 disabled:opacity-40"
          >
            <Wand2 className="h-3 w-3 text-indigo-400" />
            Bersihkan Tag Web
          </button>

          {hasLrcDiff && onApplyLrcMeta && (
            <button
              type="button"
              disabled={disabled}
              onClick={onApplyLrcMeta}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/30 bg-emerald-500/15 px-2 py-1 text-[11px] font-medium text-emerald-300 transition hover:bg-emerald-500/25 disabled:opacity-40"
            >
              Pakai Info LRCLIB
            </button>
          )}
        </div>

        <label className="flex cursor-pointer items-center gap-2 pt-1 text-[11px] text-zinc-300">
          <input
            type="checkbox"
            checked={config.showTrackHeader}
            disabled={disabled}
            onChange={(e) => update('showTrackHeader', e.target.checked)}
            className="rounded border-zinc-700 bg-zinc-900 accent-indigo-500"
          />
          <span>Tampilkan header lagu di video</span>
        </label>
      </section>

      {/* Template Visual */}
      <section className="space-y-2">
        <label className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
          <Layers className="h-3.5 w-3.5 text-indigo-400" />
          Template Visual
        </label>
        <div className="grid grid-cols-2 gap-2">
          {TEMPLATE_PRESETS.map((preset) => {
            const isSelected = config.template === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                disabled={disabled}
                onClick={() => onChange(applyTemplatePreset(config, preset.id))}
                className={`group flex flex-col overflow-hidden rounded-xl border text-left transition ${
                  isSelected
                    ? 'border-indigo-500 bg-indigo-500/15 ring-1 ring-indigo-500/60'
                    : 'border-zinc-800 bg-zinc-950/60 hover:border-zinc-700'
                }`}
              >
                <div
                  className={`flex h-9 w-full items-center justify-between bg-gradient-to-br px-2.5 ${preset.previewGradient}`}
                >
                  <span className="text-sm">{preset.badge}</span>
                  {isSelected && (
                    <span className="rounded bg-black/40 px-1.5 py-0.5 text-[9px] font-bold uppercase text-white">
                      Aktif
                    </span>
                  )}
                </div>
                <div className="p-2">
                  <div className="text-[11px] font-bold text-zinc-100">{preset.name}</div>
                  <div className="mt-0.5 line-clamp-2 text-[10px] leading-tight text-zinc-400">
                    {preset.description}
                  </div>
                </div>
              </button>
            );
          })}
        </div>

        {config.template === 'retro-vhs' && config.backgroundType !== 'custom-video' && (
          <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-500/30 bg-amber-500/10 px-2.5 py-2">
            <div className="text-[11px] text-amber-200">
              <span className="font-semibold">Retro VHS + Video BG:</span> pasang klip video latar
            </div>
            <button
              type="button"
              disabled={disabled}
              onClick={() => bgVideoFileInputRef.current?.click()}
              className="shrink-0 rounded-lg bg-amber-500 px-2 py-1 text-[10px] font-bold text-zinc-950 hover:bg-amber-400 disabled:opacity-40"
            >
              Pilih Video
            </button>
          </div>
        )}
      </section>

      {/* Aspect Ratio */}
      <section className="space-y-2">
        <label className="text-xs font-semibold text-zinc-300">Rasio Kanvas</label>
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            disabled={disabled}
            onClick={() => update('aspectRatio', '9:16')}
            className={`rounded-xl border px-3 py-2 text-left transition ${
              config.aspectRatio === '9:16'
                ? 'border-indigo-500 bg-indigo-500/15 text-white'
                : 'border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700'
            }`}
          >
            <div className="text-xs font-bold">9:16</div>
            <div className="text-[11px] opacity-75">TikTok / Reels</div>
          </button>

          <button
            type="button"
            disabled={disabled}
            onClick={() => update('aspectRatio', '16:9')}
            className={`rounded-xl border px-3 py-2 text-left transition ${
              config.aspectRatio === '16:9'
                ? 'border-indigo-500 bg-indigo-500/15 text-white'
                : 'border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700'
            }`}
          >
            <div className="text-xs font-bold">16:9</div>
            <div className="text-[11px] opacity-75">YouTube</div>
          </button>
        </div>
      </section>

      {/* Framerate (FPS) */}
      <section className="space-y-2">
        <div className="flex items-center justify-between">
          <label className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
            <Gauge className="h-3.5 w-3.5 text-indigo-400" />
            Framerate Export
          </label>
          <span className="font-mono text-[11px] text-emerald-300">
            {resolvedFpsInfo.fps} fps
          </span>
        </div>

        <div className="grid grid-cols-4 gap-1.5">
          {EXPORT_FPS_OPTIONS.map((opt) => (
            <button
              key={String(opt)}
              type="button"
              disabled={disabled}
              onClick={() => update('exportFps', opt)}
              className={`rounded-lg border px-1.5 py-1.5 text-[11px] font-medium transition ${
                config.exportFps === opt
                  ? 'border-indigo-500 bg-indigo-500/15 text-white'
                  : 'border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700'
              }`}
            >
              {opt === 'auto' ? 'Auto' : `${opt}fps`}
            </button>
          ))}
        </div>

        <p className="text-[11px] text-zinc-400">
          {isDetectingBgFps
            ? 'Mendeteksi FPS video background...'
            : resolvedFpsInfo.source === 'bg-video'
              ? `Mengikuti FPS video background (${resolvedFpsInfo.fps} fps)`
              : resolvedFpsInfo.source === 'manual'
                ? `Dikunci manual ke ${resolvedFpsInfo.fps} fps`
                : 'Standar ringan 30 fps (otomatis ikut Video BG jika ada)'}
        </p>

        <div className="space-y-1.5 pt-1">
          <span className="text-[11px] font-medium text-zinc-400">Resolusi Export</span>
          <div className="grid grid-cols-2 gap-2">
            {EXPORT_RESOLUTION_OPTIONS.map((resOpt) => (
              <button
                key={resOpt}
                type="button"
                disabled={disabled}
                onClick={() => update('exportResolution', resOpt)}
                className={`rounded-xl border px-2.5 py-1.5 text-left transition ${
                  config.exportResolution === resOpt
                    ? 'border-indigo-500 bg-indigo-500/15 text-white'
                    : 'border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700'
                }`}
              >
                <div className="font-mono text-xs font-bold">{resOpt}</div>
                <div className="text-[10px] opacity-75">
                  {resOpt === '720p' ? 'Ringan & Cepat' : 'Full HD'}
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Animation Style */}
      <section className="space-y-2">
        <label className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
          <Sparkles className="h-3.5 w-3.5 text-indigo-400" />
          Animasi Pergantian Lirik
        </label>
        <div className="grid grid-cols-3 gap-1.5">
          {ANIMATION_OPTIONS.map((anim) => (
            <button
              key={anim.id}
              type="button"
              disabled={disabled}
              onClick={() => update('animationStyle', anim.id)}
              className={`rounded-lg border px-2 py-1.5 text-[11px] font-medium transition ${
                config.animationStyle === anim.id
                  ? 'border-indigo-500 bg-indigo-500/15 text-white'
                  : 'border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700'
              }`}
            >
              {anim.label}
            </button>
          ))}
        </div>
      </section>

      {/* Typography */}
      <section className="space-y-3">
        <label className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
          <Type className="h-3.5 w-3.5 text-indigo-400" />
          Tipografi
        </label>

        <div className="space-y-1.5">
          <span className="text-[11px] text-zinc-400">Jenis Font</span>
          <select
            value={config.fontFamily}
            disabled={disabled}
            onChange={(e) => update('fontFamily', e.target.value)}
            className="w-full rounded-lg border border-zinc-800 bg-zinc-950 px-3 py-2 text-base text-zinc-100 focus:border-indigo-500 focus:outline-none lg:text-xs"
          >
            {FONT_OPTIONS.map((font) => (
              <option key={font} value={font}>
                {font}
              </option>
            ))}
          </select>
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-[11px] text-zinc-400">
            <span>Ukuran Font</span>
            <span className="font-mono text-zinc-200">{config.fontSize}px</span>
          </div>
          <input
            type="range"
            min={36}
            max={96}
            step={2}
            value={config.fontSize}
            disabled={disabled}
            onChange={(e) => update('fontSize', Number(e.target.value))}
            className="w-full accent-indigo-500"
          />
        </div>
      </section>

      {/* Colors */}
      <section className="space-y-3">
        <label className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
          <Palette className="h-3.5 w-3.5 text-indigo-400" />
          Warna Teks
        </label>

        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <span className="text-[11px] text-zinc-400">Teks Umum</span>
            <div className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1.5">
              <input
                type="color"
                value={config.textColor}
                disabled={disabled}
                onChange={(e) => update('textColor', e.target.value)}
                className="h-5 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
              />
              <span className="font-mono text-[11px] text-zinc-300">{config.textColor}</span>
            </div>
          </div>

          <div className="space-y-1.5">
            <span className="text-[11px] text-zinc-400">Lirik Aktif</span>
            <div className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-zinc-950 px-2 py-1.5">
              <input
                type="color"
                value={config.highlightColor}
                disabled={disabled}
                onChange={(e) => update('highlightColor', e.target.value)}
                className="h-5 w-6 cursor-pointer rounded border-0 bg-transparent p-0"
              />
              <span className="font-mono text-[11px] text-zinc-300">{config.highlightColor}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          {HIGHLIGHT_SWATCHES.map((swatch) => (
            <button
              key={swatch}
              type="button"
              disabled={disabled}
              onClick={() => update('highlightColor', swatch)}
              style={{ backgroundColor: swatch }}
              title={`Pilih warna aktif ${swatch}`}
              className={`h-6 w-6 rounded-full border transition ${
                config.highlightColor.toLowerCase() === swatch
                  ? 'scale-110 border-white ring-2 ring-indigo-500'
                  : 'border-zinc-700'
              }`}
            />
          ))}
        </div>
      </section>

      {/* Background */}
      <section className="space-y-3">
        <label className="flex items-center gap-1.5 text-xs font-semibold text-zinc-300">
          <ImageIcon className="h-3.5 w-3.5 text-indigo-400" />
          Latar Belakang
        </label>

        <div className="grid grid-cols-4 gap-1.5">
          {(
            [
              { id: 'cover-blur', label: 'Blur' },
              { id: 'solid', label: 'Solid' },
              { id: 'custom-image', label: 'Gambar' },
              { id: 'custom-video', label: 'Video' },
            ] as const
          ).map((bg) => (
            <button
              key={bg.id}
              type="button"
              disabled={disabled}
              onClick={() => update('backgroundType', bg.id)}
              className={`rounded-lg border px-1.5 py-2 text-[11px] font-medium transition ${
                config.backgroundType === bg.id
                  ? 'border-indigo-500 bg-indigo-500/15 text-white'
                  : 'border-zinc-800 bg-zinc-950/60 text-zinc-400 hover:border-zinc-700'
              }`}
            >
              {bg.label}
            </button>
          ))}
        </div>

        {config.backgroundType === 'solid' && (
          <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/70 p-2.5">
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-zinc-400">Warna Background</span>
              <input
                type="color"
                value={config.backgroundColor}
                disabled={disabled}
                onChange={(e) => update('backgroundColor', e.target.value)}
                className="h-6 w-8 cursor-pointer rounded border-0 bg-transparent p-0"
              />
            </div>
            <div className="flex gap-1.5">
              {BG_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  disabled={disabled}
                  onClick={() => update('backgroundColor', swatch)}
                  style={{ backgroundColor: swatch }}
                  className={`h-6 w-6 rounded-md border ${
                    config.backgroundColor.toLowerCase() === swatch
                      ? 'border-indigo-400 ring-1 ring-indigo-400'
                      : 'border-zinc-700'
                  }`}
                />
              ))}
            </div>
          </div>
        )}

        {config.backgroundType === 'custom-image' && (
          <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/70 p-2.5">
            <input
              ref={bgFileInputRef}
              type="file"
              accept="image/*"
              onChange={handleCustomBgUpload}
              className="hidden"
            />
            <button
              type="button"
              disabled={disabled}
              onClick={() => bgFileInputRef.current?.click()}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-zinc-800 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
            >
              <Upload className="h-3.5 w-3.5" />
              Unggah Gambar Lokal
            </button>

            <div className="flex gap-1.5">
              <input
                type="url"
                value={urlInput}
                disabled={disabled}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="atau tempel URL gambar..."
                className="min-w-0 flex-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-[11px] text-zinc-200 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={disabled || !urlInput.trim()}
                onClick={handleApplyBgUrl}
                className="rounded-lg bg-indigo-500 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-indigo-400 disabled:opacity-40"
              >
                Pakai
              </button>
            </div>
          </div>
        )}

        {config.backgroundType === 'custom-video' && (
          <div className="space-y-2 rounded-xl border border-zinc-800 bg-zinc-950/70 p-2.5">
            <button
              type="button"
              disabled={disabled}
              onClick={() => bgVideoFileInputRef.current?.click()}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg bg-zinc-800 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-700"
            >
              <Film className="h-3.5 w-3.5 text-amber-400" />
              Unggah Video (.mp4 / .webm)
            </button>

            <div className="flex gap-1.5">
              <input
                type="url"
                value={videoUrlInput}
                disabled={disabled}
                onChange={(e) => setVideoUrlInput(e.target.value)}
                placeholder="atau tempel URL video..."
                className="min-w-0 flex-1 rounded-lg border border-zinc-800 bg-zinc-900 px-2 py-1.5 text-[11px] text-zinc-200 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={disabled || !videoUrlInput.trim()}
                onClick={handleApplyBgVideoUrl}
                className="rounded-lg bg-indigo-500 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-indigo-400 disabled:opacity-40"
              >
                Pakai
              </button>
            </div>

            {config.customBgVideoUrl && (
              <div className="flex items-center justify-between pt-1 text-[11px] text-emerald-300">
                <span>Video background aktif (loop)</span>
                <button
                  type="button"
                  disabled={disabled}
                  onClick={handleRemoveBgVideo}
                  className="inline-flex items-center gap-1 text-rose-400 hover:text-rose-300"
                >
                  <Trash2 className="h-3 w-3" />
                  Hapus Video
                </button>
              </div>
            )}
          </div>
        )}
      </section>
    </aside>
  );
}
