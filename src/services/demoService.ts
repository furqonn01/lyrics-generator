import type { LyricLine, TrackMetadata } from '../types';

function writeAscii(view: DataView, offset: number, text: string) {
  for (let i = 0; i < text.length; i++) {
    view.setUint8(offset + i, text.charCodeAt(i));
  }
}

function createDemoWavBlob(durationSeconds = 12): Blob {
  const sampleRate = 22050;
  const numChannels = 1;
  const bitsPerSample = 16;
  const numSamples = Math.floor(sampleRate * durationSeconds);
  const dataSize = numSamples * numChannels * (bitsPerSample / 8);
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  writeAscii(view, 0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, 'WAVE');
  writeAscii(view, 12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * (bitsPerSample / 8), true);
  view.setUint16(32, numChannels * (bitsPerSample / 8), true);
  view.setUint16(34, bitsPerSample, true);
  writeAscii(view, 36, 'data');
  view.setUint32(40, dataSize, true);

  // Soft warm ambient chord progression (C5 -> G4 -> Am -> Fmaj7)
  const chords = [
    [261.63, 329.63, 392.0], // C major
    [196.0, 246.94, 293.66], // G major
    [220.0, 261.63, 329.63], // A minor
    [174.61, 220.0, 261.63], // F major
  ];

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const chordIdx = Math.min(chords.length - 1, Math.floor(t / 3));
    const localT = t % 3;
    const env = Math.min(1, localT / 0.15) * Math.min(1, (3 - localT) / 0.25);
    const freqs = chords[chordIdx];

    let sample = 0;
    for (const f of freqs) {
      sample += Math.sin(2 * Math.PI * f * t);
    }
    sample = (sample / freqs.length) * 0.22 * env;
    const int16 = Math.max(-32768, Math.min(32767, Math.round(sample * 32767)));
    view.setInt16(44 + i * 2, int16, true);
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function createDemoCoverUrl(): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="800" height="800" viewBox="0 0 800 800">
    <defs>
      <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stop-color="#312e81"/>
        <stop offset="50%" stop-color="#7c3aed"/>
        <stop offset="100%" stop-color="#db2777"/>
      </linearGradient>
    </defs>
    <rect width="800" height="800" fill="url(#bg)"/>
    <circle cx="220" cy="240" r="180" fill="#38bdf8" fill-opacity="0.25"/>
    <circle cx="600" cy="580" r="220" fill="#fb7185" fill-opacity="0.25"/>
    <circle cx="400" cy="400" r="140" fill="none" stroke="#ffffff" stroke-opacity="0.35" stroke-width="6"/>
    <circle cx="400" cy="400" r="42" fill="#ffffff" fill-opacity="0.85"/>
  </svg>`;
  const blob = new Blob([svg], { type: 'image/svg+xml' });
  return URL.createObjectURL(blob);
}

export function createDemoTrack(): {
  track: TrackMetadata;
  lyrics: LyricLine[];
  plainLyrics: string;
} {
  const duration = 12;
  const audioUrl = URL.createObjectURL(createDemoWavBlob(duration));
  const coverUrl = createDemoCoverUrl();

  const lyrics: LyricLine[] = [
    {
      id: 'demo-0',
      startTime: 0.4,
      endTime: 3.1,
      text: 'Malam perlahan menyapa sunyi di kota ini',
    },
    {
      id: 'demo-1',
      startTime: 3.1,
      endTime: 6.1,
      text: 'Cahaya lampu menari mengikuti irama hati',
    },
    {
      id: 'demo-2',
      startTime: 6.1,
      endTime: 9.1,
      text: 'Setiap kata berubah menjadi visual yang hidup',
    },
    {
      id: 'demo-3',
      startTime: 9.1,
      endTime: 11.8,
      text: 'Siap dibagikan untuk Reels, TikTok, dan YouTube',
    },
  ];

  return {
    track: {
      title: 'Neon Horizon (Demo)',
      artist: 'Lyric Studio',
      duration,
      coverUrl,
      audioUrl,
    },
    lyrics,
    plainLyrics: lyrics.map((l) => l.text).join('\n'),
  };
}
