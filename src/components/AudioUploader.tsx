import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Disc3, FileAudio, Loader2, Sparkles, Upload } from 'lucide-react';

interface AudioUploaderProps {
  onFileSelected: (file: File) => Promise<void> | void;
  onLoadDemo: () => void;
  isLoading: boolean;
  errorMessage: string | null;
}

export function AudioUploader({
  onFileSelected,
  onLoadDemo,
  isLoading,
  errorMessage,
}: AudioUploaderProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  const handleFile = (file: File | undefined) => {
    if (!file) return;
    const isAudio =
      file.type.startsWith('audio/') ||
      /\.(mp3|wav|m4a|ogg|flac|aac)$/i.test(file.name);

    if (!isAudio) {
      setLocalError('Format file tidak didukung. Pilih file audio seperti .mp3, .wav, atau .m4a.');
      return;
    }

    setLocalError(null);
    void onFileSelected(file);
  };

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isLoading) {
      setIsDragging(true);
    }
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    if (isLoading) return;
    handleFile(e.dataTransfer.files?.[0]);
  };

  const handleInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    handleFile(e.target.files?.[0]);
    e.target.value = '';
  };

  const displayError = localError || errorMessage;

  return (
    <div className="flex flex-1 flex-col items-center justify-start overflow-y-auto p-4 sm:justify-center sm:p-6">
      <div className="my-auto w-full max-w-xl py-2">
        <div className="mb-6 text-center sm:mb-8">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-indigo-500/15 ring-1 ring-indigo-500/30 sm:mb-4 sm:h-14 sm:w-14">
            <Disc3 className="h-6 w-6 text-indigo-400 sm:h-7 sm:w-7" />
          </div>
          <h1 className="text-xl font-bold tracking-tight text-zinc-100 sm:text-3xl">
            Auto Lyric Video Generator
          </h1>
          <p className="mt-2 text-sm text-zinc-400">
            Unggah file MP3 untuk membaca tag ID3, mengambil lirik tersinkronisasi dari LRCLIB,
            dan merender video lirik 9:16 atau 16:9 langsung di browser Anda.
          </p>
        </div>

        <div
          role="button"
          tabIndex={0}
          onClick={() => !isLoading && inputRef.current?.click()}
          onKeyDown={(e) => {
            if ((e.key === 'Enter' || e.key === ' ') && !isLoading) {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`group relative flex cursor-pointer flex-col items-center justify-center rounded-2xl border-2 border-dashed p-10 text-center transition-all ${
            isDragging
              ? 'border-indigo-400 bg-indigo-500/10 scale-[1.01]'
              : 'border-zinc-700/80 bg-zinc-900/60 hover:border-indigo-500/60 hover:bg-zinc-900'
          } ${isLoading ? 'pointer-events-none opacity-75' : ''}`}
        >
          <input
            ref={inputRef}
            type="file"
            accept=".mp3,audio/*"
            onChange={handleInputChange}
            className="hidden"
          />

          {isLoading ? (
            <>
              <Loader2 className="mb-4 h-10 w-10 animate-spin text-indigo-400" />
              <p className="text-base font-medium text-zinc-200">
                Membaca metadata audio & mencari lirik...
              </p>
              <p className="mt-1 text-xs text-zinc-400">
                Semua proses ekstraksi berjalan lokal di browser Anda
              </p>
            </>
          ) : (
            <>
              <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-zinc-800 text-zinc-300 transition-colors group-hover:bg-indigo-500/20 group-hover:text-indigo-300">
                <Upload className="h-6 w-6" />
              </div>
              <p className="text-base font-semibold text-zinc-100">
                Seret & lepas file MP3 di sini
              </p>
              <p className="mt-1 text-sm text-zinc-400">
                atau <span className="font-medium text-indigo-400 underline underline-offset-2">klik untuk memilih file</span> dari perangkat Anda
              </p>
              <div className="mt-4 flex items-center gap-2 rounded-full bg-zinc-800/80 px-3 py-1 text-xs text-zinc-400">
                <FileAudio className="h-3.5 w-3.5 text-zinc-400" />
                <span>Mendukung .mp3, .wav, .m4a, .ogg, .flac</span>
              </div>
            </>
          )}
        </div>

        {displayError && (
          <div className="mt-4 rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">
            {displayError}
          </div>
        )}

        <div className="mt-6 flex flex-col items-center gap-3">
          <div className="flex w-full items-center gap-3 text-xs text-zinc-500">
            <div className="h-px flex-1 bg-zinc-800" />
            <span>atau coba langsung tanpa file</span>
            <div className="h-px flex-1 bg-zinc-800" />
          </div>

          <button
            type="button"
            disabled={isLoading}
            onClick={onLoadDemo}
            className="inline-flex items-center gap-2 rounded-xl border border-zinc-700 bg-zinc-900 px-4 py-2.5 text-sm font-medium text-zinc-200 transition hover:border-indigo-500/50 hover:bg-zinc-800 hover:text-white disabled:opacity-50"
          >
            <Sparkles className="h-4 w-4 text-indigo-400" />
            Coba Sample Demo (12 detik)
          </button>
        </div>
      </div>
    </div>
  );
}
