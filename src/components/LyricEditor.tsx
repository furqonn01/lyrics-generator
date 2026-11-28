import { useEffect, useRef, useState } from 'react';
import {
  Check,
  Clock,
  Download,
  Hand,
  Loader2,
  Plus,
  RotateCcw,
  Scissors,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import type { LrcLibTrack, LyricLine } from '../types';
import {
  formatLrcTime,
  normalizeLyricTimings,
  parseLrc,
  serializeLrc,
} from '../utils/lrcParser';

interface LyricEditorProps {
  lyrics: LyricLine[];
  plainLyrics: string | null;
  candidates: LrcLibTrack[];
  lyricsStatus: 'idle' | 'loading' | 'found' | 'plain-only' | 'not-found' | 'error';
  lyricsStatusMessage: string;
  currentTime: number;
  duration: number;
  cumulativeOffset: number;
  initialQuery: string;
  onUpdateLines: (lines: LyricLine[]) => void;
  onShiftOffset: (deltaSeconds: number) => void;
  onManualSearch: (query: string) => Promise<void>;
  onSelectCandidate: (candidate: LrcLibTrack) => void;
  onSeek: (time: number) => void;
  onCropFromTime?: (startTime: number) => void;
  onStartTapSyncPlayback: () => void;
  onPausePlayback: () => void;
  getAudioCurrentTime: () => number;
  disabled?: boolean;
}

export function LyricEditor({
  lyrics,
  plainLyrics,
  candidates,
  lyricsStatus,
  lyricsStatusMessage,
  currentTime,
  duration,
  cumulativeOffset,
  initialQuery,
  onUpdateLines,
  onShiftOffset,
  onManualSearch,
  onSelectCandidate,
  onSeek,
  onCropFromTime,
  onStartTapSyncPlayback,
  onPausePlayback,
  getAudioCurrentTime,
  disabled = false,
}: LyricEditorProps) {
  const [activeTab, setActiveTab] = useState<'editor' | 'tap-sync'>('editor');
  const [searchQuery, setSearchQuery] = useState(initialQuery);
  const [showCandidates, setShowCandidates] = useState(false);

  // Tap-Sync state
  const [rawTapText, setRawTapText] = useState('');
  const [tapLines, setTapLines] = useState<string[]>([]);
  const [tapTimestamps, setTapTimestamps] = useState<number[]>([]);
  const [isTapRecording, setIsTapRecording] = useState(false);

  const activeLineRef = useRef<HTMLDivElement | null>(null);
  const lrcFileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setSearchQuery(initialQuery);
  }, [initialQuery]);

  useEffect(() => {
    if (plainLyrics && !rawTapText.trim()) {
      setRawTapText(plainLyrics);
    } else if (lyrics.length > 0 && !rawTapText.trim()) {
      setRawTapText(lyrics.map((l) => l.text).join('\n'));
    }
  }, [plainLyrics, lyrics, rawTapText]);

  const activeIndex = lyrics.findIndex(
    (line) => currentTime >= line.startTime && currentTime < line.endTime
  );

  useEffect(() => {
    if (activeTab === 'editor' && activeLineRef.current) {
      activeLineRef.current.scrollIntoView({
        block: 'nearest',
        behavior: 'smooth',
      });
    }
  }, [activeIndex, activeTab]);

  // Spacebar handler for Tap-Sync mode
  useEffect(() => {
    if (!isTapRecording || activeTab !== 'tap-sync') return;

    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea') return;

      if (e.code === 'Space') {
        e.preventDefault();
        const t = Number(getAudioCurrentTime().toFixed(2));
        setTapTimestamps((prev) => {
          if (prev.length >= tapLines.length) return prev;
          const next = [...prev, t];
          if (next.length >= tapLines.length) {
            setIsTapRecording(false);
          }
          return next;
        });
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isTapRecording, activeTab, tapLines.length, getAudioCurrentTime]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    void onManualSearch(searchQuery);
  };

  const handleLineTextChange = (id: string, nextText: string) => {
    onUpdateLines(
      lyrics.map((line) => (line.id === id ? { ...line, text: nextText } : line))
    );
  };

  const handleLineStartChange = (id: string, nextStartRaw: string) => {
    const val = Number.parseFloat(nextStartRaw);
    if (Number.isNaN(val) || val < 0) return;
    const updated = lyrics.map((line) =>
      line.id === id
        ? {
            ...line,
            startTime: Number(val.toFixed(2)),
          }
        : line
    );
    onUpdateLines(normalizeLyricTimings(updated, duration));
  };

  const handleDeleteLine = (id: string) => {
    onUpdateLines(lyrics.filter((line) => line.id !== id));
  };

  const handleAddLine = () => {
    const last = lyrics[lyrics.length - 1];
    const startTime = last ? Number(last.endTime.toFixed(2)) : Number(currentTime.toFixed(2));
    const endTime = Number((startTime + 3).toFixed(2));
    onUpdateLines(
      normalizeLyricTimings(
        [
          ...lyrics,
          {
            id: `manual-${Date.now()}`,
            startTime,
            endTime,
            text: 'Baris lirik baru...',
          },
        ],
        duration
      )
    );
  };

  const handleImportLrcFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const text = await file.text();
    const parsed = parseLrc(text, duration);
    if (parsed.length > 0) {
      onUpdateLines(parsed);
    }
  };

  const handleDownloadLrc = () => {
    const content = serializeLrc(lyrics);
    const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'lyrics.lrc';
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  const handleStartTapSync = () => {
    const cleanedLines = rawTapText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (cleanedLines.length === 0) return;

    setTapLines(cleanedLines);
    setTapTimestamps([]);
    setIsTapRecording(true);
    onStartTapSyncPlayback();
  };

  const handleTapNow = () => {
    if (!isTapRecording) return;
    const t = Number(getAudioCurrentTime().toFixed(2));
    setTapTimestamps((prev) => {
      if (prev.length >= tapLines.length) return prev;
      const next = [...prev, t];
      if (next.length >= tapLines.length) {
        setIsTapRecording(false);
      }
      return next;
    });
  };

  const handleUndoTap = () => {
    setTapTimestamps((prev) => prev.slice(0, -1));
    if (!isTapRecording && tapTimestamps.length > 0) {
      setIsTapRecording(true);
    }
  };

  const handleApplyTapSync = () => {
    if (tapTimestamps.length === 0) return;
    setIsTapRecording(false);
    onPausePlayback();

    const generated: LyricLine[] = tapTimestamps.map((startTime, idx) => {
      const nextTime = tapTimestamps[idx + 1];
      const fallbackEnd =
        duration > startTime ? Math.min(duration, startTime + 4) : startTime + 4;
      const endTime = nextTime ? Math.max(startTime + 0.15, nextTime) : fallbackEnd;
      return {
        id: `tap-${idx}-${Math.round(startTime * 100)}`,
        startTime,
        endTime: Number(endTime.toFixed(2)),
        text: tapLines[idx] ?? '',
      };
    });

    onUpdateLines(generated);
    setActiveTab('editor');
  };

  const statusBadgeClass =
    lyricsStatus === 'found'
      ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
      : lyricsStatus === 'plain-only'
        ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
        : lyricsStatus === 'loading'
          ? 'bg-indigo-500/15 text-indigo-300 border-indigo-500/30'
          : 'bg-zinc-800 text-zinc-400 border-zinc-700';

  return (
    <aside className="flex h-full min-h-0 flex-col bg-zinc-900/50 lg:border-r lg:border-zinc-800/80">
      {/* Mode Switcher */}
      <div className="flex gap-1.5 border-b border-zinc-800/80 p-2">
        <button
          type="button"
          onClick={() => setActiveTab('editor')}
          className={`flex-1 rounded-lg px-3 py-2 text-xs font-semibold transition ${
            activeTab === 'editor'
              ? 'bg-indigo-500 text-white shadow-sm'
              : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
          }`}
        >
          Editor Lirik ({lyrics.length})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('tap-sync')}
          className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-2 text-xs font-semibold transition ${
            activeTab === 'tap-sync'
              ? 'bg-indigo-500 text-white shadow-sm'
              : 'text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200'
          }`}
        >
          <Hand className="h-3.5 w-3.5" />
          Tap-Sync Manual
        </button>
      </div>

      {activeTab === 'editor' ? (
        <>
          {/* Manual LRCLIB Search */}
          <div className="space-y-2.5 border-b border-zinc-800/80 p-3">
            <form onSubmit={handleSearchSubmit} className="flex gap-1.5">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-500" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Cari judul / artis di LRCLIB..."
                  disabled={disabled}
                  className="w-full rounded-lg border border-zinc-700/80 bg-zinc-950 py-1.5 pl-8 pr-2.5 text-base text-zinc-100 placeholder-zinc-500 focus:border-indigo-500 focus:outline-none lg:text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={disabled || lyricsStatus === 'loading'}
                className="rounded-lg bg-zinc-800 px-3 py-1.5 text-xs font-medium text-zinc-200 transition hover:bg-zinc-700 disabled:opacity-50"
              >
                {lyricsStatus === 'loading' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  'Cari'
                )}
              </button>
            </form>

            <div className="flex items-center justify-between gap-2">
              <span
                className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-[11px] font-medium ${statusBadgeClass}`}
              >
                {lyricsStatusMessage || 'Siap mencari lirik'}
              </span>

              {candidates.length > 1 && (
                <button
                  type="button"
                  onClick={() => setShowCandidates((v) => !v)}
                  className="text-[11px] font-medium text-indigo-400 hover:text-indigo-300"
                >
                  {showCandidates ? 'Tutup hasil' : `${candidates.length} versi`}
                </button>
              )}
            </div>

            {showCandidates && candidates.length > 0 && (
              <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-zinc-800 bg-zinc-950 p-1.5">
                {candidates.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onSelectCandidate(item);
                      setShowCandidates(false);
                    }}
                    className="flex w-full items-center justify-between rounded-md px-2 py-1.5 text-left text-xs hover:bg-zinc-800"
                  >
                    <div className="min-w-0 pr-2">
                      <p className="truncate font-medium text-zinc-200">{item.trackName}</p>
                      <p className="truncate text-[11px] text-zinc-400">{item.artistName}</p>
                    </div>
                    <span
                      className={`shrink-0 rounded px-1.5 py-0.5 text-[10px] ${
                        item.syncedLyrics
                          ? 'bg-emerald-500/15 text-emerald-300'
                          : 'bg-zinc-800 text-zinc-400'
                      }`}
                    >
                      {item.syncedLyrics ? 'Synced' : 'Plain'}
                    </span>
                  </button>
                ))}
              </div>
            )}

            {/* Global Sync Offset + LRC Import/Export */}
            <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
              <div className="flex items-center gap-1">
                <Clock className="h-3.5 w-3.5 text-zinc-400" />
                <span className="text-[11px] text-zinc-400">Offset:</span>
                <button
                  type="button"
                  disabled={disabled || lyrics.length === 0}
                  onClick={() => onShiftOffset(-0.5)}
                  className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px] text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
                >
                  -0.5s
                </button>
                <button
                  type="button"
                  disabled={disabled || lyrics.length === 0}
                  onClick={() => onShiftOffset(-0.1)}
                  className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px] text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
                >
                  -0.1s
                </button>
                <button
                  type="button"
                  disabled={disabled || lyrics.length === 0}
                  onClick={() => onShiftOffset(0.1)}
                  className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px] text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
                >
                  +0.1s
                </button>
                <button
                  type="button"
                  disabled={disabled || lyrics.length === 0}
                  onClick={() => onShiftOffset(0.5)}
                  className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[11px] text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
                >
                  +0.5s
                </button>
                <span className="ml-1 font-mono text-[11px] text-indigo-300">
                  {cumulativeOffset >= 0
                    ? `+${cumulativeOffset.toFixed(1)}s`
                    : `${cumulativeOffset.toFixed(1)}s`}
                </span>
              </div>

              <div className="flex items-center gap-1">
                <input
                  ref={lrcFileInputRef}
                  type="file"
                  accept=".lrc,.txt"
                  onChange={handleImportLrcFile}
                  className="hidden"
                />
                <button
                  type="button"
                  title="Import file .lrc"
                  onClick={() => lrcFileInputRef.current?.click()}
                  className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200"
                >
                  <Upload className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  title="Unduh .lrc"
                  disabled={lyrics.length === 0}
                  onClick={handleDownloadLrc}
                  className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-200 disabled:opacity-40"
                >
                  <Download className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          </div>

          {/* Lyric Lines List */}
          <div className="flex-1 space-y-1.5 overflow-y-auto p-3">
            {lyrics.length === 0 ? (
              <div className="flex h-full flex-col items-center justify-center rounded-xl border border-dashed border-zinc-800 p-6 text-center">
                <p className="text-sm font-medium text-zinc-300">
                  Belum ada lirik tersinkronisasi
                </p>
                <p className="mt-1 text-xs text-zinc-500">
                  Cari judul lagu di atas, impor file .lrc, atau gunakan tab Tap-Sync Manual.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveTab('tap-sync')}
                  className="mt-3 rounded-lg bg-indigo-500/15 px-3 py-1.5 text-xs font-medium text-indigo-300 ring-1 ring-indigo-500/30 hover:bg-indigo-500/25"
                >
                  Buka Tap-Sync Manual
                </button>
              </div>
            ) : (
              lyrics.map((line, index) => {
                const isActive = index === activeIndex;
                return (
                  <div
                    key={line.id}
                    ref={isActive ? activeLineRef : null}
                    className={`group flex items-center gap-1.5 rounded-xl border p-2 transition ${
                      isActive
                        ? 'border-indigo-500/60 bg-indigo-500/10'
                        : 'border-zinc-800/80 bg-zinc-950/60 hover:border-zinc-700'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => onSeek(line.startTime)}
                      title="Lompat ke timestamp ini"
                      className={`shrink-0 rounded-md px-1.5 py-1 font-mono text-[11px] transition ${
                        isActive
                          ? 'bg-indigo-500 text-white'
                          : 'bg-zinc-800 text-zinc-400 hover:bg-zinc-700 hover:text-zinc-200'
                      }`}
                    >
                      {formatLrcTime(line.startTime)}
                    </button>

                    <input
                      type="text"
                      value={line.text}
                      disabled={disabled}
                      onChange={(e) => handleLineTextChange(line.id, e.target.value)}
                      className="min-w-0 flex-1 bg-transparent text-base text-zinc-100 focus:outline-none lg:text-xs"
                    />

                    <input
                      type="number"
                      step="0.1"
                      min="0"
                      value={line.startTime}
                      disabled={disabled}
                      onChange={(e) => handleLineStartChange(line.id, e.target.value)}
                      title="Edit detik mulai"
                      className="w-14 shrink-0 rounded border border-zinc-800 bg-zinc-900 px-1 py-0.5 text-right font-mono text-sm text-zinc-400 focus:border-indigo-500 focus:text-zinc-100 focus:outline-none lg:w-12 lg:text-[11px]"
                    />

                    {onCropFromTime && (
                      <button
                        type="button"
                        disabled={disabled}
                        onClick={() => onCropFromTime(line.startTime)}
                        title="Mulai crop dari baris ini"
                        className="shrink-0 rounded p-1.5 text-zinc-500 opacity-100 transition hover:bg-amber-500/15 hover:text-amber-300 lg:p-1 lg:text-zinc-600 lg:opacity-0 lg:group-hover:opacity-100"
                      >
                        <Scissors className="h-3.5 w-3.5" />
                      </button>
                    )}

                    <button
                      type="button"
                      disabled={disabled}
                      onClick={() => handleDeleteLine(line.id)}
                      title="Hapus baris"
                      className="shrink-0 rounded p-1.5 text-zinc-500 opacity-100 transition hover:bg-rose-500/15 hover:text-rose-400 lg:p-1 lg:text-zinc-600 lg:opacity-0 lg:group-hover:opacity-100"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                );
              })
            )}
          </div>

          <div className="border-t border-zinc-800/80 p-2.5">
            <button
              type="button"
              disabled={disabled}
              onClick={handleAddLine}
              className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 py-1.5 text-xs font-medium text-zinc-300 transition hover:bg-zinc-800 hover:text-white disabled:opacity-50"
            >
              <Plus className="h-3.5 w-3.5" />
              Tambah Baris Lirik
            </button>
          </div>
        </>
      ) : (
        /* Tap-Sync Manual Mode */
        <div className="flex flex-1 flex-col gap-3 overflow-y-auto p-3">
          <div className="rounded-xl border border-indigo-500/20 bg-indigo-500/5 p-3 text-xs text-zinc-300">
            <p className="font-semibold text-indigo-300">Mode Tap-Sync Manual</p>
            <p className="mt-1 text-zinc-400">
              Tempel lirik biasa per baris, klik <strong>Mulai Tap-Sync</strong>, lalu tekan tombol{' '}
              <kbd className="rounded bg-zinc-800 px-1.5 py-0.5 font-mono text-[10px] text-zinc-200">
                Spasi
              </kbd>{' '}
              atau tombol Tap saat setiap baris mulai dinyanyikan.
            </p>
          </div>

          {!isTapRecording && tapTimestamps.length === 0 ? (
            <>
              <textarea
                value={rawTapText}
                onChange={(e) => setRawTapText(e.target.value)}
                rows={12}
                placeholder={'Tempel lirik di sini (satu baris per kalimat)...\nBaris pertama\nBaris kedua'}
                className="flex-1 resize-none rounded-xl border border-zinc-800 bg-zinc-950 p-3 text-xs leading-relaxed text-zinc-100 placeholder-zinc-600 focus:border-indigo-500 focus:outline-none"
              />
              <button
                type="button"
                disabled={disabled || !rawTapText.trim()}
                onClick={handleStartTapSync}
                className="rounded-xl bg-indigo-500 py-2.5 text-xs font-semibold text-white transition hover:bg-indigo-400 disabled:opacity-40"
              >
                Mulai Tap-Sync dari 00:00
              </button>
            </>
          ) : (
            <div className="flex flex-1 flex-col gap-3">
              <div className="flex items-center justify-between text-xs text-zinc-400">
                <span>
                  Progress: {tapTimestamps.length} / {tapLines.length} baris
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setIsTapRecording(false);
                    setTapTimestamps([]);
                    onPausePlayback();
                  }}
                  className="inline-flex items-center gap-1 text-zinc-400 hover:text-zinc-200"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                  Ulangi
                </button>
              </div>

              <div className="flex-1 space-y-1.5 overflow-y-auto rounded-xl border border-zinc-800 bg-zinc-950 p-2.5">
                {tapLines.map((line, idx) => {
                  const ts = tapTimestamps[idx];
                  const isNext = idx === tapTimestamps.length;
                  return (
                    <div
                      key={`${idx}-${line}`}
                      className={`flex items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-xs ${
                        isNext
                          ? 'bg-indigo-500/20 text-white ring-1 ring-indigo-500/50'
                          : ts !== undefined
                            ? 'bg-emerald-500/10 text-emerald-200'
                            : 'text-zinc-500'
                      }`}
                    >
                      <span className="truncate">{line}</span>
                      <span className="shrink-0 font-mono text-[11px]">
                        {ts !== undefined ? formatLrcTime(ts) : isNext ? 'MENUNGGU...' : '--:--'}
                      </span>
                    </div>
                  );
                })}
              </div>

              <div className="flex gap-2">
                <button
                  type="button"
                  disabled={tapTimestamps.length === 0}
                  onClick={handleUndoTap}
                  className="rounded-xl border border-zinc-700 bg-zinc-800 px-3 py-2.5 text-xs font-medium text-zinc-200 hover:bg-zinc-700 disabled:opacity-40"
                >
                  Undo
                </button>
                <button
                  type="button"
                  disabled={!isTapRecording || tapTimestamps.length >= tapLines.length}
                  onClick={handleTapNow}
                  className="flex-1 rounded-xl bg-indigo-500 py-2.5 text-xs font-bold text-white shadow-lg shadow-indigo-500/20 hover:bg-indigo-400 disabled:opacity-40"
                >
                  TAP BARIS BERIKUTNYA (SPASI)
                </button>
              </div>

              <button
                type="button"
                disabled={tapTimestamps.length === 0}
                onClick={handleApplyTapSync}
                className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-40"
              >
                <Check className="h-4 w-4" />
                Simpan & Terapkan ({tapTimestamps.length} baris)
              </button>
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
