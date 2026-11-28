import { afterEach, describe, expect, it } from 'vitest';
import { computeExportVideoBitrate, getSupportedMimeType } from '../exportService';

describe('exportService helpers', () => {
  const originalMediaRecorder = globalThis.MediaRecorder;

  afterEach(() => {
    globalThis.MediaRecorder = originalMediaRecorder;
  });

  it('skips avc1.42E01E (Level 3.0) and selects Level 4.2 MP4 when supported', () => {
    const checked: string[] = [];
    globalThis.MediaRecorder = {
      isTypeSupported: (mime: string) => {
        checked.push(mime);
        return mime === 'video/mp4;codecs=avc1.64002A,mp4a.40.2';
      },
    } as unknown as typeof MediaRecorder;

    expect(getSupportedMimeType()).toEqual({
      mimeType: 'video/mp4;codecs=avc1.64002A,mp4a.40.2',
      extension: 'mp4',
    });
    expect(checked).not.toContain('video/mp4;codecs=avc1.42E01E,mp4a.40.2');
  });

  it('prefers lightweight VP8 over heavy VP9 when MP4 and WebM-H264 are unavailable', () => {
    globalThis.MediaRecorder = {
      isTypeSupported: (mime: string) =>
        mime === 'video/webm;codecs=vp8,opus' || mime === 'video/webm;codecs=vp9,opus',
    } as unknown as typeof MediaRecorder;

    expect(getSupportedMimeType()).toEqual({
      mimeType: 'video/webm;codecs=vp8,opus',
      extension: 'webm',
    });
  });

  it('falls back gracefully when MediaRecorder is undefined', () => {
    // @ts-expect-error testing missing MediaRecorder global
    globalThis.MediaRecorder = undefined;

    expect(getSupportedMimeType()).toEqual({
      mimeType: '',
      extension: 'webm',
    });
  });

  it('computes scaled and clamped video bitrates for 720p and 1080p across FPS options', () => {
    expect(computeExportVideoBitrate(720, 1280, 24)).toBe(2_550_000);
    expect(computeExportVideoBitrate(720, 1280, 30)).toBe(3_000_000);
    expect(computeExportVideoBitrate(720, 1280, 60)).toBe(4_500_000);

    expect(computeExportVideoBitrate(1080, 1920, 24)).toBe(4_250_000);
    expect(computeExportVideoBitrate(1080, 1920, 30)).toBe(5_000_000);
    expect(computeExportVideoBitrate(1080, 1920, 60)).toBe(7_500_000);

    expect(computeExportVideoBitrate(320, 240, 15)).toBe(1_500_000);
    expect(computeExportVideoBitrate(3840, 2160, 60)).toBe(8_000_000);
  });
});
