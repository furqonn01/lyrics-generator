import { describe, expect, it } from 'vitest';
import type { BgVideoCropConfig, CropConfig, LyricLine } from '../../types';
import {
  applyGlobalCropLength,
  clampBgVideoCrop,
  clampCropConfig,
  computeBgVideoPlaybackTime,
  detectBestCropRange,
} from '../cropHelper';

describe('cropHelper', () => {
  it('picks repeated chorus lyrics over sparse intro in detectBestCropRange', () => {
    const lyrics: LyricLine[] = [
      { id: '1', startTime: 5, endTime: 10, text: 'Quiet intro verse one' },
      { id: '2', startTime: 48, endTime: 53, text: 'Main chorus hook line' },
      { id: '3', startTime: 53, endTime: 58, text: 'Second chorus energy' },
      { id: '4', startTime: 58, endTime: 64, text: 'Third chorus climax' },
      { id: '5', startTime: 110, endTime: 115, text: 'Main chorus hook line' },
      { id: '6', startTime: 115, endTime: 120, text: 'Second chorus energy' },
    ];

    const best = detectBestCropRange(lyrics, 160, 30);
    expect(best.endTime - best.startTime).toBeCloseTo(30, 1);
    expect(best.startTime).toBeGreaterThanOrEqual(40);
    expect(best.startTime).toBeLessThanOrEqual(112);
  });

  it('handles empty lyrics and tracks shorter than clipLength cleanly', () => {
    const emptyFallback = detectBestCropRange([], 120, 30);
    expect(emptyFallback.startTime).toBeGreaterThanOrEqual(0);
    expect(emptyFallback.endTime - emptyFallback.startTime).toBeCloseTo(30, 1);

    const shortTrack = detectBestCropRange([], 12, 30);
    expect(shortTrack.startTime).toBe(0);
    expect(shortTrack.endTime).toBe(12);
  });

  it('adjusts startTime and endTime safely when global clipLength changes near track end', () => {
    const current: CropConfig = {
      enabled: true,
      clipLength: 15,
      startTime: 80,
      endTime: 95,
    };

    const expanded = applyGlobalCropLength(current, 45, 100);
    expect(expanded.clipLength).toBe(45);
    expect(expanded.startTime).toBe(55);
    expect(expanded.endTime).toBe(100);

    const clampedShort = clampCropConfig(
      { enabled: true, clipLength: 30, startTime: 50, endTime: 60 },
      12
    );
    expect(clampedShort.startTime).toBeGreaterThanOrEqual(0);
    expect(clampedShort.endTime).toBeLessThanOrEqual(12);
    expect(clampedShort.endTime).toBeGreaterThan(clampedShort.startTime);
  });

  it('clamps BgVideoCropConfig bounds (startTime, endTime, offsetX/Y, zoom)', () => {
    const dirty: BgVideoCropConfig = {
      enabled: true,
      startTime: 18,
      endTime: 25,
      offsetX: 150,
      offsetY: -10,
      zoom: 4,
    };

    const clamped = clampBgVideoCrop(dirty, 10);
    expect(clamped.startTime).toBeLessThanOrEqual(9.5);
    expect(clamped.endTime).toBe(10);
    expect(clamped.offsetX).toBe(100);
    expect(clamped.offsetY).toBe(0);
    expect(clamped.zoom).toBe(2.5);
  });

  it('computes trimmed background video loop time relative to audioCropStart', () => {
    const bgCrop: BgVideoCropConfig = {
      enabled: true,
      startTime: 5,
      endTime: 10,
      offsetX: 50,
      offsetY: 50,
      zoom: 1,
    };

    expect(computeBgVideoPlaybackTime(32, 30, bgCrop, 20)).toBe(7);
    expect(computeBgVideoPlaybackTime(36, 30, bgCrop, 20)).toBe(6);

    const disabled: BgVideoCropConfig = { ...bgCrop, enabled: false };
    expect(computeBgVideoPlaybackTime(25, 0, disabled, 12)).toBe(1);
  });
});
