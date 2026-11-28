import { describe, expect, it } from 'vitest';
import { resolveExportFps, snapToStandardFps } from '../videoFpsDetector';

describe('videoFpsDetector', () => {
  it('snaps measured frame rates cleanly to standard video rates', () => {
    expect(snapToStandardFps(23.976)).toBe(24);
    expect(snapToStandardFps(25.0)).toBe(25);
    expect(snapToStandardFps(29.97)).toBe(30);
    expect(snapToStandardFps(50.1)).toBe(50);
    expect(snapToStandardFps(59.94)).toBe(60);
    expect(snapToStandardFps(0)).toBe(60);
  });

  it('resolves export FPS according to Auto vs Manual and Video BG presence', () => {
    // Default 60 fps when no video background is active
    expect(resolveExportFps('auto', 'cover-blur', 30)).toEqual({
      fps: 60,
      source: 'default',
    });

    // Follows detected Video BG FPS when custom-video is active
    expect(resolveExportFps('auto', 'custom-video', 30)).toEqual({
      fps: 30,
      source: 'bg-video',
    });

    // Falls back to 60 fps if video FPS detection returned null
    expect(resolveExportFps('auto', 'custom-video', null)).toEqual({
      fps: 60,
      source: 'default',
    });

    // Manual override always wins
    expect(resolveExportFps(24, 'custom-video', 60)).toEqual({
      fps: 24,
      source: 'manual',
    });
  });
});
