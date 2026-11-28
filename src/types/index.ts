export interface LyricLine {
  id: string;
  startTime: number; // dalam detik (contoh: 14.52)
  endTime: number; // dalam detik
  text: string;
}

export interface TrackMetadata {
  title: string;
  artist: string;
  duration: number;
  coverUrl: string | null;
  audioUrl: string;
}

export type VideoTemplateId = 'classic' | 'roblox' | 'vinyl' | 'retro-vhs';

export type LyricAnimationStyle =
  | 'none'
  | 'fade'
  | 'slide-up'
  | 'bounce-pop'
  | 'typewriter'
  | 'karaoke-fill';

export type ExportFpsOption = 'auto' | 24 | 30 | 60;

export type ExportResolutionOption = '720p' | '1080p';

export interface VideoStyleConfig {
  template: VideoTemplateId;
  showTrackHeader: boolean;
  aspectRatio: '9:16' | '16:9';
  exportFps: ExportFpsOption;
  exportResolution: ExportResolutionOption;
  fontFamily: string;
  fontSize: number;
  textColor: string;
  highlightColor: string;
  backgroundType: 'cover-blur' | 'solid' | 'custom-image' | 'custom-video';
  backgroundColor: string;
  customBgUrl: string | null;
  customBgVideoUrl: string | null;
  animationStyle: LyricAnimationStyle;
}

export interface CropConfig {
  enabled: boolean;
  clipLength: number; // global target crop duration in seconds (default 30)
  startTime: number;
  endTime: number;
}

export interface BgVideoCropConfig {
  enabled: boolean;
  startTime: number;
  endTime: number;
  offsetX: number; // 0..100 (50 = center)
  offsetY: number; // 0..100 (50 = center)
  zoom: number; // 1..2.5 (1 = cover fit)
}

export interface LrcLibTrack {
  id: number;
  trackName: string;
  artistName: string;
  albumName?: string;
  duration?: number;
  instrumental?: boolean;
  plainLyrics: string | null;
  syncedLyrics: string | null;
}

export interface LyricsSearchResult {
  lines: LyricLine[];
  plainLyrics: string | null;
  matchedTrack: LrcLibTrack | null;
  candidates: LrcLibTrack[];
  source: 'exact' | 'search' | 'plain-only' | 'none';
}

export interface ExportProgress {
  status: 'idle' | 'preparing' | 'recording' | 'finalizing' | 'done' | 'error';
  percent: number;
  message: string;
}
