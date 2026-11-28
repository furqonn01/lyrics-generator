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

  it('preserves aspectRatio, customBgUrl, customBgVideoUrl, and showTrackHeader on switch', () => {
    const current: VideoStyleConfig = {
      template: 'classic',
      showTrackHeader: false,
      aspectRatio: '16:9',
      fontFamily: 'Poppins',
      fontSize: 60,
      textColor: '#ffffff',
      highlightColor: '#ffffff',
      backgroundType: 'cover-blur',
      backgroundColor: '#0f172a',
      customBgUrl: 'blob:http://localhost/custom-bg',
      customBgVideoUrl: 'blob:http://localhost/custom-video',
      animationStyle: 'slide-up',
    };

    const robloxNext = applyTemplatePreset(current, 'roblox');
    expect(robloxNext.template).toBe('roblox');
    expect(robloxNext.aspectRatio).toBe('16:9');
    expect(robloxNext.customBgUrl).toBe('blob:http://localhost/custom-bg');
    expect(robloxNext.customBgVideoUrl).toBe('blob:http://localhost/custom-video');
    expect(robloxNext.showTrackHeader).toBe(false);
    expect(robloxNext.animationStyle).toBe('bounce-pop');
    expect(robloxNext.fontFamily).toBe('Fredoka');

    const retroNext = applyTemplatePreset(current, 'retro-vhs');
    expect(retroNext.template).toBe('retro-vhs');
    expect(retroNext.backgroundType).toBe('custom-video');
  });
});
