import { describe, expect, it } from 'vitest';
import {
  cleanFilename,
  cleanTrackTag,
  parseArtistTitleFromFilename,
} from '../metadataService';

describe('metadataService filename & tag cleaner', () => {
  it('strips extensions, video noise tags, bitrates, and underscores', () => {
    expect(cleanFilename('Coldplay_-_Yellow_(Official_Video)_[MP3]_320kbps.mp3')).toBe(
      'Coldplay - Yellow'
    );
    expect(
      cleanFilename('Tulus - Hati-Hati di Jalan (Official Lyric Video) [FLAC].flac')
    ).toBe('Tulus - Hati-Hati di Jalan');
  });

  it('strips website domains from ID3 tags while preserving normal hyphens', () => {
    expect(cleanTrackTag('Arloji - fenndyst.net')).toBe('Arloji');
    expect(cleanTrackTag('Maudy Ayunda - www.omsagita.com')).toBe('Maudy Ayunda');
    expect(cleanTrackTag('Tulus - Hati-Hati di Jalan')).toBe('Tulus - Hati-Hati di Jalan');
  });

  it('splits Artist - Title across hyphen and en-dash variants', () => {
    expect(parseArtistTitleFromFilename('NIKI - Lowkey (Official Audio).mp3')).toEqual({
      artist: 'NIKI',
      title: 'Lowkey',
    });
    expect(parseArtistTitleFromFilename('Daft Punk – Instant Crush (ft. Julian Casablancas).mp3')).toEqual({
      artist: 'Daft Punk',
      title: 'Instant Crush',
    });
  });

  it('falls back cleanly when no separator exists', () => {
    expect(parseArtistTitleFromFilename('Sunset_Lover_[320kbps].mp3')).toEqual({
      artist: '',
      title: 'Sunset Lover',
    });
  });
});
