# Auto Lyric Video Generator

Aplikasi web berbasis **client-side (100% di browser, tanpa AI/server rendering)** untuk membuat video lirik musik secara otomatis dengan rasio **9:16** (TikTok / Reels / Shorts) dan **16:9** (YouTube) dari file audio lokal (`.mp3`, `.wav`, `.m4a`, `.flac`, `.ogg`).

---

## Fitur Utama

### 1. Ekstraksi Metadata & Info Lagu
- **ID3 Tag Reader (`music-metadata`)**: Membaca otomatis judul lagu, nama artis, durasi, serta cover art album dari file audio.
- **Pembersih Tag Web Otomatis**: Membersihkan embel-embel unduhan/website pada nama file & tag ID3 (misalnya `(Official Video)`, `[MP3]`, `320kbps`, `- www.omsagita.com`, `- fenndyst.net`) tanpa merusak judul dengan tanda hubung normal.
- **Edit Info Lagu**: Ubah Judul Lagu, Nama Artis, ganti Cover Art, bersihkan tag web 1-klik, atau salin info bersih langsung dari hasil LRCLIB.

### 2. Lirik Otomatis & Tap-Sync Manual
- **LRCLIB Public API**: Mencari lirik tersinkronisasi (`.lrc`) secara otomatis melalui `GET /api/get` dengan fallback otomatis ke `GET /api/search`.
- **Editor Lirik Lengkap**:
  - Pencarian manual judul/artis serta pemilih kandidat versi lagu.
  - **Sync Offset Global** (`-0.5s`, `-0.1s`, `+0.1s`, `+0.5s`) untuk menggeser seluruh timestamp sekaligus.
  - Edit teks, edit timestamp mulai (dengan normalisasi urutan otomatis), tambah/hapus baris, serta **Import / Download `.lrc`**.
- **Mode Tap-Sync Manual**: Tempel lirik polos tanpa timestamp, putar lagu, lalu ketuk tombol **Tap / Spasi** mengikuti irama lagu untuk merekam timing setiap baris.

### 3. Template Visual, Video Background, & Kustomisasi Kanvas
- **4 Template Visual**:
  - **Classic Blur**: Latar cover art blur modern dengan fokus lirik di tengah.
  - **Roblox Stage**: Karakter blocky R6 menari/melompat di atas *studded baseplate* dengan kubus obby dan *chat bubble* putih khas Roblox.
  - **Vinyl Aesthetic**: Piringan hitam berputar halus dengan label cover art di tengah.
  - **Retro VHS**: Scanline CRT 90-an, camcorder HUD (`● REC / PLAY ►`, timecode `SP`), efek *chromatic aberration*, dan dukungan **Video Background**.
- **6 Animasi Lirik**: `None`, `Fade`, `Slide Up`, `Pop Bounce`, `Typewriter`, dan `Karaoke` (highlight kata per kata).
- **Latar Belakang Fleksibel**: `Cover Blur`, `Solid Color`, `Custom Image` (lokal/URL), dan `Custom Video` (`.mp4`/`.webm`/URL) dengan *last-frame cache* agar awal, loop, dan akhir klip bebas kedipan.
- **Pilihan Framerate Export**: `Auto`, `24 fps`, `30 fps`, atau `60 fps`. Mode `Auto` otomatis mendeteksi FPS asli **Video Background** (melalui `requestVideoFrameCallback`), dan menggunakan **standar 60 fps** apabila memakai latar bawaan.
- **Tipografi & Warna**: Pilihan font Google Fonts (`Inter`, `Poppins`, `Fredoka`, `Montserrat`, `Playfair Display`, `Space Grotesk`, `JetBrains Mono`), ukuran font, warna teks, dan warna highlight.

### 4. Crop Lagu & Crop Video Background
- **Panjang Crop Global**: Preset cepat (`15d`, `30d`, `45d`, `60d`) atau input bebas (`5–300` detik) yang tersimpan otomatis di `localStorage` lintas lagu.
- **Auto Crop (Reff)**: Heuristik non-AI yang memilih bagian lagu paling padat lirik/reff secara otomatis sesuai panjang crop global.
- **Crop Manual**: Slider `Mulai` & `Selesai`, tombol **Mulai dari Playhead**, serta tombol gunting (`✂️`) langsung di setiap baris lirik.
- **Crop Video Background**: Trim durasi video latar (`Mulai` / `Selesai` + tombol **Samakan Durasi**) serta *framing crop* (`Posisi X`, `Posisi Y`, dan `Zoom 1.0x–2.5x`).

### 5. Export Video di Background & Ramah HP
- **Optimasi Record di Background Tab**:
  - Menggunakan **Web Worker Ticker** + `canvas.captureStream(0)` + `requestFrame()` selama perekaman, sehingga render kanvas tetap berjalan pada target FPS (hingga **60 fps / 10 Mbps**) meskipun tab browser berpindah ke background (tidak terhenti seperti `requestAnimationFrame`).
  - Dilengkapi **Screen Wake Lock** (pada perangkat yang mendukung) agar layar ponsel tidak mati di tengah proses export.
  - *Catatan browser*: sebagian browser masih dapat membatasi dekode elemen `<video>` tersembunyi saat tab diminimize penuh; untuk hasil paling mulus dengan video background eksternal, biarkan tab tetap aktif atau gunakan jendela terpisah.
- **Responsif Desktop & HP**:
  - **Desktop**: Workspace studio 3-kolom + shortcut keyboard (`Space` Play/Pause, `←` / `→` geser 5 detik).
  - **HP / Mobile**: Navigasi tab ala CapCut (`Preview` | `Lirik` | `Gaya & Info`), ketuk kanvas untuk Play/Pause, panel crop dapat dilipat, dan kontrol slider ramah sentuhan.

---

## Tech Stack

- **Framework**: React 19 + TypeScript + Vite 8
- **Styling & Icons**: Tailwind CSS v4 + Lucide React
- **Audio Metadata**: `music-metadata`
- **Lyrics Provider**: [LRCLIB Public API](https://lrclib.net/)
- **Video Rendering**: HTML5 `<canvas>` + Web Worker Ticker + Web Audio API + `MediaRecorder`
- **Testing**: Vitest

---

## Struktur Direktori

```text
src/
├── components/
│   ├── AudioUploader.tsx      # Drag & drop audio + sample demo 12 detik
│   ├── LyricEditor.tsx        # Pencarian LRCLIB, offset, edit baris, & Tap-Sync
│   ├── LyricCanvas.tsx        # Preview kanvas real-time & sinkronisasi video BG
│   ├── StyleCustomizer.tsx    # Info lagu, template, FPS, animasi, font, & latar
│   └── AudioPlayerBar.tsx     # Kontrol player, crop lagu/video BG, & export video
├── services/
│   ├── metadataService.ts     # Ekstraksi ID3 tag & pembersih tag website/filename
│   ├── lyricsService.ts       # Integrasi LRCLIB /api/get & fallback /api/search
│   ├── exportService.ts       # Perekaman MediaRecorder + Web Worker background ticker
│   └── demoService.ts         # Generator audio WAV & lirik demo bawaan
├── utils/
│   ├── lrcParser.ts           # Parser, normalisasi timing, & serializer .lrc
│   ├── templates.ts           # Definisi 4 preset template visual
│   ├── canvasRenderers.ts     # Engine gambar 2D + frame cache untuk semua template
│   ├── cropHelper.ts          # Auto crop reff, panjang global, & crop video BG
│   ├── videoFpsDetector.ts    # Deteksi FPS native video BG & resolver 60fps
│   └── workerTimer.ts         # Web Worker ticker agar export tetap jalan di background
├── types/
│   └── index.ts               # Definisi interface TypeScript
└── App.tsx                    # State management & layout responsif desktop/mobile
```

---

## Cara Menjalankan

### Prasyarat
- Node.js 18+ dan npm

### Instalasi & Development
```bash
npm install
npm run dev
```
Buka URL lokal yang ditampilkan Vite di browser, lalu unggah file `.mp3` atau klik **"Coba Sample Demo (12 detik)"** untuk langsung mencoba tanpa file audio.

### Unit Test & Build Produksi
```bash
# Jalankan unit test
npm test

# Typecheck & build produksi
npm run build
```
