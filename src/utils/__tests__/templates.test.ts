import { describe, expect, it } from 'vitest';
import type { VideoStyleConfig } from '../../types';
import { applyTemplatePreset, getTemplatePreset, TEMPLATE_PRESETS } from '../templates';

describe('templates', () => {
  it('defines the 4 visual template presets without neon-cyber or karaoke-pop', () => {
    const ids = TEMPLATE_PRESETS.map((t) => t.id);
    expect(ids).toEqual(['classic', 'roblox', 'vinyl', 'retro-vhs']);
    expect(ids).not.toContain('neon-cyber');
    expect(ids).not.toContain('karaoke-pop');
    expect(getTemplatePreset('roblox').name).toBe('Roblox Stage');
    expect(getTemplatePreset('retro-vhs').name).toBe('Retro VHS');
  });

  it('preserves aspectRatio, exportFps, exportResolution, custom backgrounds, and showTrackHeader on switch', () => {
    const base: VideoStyleConfig = {
      template: 'classic',
      showTrackHeader: false,
      aspectRatio: '16:9',
      exportFps: 30,
      exportResolution: '720p',
      fontFamily: 'Poppins',
      fontSize: 60,
      textColor: '#ffffff',
      highlightColor: '#ffffff',
      backgroundType: 'custom-image',
      backgroundColor: '#0f172a',
      customBgUrl: 'blob:http://localhost/custom-bg',
      customBgVideoUrl: 'blob:http://localhost/custom-video',
      animationStyle: 'slide-up',
    };

    const robloxImage = applyTemplatePreset(base, 'roblox');
    expect(robloxImage.template).toBe('roblox');
    expect(robloxImage.aspectRatio).toBe('16:9');
    expect(robloxImage.exportFps).toBe(30);
    expect(robloxImage.exportResolution).toBe('720p');
    expect(robloxImage.backgroundType).toBe('custom-image');
    expect(robloxImage.customBgUrl).toBe('blob:http://localhost/custom-bg');
    expect(robloxImage.customBgVideoUrl).toBe('blob:http://localhost/custom-video');
    expect(robloxImage.showTrackHeader).toBe(false);
    expect(robloxImage.animationStyle).toBe('bounce-pop');
    expect(robloxImage.fontFamily).toBe('Fredoka');

    const withVideo: VideoStyleConfig = { ...base, backgroundType: 'custom-video' };
    const vinylVideo = applyTemplatePreset(withVideo, 'vinyl');
    expect(vinylVideo.template).toBe('vinyl');
    expect(vinylVideo.backgroundType).toBe('custom-video');

    const coverMode: VideoStyleConfig = { ...base, backgroundType: 'cover-blur' };
    const retroAutoVideo = applyTemplatePreset(coverMode, 'retro-vhs');
    expect(retroAutoVideo.template).toBe('retro-vhs');
    expect(retroAutoVideo.backgroundType).toBe('custom-video');
  });
});
