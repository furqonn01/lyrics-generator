import { useCallback, useEffect, useRef, useState } from 'react';
import { Eye, FolderOpen, ListMusic, Music2, Sliders } from 'lucide-react';
import { AudioPlayerBar } from './components/AudioPlayerBar';
import { AudioUploader } from './components/AudioUploader';
import { LyricCanvas } from './components/LyricCanvas';
import { LyricEditor } from './components/LyricEditor';
import { StyleCustomizer } from './components/StyleCustomizer';
import { createDemoTrack } from './services/demoService';
import { exportLyricVideo } from './services/exportService';
import { fetchLyricsAuto, searchLyricsManual } from './services/lyricsService';
import { extractAudioMetadata } from './services/metadataService';
import type {
  BgVideoCropConfig,
  CropConfig,
  ExportProgress,
  LrcLibTrack,
  LyricLine,
  TrackMetadata,
  VideoStyleConfig,
} from './types';
import {
  applyGlobalCropLength,
  clampBgVideoCrop,
  clampCropConfig,
  DEFAULT_BG_VIDEO_CROP,
  detectBestCropRange,
  loadGlobalCropLength,
  saveGlobalCropLength,
} from './utils/cropHelper';
import { applySyncOffset, parseLrc } from './utils/lrcParser';
import { detectVideoFps, resolveExportFps } from './utils/videoFpsDetector';

const DEFAULT_STYLE: VideoStyleConfig = {
  template: 'classic',
  showTrackHeader: true,
  aspectRatio: '9:16',
  exportFps: 'auto',
  exportResolution: '720p',
  fontFamily: 'Poppins',
  fontSize: 60,
  textColor: '#ffffff',
  highlightColor: '#ffffff',
  backgroundType: 'cover-blur',
  backgroundColor: '#0f172a',
  customBgUrl: null,
  customBgVideoUrl: null,
  animationStyle: 'slide-up',
};

export function App() {
  const [track, setTrack] = useState<TrackMetadata | null>(null);
  const [lyrics, setLyrics] = useState<LyricLine[]>([]);
  const [plainLyrics, setPlainLyrics] = useState<string | null>(null);
  const [matchedTrack, setMatchedTrack] = useState<LrcLibTrack | null>(null);
  const [candidates, setCandidates] = useState<LrcLibTrack[]>([]);
  const [lyricsStatus, setLyricsStatus] = useState<
    'idle' | 'loading' | 'found' | 'plain-only' | 'not-found' | 'error'
  >('idle');
  const [lyricsStatusMessage, setLyricsStatusMessage] = useState('');
  const [cumulativeOffset, setCumulativeOffset] = useState(0);

  const [styleConfig, setStyleConfig] = useState<VideoStyleConfig>(DEFAULT_STYLE);
  const [mobileTab, setMobileTab] = useState<'preview' | 'lyrics' | 'style'>('preview');
  const [cropConfig, setCropConfig] = useState<CropConfig>(() => ({
    enabled: false,
    clipLength: loadGlobalCropLength(),
    startTime: 0,
    endTime: 0,
  }));
  const [autoCropMessage, setAutoCropMessage] = useState<string | null>(null);
  const [bgVideoDuration, setBgVideoDuration] = useState(0);
  const [bgVideoCrop, setBgVideoCrop] = useState<BgVideoCropConfig>(DEFAULT_BG_VIDEO_CROP);
  const [detectedBgVideoFps, setDetectedBgVideoFps] = useState<number | null>(null);
  const [isDetectingBgFps, setIsDetectingBgFps] = useState(false);

  const [isLoadingAudio, setIsLoadingAudio] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [isMuted, setIsMuted] = useState(false);

  const [exportProgress, setExportProgress] = useState<ExportProgress>({
    status: 'idle',
    percent: 0,
    message: '',
  });

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const bgVideoRef = useRef<HTMLVideoElement | null>(null);
  const renderFrameRef = useRef<(() => void) | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const isExportingRef = useRef(false);
  const prevUrlsRef = useRef<{
    audio?: string;
    cover?: string | null;
    customBg?: string | null;
    customBgVideo?: string | null;
  }>({});

  // Revoke previous blob URLs cleanly
  const revokeTrackUrls = useCallback((nextAudio?: string, nextCover?: string | null) => {
    const prev = prevUrlsRef.current;
    if (prev.audio && prev.audio !== nextAudio && prev.audio.startsWith('blob:')) {
      URL.revokeObjectURL(prev.audio);
    }
    if (prev.cover && prev.cover !== nextCover && prev.cover.startsWith('blob:')) {
      URL.revokeObjectURL(prev.cover);
    }
    prevUrlsRef.current.audio = nextAudio;
    prevUrlsRef.current.cover = nextCover;
  }, []);

  useEffect(() => {
    const prevBg = prevUrlsRef.current.customBg;
    if (prevBg && prevBg !== styleConfig.customBgUrl && prevBg.startsWith('blob:')) {
      URL.revokeObjectURL(prevBg);
    }
    prevUrlsRef.current.customBg = styleConfig.customBgUrl;
  }, [styleConfig.customBgUrl]);

  useEffect(() => {
    const prevVid = prevUrlsRef.current.customBgVideo;
    if (
      prevVid &&
      prevVid !== styleConfig.customBgVideoUrl &&
      prevVid.startsWith('blob:')
    ) {
      URL.revokeObjectURL(prevVid);
    }
    if (prevVid !== styleConfig.customBgVideoUrl) {
      setBgVideoDuration(0);
      setBgVideoCrop(DEFAULT_BG_VIDEO_CROP);
    }
    prevUrlsRef.current.customBgVideo = styleConfig.customBgVideoUrl;
  }, [styleConfig.customBgVideoUrl]);

  // Detect native FPS of custom background video when loaded
  useEffect(() => {
    const url = styleConfig.customBgVideoUrl;
    if (!url) {
      setDetectedBgVideoFps(null);
      setIsDetectingBgFps(false);
      return;
    }

    let cancelled = false;
    setIsDetectingBgFps(true);
    void detectVideoFps(url).then((fps) => {
      if (!cancelled) {
        setDetectedBgVideoFps(fps);
        setIsDetectingBgFps(false);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [styleConfig.customBgVideoUrl]);

  const resolvedFpsInfo = resolveExportFps(
    styleConfig.exportFps,
    styleConfig.backgroundType,
    detectedBgVideoFps
  );

  useEffect(() => {
    return () => {
      revokeTrackUrls(undefined, undefined);
      if (prevUrlsRef.current.customBg?.startsWith('blob:')) {
        URL.revokeObjectURL(prevUrlsRef.current.customBg);
      }
      if (prevUrlsRef.current.customBgVideo?.startsWith('blob:')) {
        URL.revokeObjectURL(prevUrlsRef.current.customBgVideo);
      }
    };
  }, [revokeTrackUrls]);

  // Sync audio element volume & mute
  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.volume = volume;
    audio.muted = isMuted;
  }, [volume, isMuted, track?.audioUrl]);

  const isExporting =
    exportProgress.status === 'preparing' ||
    exportProgress.status === 'recording' ||
    exportProgress.status === 'finalizing';

  const handleTogglePlay = useCallback(() => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) {
      if (
        cropConfig.enabled &&
        (audio.currentTime < cropConfig.startTime ||
          audio.currentTime >= cropConfig.endTime - 0.05)
      ) {
        audio.currentTime = cropConfig.startTime;
        setCurrentTime(cropConfig.startTime);
      }
      void audio.play();
    } else {
      audio.pause();
    }
  }, [cropConfig.enabled, cropConfig.endTime, cropConfig.startTime]);

  const handleSeek = useCallback(
    (time: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      audio.currentTime = Math.max(0, Math.min(time, duration || audio.duration || time));
      setCurrentTime(audio.currentTime);
    },
    [duration]
  );

  // Desktop keyboard shortcuts (Space = Play/Pause, Left/Right = Seek -5s/+5s)
  useEffect(() => {
    if (!track || isExporting) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || target?.isContentEditable) {
        return;
      }

      if (e.code === 'Space') {
        e.preventDefault();
        handleTogglePlay();
      } else if (e.code === 'ArrowLeft') {
        e.preventDefault();
        handleSeek((audioRef.current?.currentTime ?? 0) - 5);
      } else if (e.code === 'ArrowRight') {
        e.preventDefault();
        handleSeek((audioRef.current?.currentTime ?? 0) + 5);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [track, isExporting, handleTogglePlay, handleSeek]);

  const handleFileSelected = async (file: File) => {
    setIsLoadingAudio(true);
    setUploadError(null);
    setIsPlaying(false);
    setMobileTab('preview');

    try {
      const meta = await extractAudioMetadata(file);
      revokeTrackUrls(meta.audioUrl, meta.coverUrl);

      setTrack(meta);
      setDuration(meta.duration);
      setCurrentTime(0);
      setCumulativeOffset(0);
      setLyrics([]);
      setPlainLyrics(null);
      setMatchedTrack(null);
      setCandidates([]);
      setAutoCropMessage(null);
      setCropConfig((prev) =>
        applyGlobalCropLength({ ...prev, startTime: 0 }, prev.clipLength, meta.duration)
      );
      setExportProgress({ status: 'idle', percent: 0, message: '' });

      setLyricsStatus('loading');
      setLyricsStatusMessage('Mencari lirik di LRCLIB...');

      try {
        const result = await fetchLyricsAuto(meta.artist, meta.title, meta.duration);
        setCandidates(result.candidates);
        setMatchedTrack(result.matchedTrack);
        setPlainLyrics(result.plainLyrics);

        if (result.lines.length > 0) {
          setLyrics(result.lines);
          setLyricsStatus('found');
          setLyricsStatusMessage(
            result.source === 'exact'
              ? 'Lirik cocok otomatis (LRCLIB)'
              : 'Lirik ditemukan via pencarian'
          );
        } else if (result.plainLyrics) {
          setLyricsStatus('plain-only');
          setLyricsStatusMessage('Hanya lirik biasa — gunakan Tap-Sync');
        } else {
          setLyricsStatus('not-found');
          setLyricsStatusMessage('Lirik tidak ditemukan di LRCLIB');
        }
      } catch (err) {
        console.warn('LRCLIB fetch error:', err);
        setLyricsStatus('error');
        setLyricsStatusMessage('Gagal menghubungi LRCLIB');
      }
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Gagal memuat file audio.'
      );
    } finally {
      setIsLoadingAudio(false);
    }
  };

  const handleLoadDemo = () => {
    const demo = createDemoTrack();
    revokeTrackUrls(demo.track.audioUrl, demo.track.coverUrl);
    setUploadError(null);
    setMobileTab('preview');
    setTrack(demo.track);
    setDuration(demo.track.duration);
    setCurrentTime(0);
    setIsPlaying(false);
    setCumulativeOffset(0);
    setLyrics(demo.lyrics);
    setPlainLyrics(demo.plainLyrics);
    setMatchedTrack(null);
    setCandidates([]);
    setAutoCropMessage(null);
    setCropConfig((prev) =>
      applyGlobalCropLength({ ...prev, startTime: 0 }, prev.clipLength, demo.track.duration)
    );
    setLyricsStatus('found');
    setLyricsStatusMessage('Sample Demo siap diputar');
    setExportProgress({ status: 'idle', percent: 0, message: '' });
  };

  const handleResetTrack = () => {
    if (isExporting) return;
    audioRef.current?.pause();
    revokeTrackUrls(undefined, undefined);
    setTrack(null);
    setLyrics([]);
    setPlainLyrics(null);
    setMatchedTrack(null);
    setCandidates([]);
    setIsPlaying(false);
    setCurrentTime(0);
    setDuration(0);
    setAutoCropMessage(null);
    setCropConfig((prev) => ({ ...prev, enabled: false, startTime: 0, endTime: 0 }));
    setExportProgress({ status: 'idle', percent: 0, message: '' });
  };

  const handleUpdateTrackMeta = (
    patch: Partial<Pick<TrackMetadata, 'title' | 'artist' | 'coverUrl'>>
  ) => {
    setTrack((prev) => {
      if (!prev) return prev;
      if (
        patch.coverUrl !== undefined &&
        prev.coverUrl &&
        prev.coverUrl !== patch.coverUrl &&
        prev.coverUrl.startsWith('blob:')
      ) {
        URL.revokeObjectURL(prev.coverUrl);
      }
      const next = { ...prev, ...patch };
      prevUrlsRef.current.cover = next.coverUrl;
      return next;
    });
  };

  const handleApplyLrcMeta = () => {
    if (!matchedTrack) return;
    handleUpdateTrackMeta({
      title: matchedTrack.trackName,
      artist: matchedTrack.artistName,
    });
  };

  const handleResetStyle = () => {
    setStyleConfig((prev) => ({
      ...DEFAULT_STYLE,
      aspectRatio: prev.aspectRatio,
      exportFps: prev.exportFps,
      exportResolution: prev.exportResolution,
    }));
  };

  const handleManualSearch = async (query: string) => {
    setLyricsStatus('loading');
    setLyricsStatusMessage('Mencari di LRCLIB...');
    try {
      const result = await searchLyricsManual(query, duration || track?.duration);
      setCandidates(result.candidates);
      setMatchedTrack(result.matchedTrack);
      setPlainLyrics(result.plainLyrics);
      setCumulativeOffset(0);

      if (result.lines.length > 0) {
        setLyrics(result.lines);
        setLyricsStatus('found');
        setLyricsStatusMessage(
          `Ditemukan ${result.lines.length} baris (${result.matchedTrack?.trackName ?? 'LRCLIB'})`
        );
      } else if (result.plainLyrics) {
        setLyrics([]);
        setLyricsStatus('plain-only');
        setLyricsStatusMessage('Hanya lirik biasa — gunakan Tap-Sync');
      } else {
        setLyrics([]);
        setLyricsStatus('not-found');
        setLyricsStatusMessage('Tidak ada hasil di LRCLIB');
      }
    } catch {
      setLyricsStatus('error');
      setLyricsStatusMessage('Gagal mencari di LRCLIB');
    }
  };

  const handleSelectCandidate = (candidate: LrcLibTrack) => {
    setCumulativeOffset(0);
    setMatchedTrack(candidate);
    setPlainLyrics(candidate.plainLyrics ?? null);
    if (candidate.syncedLyrics) {
      const parsed = parseLrc(candidate.syncedLyrics, duration || candidate.duration);
      setLyrics(parsed);
      setLyricsStatus('found');
      setLyricsStatusMessage(`Dipilih: ${candidate.trackName}`);
    } else if (candidate.plainLyrics) {
      setLyrics([]);
      setLyricsStatus('plain-only');
      setLyricsStatusMessage('Versi ini hanya punya lirik biasa');
    }
  };

  const handleShiftOffset = (deltaSeconds: number) => {
    setLyrics((prev) => applySyncOffset(prev, deltaSeconds, duration || track?.duration));
    setCumulativeOffset((prev) => Number((prev + deltaSeconds).toFixed(2)));
  };

  const handleToggleCrop = (enabled: boolean) => {
    setAutoCropMessage(null);
    setCropConfig((prev) =>
      clampCropConfig(
        {
          ...prev,
          enabled,
          endTime:
            enabled && prev.endTime <= prev.startTime
              ? Math.min(duration, prev.startTime + prev.clipLength)
              : prev.endTime,
        },
        duration
      )
    );
  };

  const handleChangeGlobalCropLength = (seconds: number) => {
    saveGlobalCropLength(seconds);
    setAutoCropMessage(null);
    setCropConfig((prev) => applyGlobalCropLength(prev, seconds, duration));
  };

  const handleChangeCropRange = (start: number, end: number) => {
    setAutoCropMessage(null);
    setCropConfig((prev) =>
      clampCropConfig({ ...prev, enabled: true, startTime: start, endTime: end }, duration)
    );
  };

  const handleAutoCrop = () => {
    const best = detectBestCropRange(lyrics, duration, cropConfig.clipLength);
    setCropConfig((prev) =>
      clampCropConfig(
        {
          ...prev,
          enabled: true,
          startTime: best.startTime,
          endTime: best.endTime,
        },
        duration
      )
    );
    setAutoCropMessage(best.reason);
    handleSeek(best.startTime);
  };

  const handleCropFromTime = (lineStart: number) => {
    const targetStart = Math.max(0, lineStart - 0.25);
    const next = applyGlobalCropLength(
      { ...cropConfig, enabled: true, startTime: targetStart },
      cropConfig.clipLength,
      duration
    );
    setCropConfig(next);
    setAutoCropMessage('Crop dimulai dari baris lirik terpilih');
    handleSeek(next.startTime);
  };

  const handleSetCropStartFromCurrent = () => {
    handleCropFromTime(currentTime);
  };

  const handleBgVideoDurationChange = useCallback((d: number) => {
    setBgVideoDuration(d);
    setBgVideoCrop((prev) =>
      clampBgVideoCrop(
        {
          ...prev,
          endTime: prev.endTime > 0 ? prev.endTime : d,
        },
        d
      )
    );
  }, []);

  const handleChangeBgVideoCrop = (next: BgVideoCropConfig) => {
    setBgVideoCrop(clampBgVideoCrop(next, bgVideoDuration));
  };

  const handleUploadBgVideoFromCrop = (file: File) => {
    const blobUrl = URL.createObjectURL(file);
    setStyleConfig((prev) => ({
      ...prev,
      backgroundType: 'custom-video',
      customBgVideoUrl: blobUrl,
    }));
  };

  const handleResetBgVideoCrop = () => {
    setBgVideoCrop(
      clampBgVideoCrop(
        {
          ...DEFAULT_BG_VIDEO_CROP,
          endTime: bgVideoDuration,
        },
        bgVideoDuration
      )
    );
  };

  const handleRestart = () => {
    handleSeek(cropConfig.enabled ? cropConfig.startTime : 0);
  };

  const handleStartTapSyncPlayback = () => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = 0;
    setCurrentTime(0);
    void audio.play();
  };

  const handlePausePlayback = () => {
    audioRef.current?.pause();
  };

  const handleExportVideo = async () => {
    const canvas = canvasRef.current;
    const audio = audioRef.current;
    if (!canvas || !audio || !track) return;

    const controller = new AbortController();
    exportAbortRef.current = controller;
    isExportingRef.current = true;

    const baseName = track.artist
      ? `${track.artist} - ${track.title} (Lyric Video)`
      : `${track.title} (Lyric Video)`;
    const filename = cropConfig.enabled
      ? `${baseName} [${Math.round(cropConfig.endTime - cropConfig.startTime)}s]`
      : baseName;

    try {
      await exportLyricVideo({
        canvas,
        audioElement: audio,
        bgVideoElement: bgVideoRef.current,
        onRenderFrame: () => renderFrameRef.current?.(),
        filename,
        fps: resolvedFpsInfo.fps,
        startTime: cropConfig.enabled ? cropConfig.startTime : 0,
        endTime: cropConfig.enabled ? cropConfig.endTime : undefined,
        onProgress: setExportProgress,
        signal: controller.signal,
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return;
      }
      setExportProgress({
        status: 'error',
        percent: 0,
        message: err instanceof Error ? err.message : 'Export gagal.',
      });
    } finally {
      isExportingRef.current = false;
      exportAbortRef.current = null;
      if (audioRef.current) {
        setCurrentTime(audioRef.current.currentTime);
      }
    }
  };

  const handleCancelExport = () => {
    exportAbortRef.current?.abort();
  };

  return (
    <div className="flex h-dvh flex-col overflow-hidden bg-zinc-950 text-zinc-100">
      {/* Top Navbar */}
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-zinc-800/80 bg-zinc-900/70 px-3 sm:h-13 sm:px-4">
        <div className="flex min-w-0 items-center gap-2 sm:gap-2.5">
          <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-indigo-500/20 text-indigo-400">
            <Music2 className="h-4 w-4" />
          </div>
          <span className="truncate text-xs font-bold tracking-tight text-zinc-100 sm:text-sm">
            {track ? (
              <>
                <span className="sm:hidden">
                  {track.title || 'Lyric Studio'}
                </span>
                <span className="hidden sm:inline">Auto Lyric Video Generator</span>
              </>
            ) : (
              'Auto Lyric Video Generator'
            )}
          </span>
          {track && (
            <span className="hidden truncate rounded-md bg-zinc-800/90 px-2.5 py-0.5 text-xs text-zinc-300 md:inline-block">
              {track.artist ? `${track.artist} — ${track.title}` : track.title}
            </span>
          )}
        </div>

        {track && (
          <button
            type="button"
            disabled={isExporting}
            onClick={handleResetTrack}
            className="inline-flex shrink-0 items-center gap-1.5 rounded-lg border border-zinc-700/80 bg-zinc-800/70 px-2.5 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-800 hover:text-white disabled:opacity-40 sm:px-3"
          >
            <FolderOpen className="h-3.5 w-3.5" />
            <span>Ganti Audio</span>
          </button>
        )}
      </header>

      {/* Main Content */}
      {!track ? (
        <AudioUploader
          onFileSelected={handleFileSelected}
          onLoadDemo={handleLoadDemo}
          isLoading={isLoadingAudio}
          errorMessage={uploadError}
        />
      ) : (
        <>
          <audio
            ref={audioRef}
            src={track.audioUrl}
            onPlay={() => setIsPlaying(true)}
            onPause={() => setIsPlaying(false)}
            onEnded={() => setIsPlaying(false)}
            onTimeUpdate={(e) => {
              if (isExportingRef.current) return;
              const t = e.currentTarget.currentTime;
              setCurrentTime(t);
              if (
                cropConfig.enabled &&
                !e.currentTarget.paused &&
                cropConfig.endTime > cropConfig.startTime &&
                t >= cropConfig.endTime
              ) {
                e.currentTarget.pause();
                setCurrentTime(cropConfig.endTime);
              }
            }}
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration;
              if (Number.isFinite(d) && d > 0) {
                setDuration(d);
                setCropConfig((prev) =>
                  clampCropConfig(
                    {
                      ...prev,
                      endTime:
                        prev.endTime > 0
                          ? prev.endTime
                          : Math.min(d, prev.startTime + prev.clipLength),
                    },
                    d
                  )
                );
              }
            }}
            className="hidden"
          />

          <main className="flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[330px_1fr_320px]">
            {/* Canvas Panel (mounted once; full height on Preview tab, compact 34dvh when editing on mobile) */}
            <div
              className={`order-1 min-h-0 lg:order-2 lg:flex lg:h-full ${
                mobileTab === 'preview' ? 'flex flex-1' : 'h-[34dvh] shrink-0'
              }`}
            >
              <LyricCanvas
                audioRef={audioRef}
                canvasRef={canvasRef}
                bgVideoRef={bgVideoRef}
                renderFrameRef={renderFrameRef}
                lyrics={lyrics}
                track={track}
                styleConfig={styleConfig}
                cropConfig={cropConfig}
                bgVideoCrop={bgVideoCrop}
                resolvedFps={resolvedFpsInfo.fps}
                isExporting={isExporting}
                onTogglePlay={handleTogglePlay}
                onBgVideoDurationChange={handleBgVideoDurationChange}
              />
            </div>

            {/* CapCut-style Mobile Tab Bar */}
            <div className="order-2 grid shrink-0 grid-cols-3 gap-1 border-y border-zinc-800/80 bg-zinc-900/90 p-1.5 lg:hidden">
              <button
                type="button"
                onClick={() => setMobileTab('preview')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                  mobileTab === 'preview'
                    ? 'bg-indigo-500 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Eye className="h-3.5 w-3.5" />
                Preview
              </button>
              <button
                type="button"
                onClick={() => setMobileTab('lyrics')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                  mobileTab === 'lyrics'
                    ? 'bg-indigo-500 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <ListMusic className="h-3.5 w-3.5" />
                Lirik ({lyrics.length})
              </button>
              <button
                type="button"
                onClick={() => setMobileTab('style')}
                className={`inline-flex items-center justify-center gap-1.5 rounded-lg py-2 text-xs font-semibold transition ${
                  mobileTab === 'style'
                    ? 'bg-indigo-500 text-white shadow-sm'
                    : 'text-zinc-400 hover:text-zinc-200'
                }`}
              >
                <Sliders className="h-3.5 w-3.5" />
                Gaya & Info
              </button>
            </div>

            {/* Left Panel: Lyric Editor */}
            <div
              className={`order-3 min-h-0 flex-1 lg:order-1 lg:flex lg:flex-col ${
                mobileTab === 'lyrics' ? 'flex flex-col' : 'hidden'
              }`}
            >
              <LyricEditor
                lyrics={lyrics}
                plainLyrics={plainLyrics}
                candidates={candidates}
                lyricsStatus={lyricsStatus}
                lyricsStatusMessage={lyricsStatusMessage}
                currentTime={currentTime}
                duration={duration}
                cumulativeOffset={cumulativeOffset}
                initialQuery={[track.artist, track.title].filter(Boolean).join(' ')}
                onUpdateLines={setLyrics}
                onShiftOffset={handleShiftOffset}
                onManualSearch={handleManualSearch}
                onSelectCandidate={handleSelectCandidate}
                onSeek={handleSeek}
                onCropFromTime={handleCropFromTime}
                onStartTapSyncPlayback={handleStartTapSyncPlayback}
                onPausePlayback={handlePausePlayback}
                getAudioCurrentTime={() => audioRef.current?.currentTime ?? 0}
                disabled={isExporting}
              />
            </div>

            {/* Right Panel: Style Customizer */}
            <div
              className={`order-4 min-h-0 flex-1 lg:order-3 lg:flex lg:flex-col ${
                mobileTab === 'style' ? 'flex flex-col' : 'hidden'
              }`}
            >
              <StyleCustomizer
                config={styleConfig}
                track={track}
                matchedLrcTrack={matchedTrack}
                resolvedFpsInfo={resolvedFpsInfo}
                isDetectingBgFps={isDetectingBgFps}
                onChange={setStyleConfig}
                onUpdateTrackMeta={handleUpdateTrackMeta}
                onApplyLrcMeta={handleApplyLrcMeta}
                onResetStyle={handleResetStyle}
                disabled={isExporting}
              />
            </div>
          </main>

          <AudioPlayerBar
            isPlaying={isPlaying}
            currentTime={currentTime}
            duration={duration}
            volume={volume}
            isMuted={isMuted}
            exportProgress={exportProgress}
            cropConfig={cropConfig}
            autoCropMessage={autoCropMessage}
            hasBgVideo={Boolean(styleConfig.customBgVideoUrl)}
            bgVideoDuration={bgVideoDuration}
            bgVideoCrop={bgVideoCrop}
            exportFps={styleConfig.exportFps}
            resolvedFps={resolvedFpsInfo.fps}
            exportResolution={styleConfig.exportResolution}
            onTogglePlay={handleTogglePlay}
            onRestart={handleRestart}
            onSeek={handleSeek}
            onVolumeChange={(v) => {
              setVolume(v);
              if (v > 0 && isMuted) setIsMuted(false);
            }}
            onToggleMute={() => setIsMuted((m) => !m)}
            onExportVideo={handleExportVideo}
            onCancelExport={handleCancelExport}
            onToggleCrop={handleToggleCrop}
            onChangeGlobalCropLength={handleChangeGlobalCropLength}
            onChangeCropRange={handleChangeCropRange}
            onAutoCrop={handleAutoCrop}
            onSetCropStartFromCurrent={handleSetCropStartFromCurrent}
            onChangeBgVideoCrop={handleChangeBgVideoCrop}
            onUploadBgVideo={handleUploadBgVideoFromCrop}
            onResetBgVideoCrop={handleResetBgVideoCrop}
            onChangeExportFps={(fps) =>
              setStyleConfig((prev) => ({ ...prev, exportFps: fps }))
            }
            onChangeExportResolution={(res) =>
              setStyleConfig((prev) => ({ ...prev, exportResolution: res }))
            }
          />
        </>
      )}
    </div>
  );
}

export default App;
