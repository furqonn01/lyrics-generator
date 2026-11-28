import type { VideoStyleConfig, VideoTemplateId } from '../types';

export interface TemplatePreset {
  id: VideoTemplateId;
  name: string;
  description: string;
  badge: string;
  previewGradient: string;
  defaults: Omit<
    VideoStyleConfig,
    | 'aspectRatio'
    | 'exportFps'
    | 'exportResolution'
    | 'customBgUrl'
    | 'customBgVideoUrl'
    | 'showTrackHeader'
  >;
}

export const TEMPLATE_PRESETS: TemplatePreset[] = [
  {
    id: 'classic',
    name: 'Classic Blur',
    description: 'Bersih & modern ala Apple Music',
    badge: '🎵',
    previewGradient: 'from-slate-800 via-indigo-950 to-zinc-900',
    defaults: {
      template: 'classic',
      fontFamily: 'Poppins',
      fontSize: 60,
      textColor: '#ffffff',
      highlightColor: '#ffffff',
      backgroundType: 'cover-blur',
      backgroundColor: '#0f172a',
      animationStyle: 'slide-up',
    },
  },
  {
    id: 'roblox',
    name: 'Roblox Stage',
    description: 'Avatar blocky menari + chat bubble',
    badge: '🧱',
    previewGradient: 'from-sky-500 via-indigo-600 to-emerald-500',
    defaults: {
      template: 'roblox',
      fontFamily: 'Fredoka',
      fontSize: 54,
      textColor: '#ffffff',
      highlightColor: '#18181b',
      backgroundType: 'cover-blur',
      backgroundColor: '#1e3a8a',
      animationStyle: 'bounce-pop',
    },
  },
  {
    id: 'vinyl',
    name: 'Vinyl Aesthetic',
    description: 'Piringan hitam berputar + cover art',
    badge: '💿',
    previewGradient: 'from-amber-900 via-stone-900 to-zinc-950',
    defaults: {
      template: 'vinyl',
      fontFamily: 'Playfair Display',
      fontSize: 54,
      textColor: '#f4f4f5',
      highlightColor: '#fde68a',
      backgroundType: 'cover-blur',
      backgroundColor: '#1c1917',
      animationStyle: 'fade',
    },
  },
  {
    id: 'retro-vhs',
    name: 'Retro VHS',
    description: 'Scanline 90-an, REC HUD & dukung video BG',
    badge: '📼',
    previewGradient: 'from-zinc-800 via-emerald-950 to-neutral-950',
    defaults: {
      template: 'retro-vhs',
      fontFamily: 'JetBrains Mono',
      fontSize: 48,
      textColor: '#e4e4e7',
      highlightColor: '#fde047',
      backgroundType: 'cover-blur',
      backgroundColor: '#111827',
      animationStyle: 'typewriter',
    },
  },
];

export function getTemplatePreset(id: VideoTemplateId): TemplatePreset {
  return TEMPLATE_PRESETS.find((t) => t.id === id) ?? TEMPLATE_PRESETS[0];
}

export function applyTemplatePreset(
  current: VideoStyleConfig,
  templateId: VideoTemplateId
): VideoStyleConfig {
  const preset = getTemplatePreset(templateId);

  let backgroundType = preset.defaults.backgroundType;
  if (current.backgroundType === 'custom-video' && Boolean(current.customBgVideoUrl)) {
    backgroundType = 'custom-video';
  } else if (current.backgroundType === 'custom-image' && Boolean(current.customBgUrl)) {
    backgroundType = 'custom-image';
  } else if (templateId === 'retro-vhs' && Boolean(current.customBgVideoUrl)) {
    backgroundType = 'custom-video';
  }

  return {
    ...preset.defaults,
    backgroundType,
    aspectRatio: current.aspectRatio,
    exportFps: current.exportFps,
    exportResolution: current.exportResolution,
    customBgUrl: current.customBgUrl,
    customBgVideoUrl: current.customBgVideoUrl,
    showTrackHeader: current.showTrackHeader,
  };
}
