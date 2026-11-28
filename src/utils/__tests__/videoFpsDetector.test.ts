import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EXPORT_FPS,
  getCanvasResolution,
  resolveExportFps,
  snapToStandardFps,
} from '../videoFpsDetector';

describe('videoFpsDetector', () => {
  it('uses 30 fps as the lightweight default and snaps standard frame rates cleanly', () => {
    expect(DEFAULT_EXPORT_FPS).toBe(30);
    expect(snapToStandardFps(23.976)).toBe(24);
    expect(snapToStandardFps(25.0)).toBe(25);
    expect(snapToStandardFps(29.97)).toBe(30);
    expect(snapToStandardFps(50.1)).toBe(50);
    expect(snapToStandardFps(59.94)).toBe(60);
    expect(snapToStandardFps(0)).toBe(30);
  });

  it('resolves export FPS according to Auto vs Manual and Video BG presence', () => {
    // Default 30 fps when no video background is active
    expect(resolveExportFps('auto', 'cover-blur', 60)).toEqual({
      fps: 30,
      source: 'default',
    });

    // Follows detected Video BG FPS when custom-video is active
    expect(resolveExportFps('auto', 'custom-video', 24)).toEqual({
      fps: 24,
      source: 'bg-video',
    });

    // Falls back to 30 fps if video FPS detection returned null
    expect(resolveExportFps('auto', 'custom-video', null)).toEqual({
      fps: 30,
      source: 'default',
    });

    // Manual override always wins
    expect(resolveExportFps(60, 'custom-video', 24)).toEqual({
      fps: 60,
      source: 'manual',
    });
  });

  it('computes logical and physical dimensions for 720p and 1080p across aspect ratios', () => {
    const p720 = getCanvasResolution('9:16', '720p');
    expect(p720.logicalWidth).toBe(1080);
    expect(p720.logicalHeight).toBe(1920);
    expect(p720.physicalWidth).toBe(720);
    expect(p720.physicalHeight).toBe(1280);
    expect(p720.scale).toBeCloseTo(720 / 1080, 5);

    const p1080 = getCanvasResolution('9:16', '1080p');
    expect(p1080).toEqual({
      logicalWidth: 1080,
      logicalHeight: 1920,
      physicalWidth: 1080,
      physicalHeight: 1920,
      scale: 1,
    });

    const l720 = getCanvasResolution('16:9', '720p');
    expect(l720.logicalWidth).toBe(1920);
    expect(l720.logicalHeight).toBe(1080);
    expect(l720.physicalWidth).toBe(1280);
    expect(l720.physicalHeight).toBe(720);
    expect(l720.scale).toBeCloseTo(1280 / 1920, 5);

    const l1080 = getCanvasResolution('16:9', '1080p');
    expect(l1080).toEqual({
      logicalWidth: 1920,
      logicalHeight: 1080,
      physicalWidth: 1920,
      physicalHeight: 1080,
      scale: 1,
    });
  });
});
