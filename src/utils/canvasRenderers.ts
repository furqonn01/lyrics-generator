import type {
  BgVideoCropConfig,
  LyricAnimationStyle,
  LyricLine,
  TrackMetadata,
  VideoStyleConfig,
} from '../types';

export interface CanvasRenderCache {
  bgCanvas: HTMLCanvasElement | null;
  bgKey: string;
  scanlineCanvas: HTMLCanvasElement | null;
  scanlineKey: string;
  robloxStageCanvas: HTMLCanvasElement | null;
  robloxStageKey: string;
  vinylDiscCanvas: HTMLCanvasElement | null;
  vinylDiscKey: string;
  headerCanvas: HTMLCanvasElement | null;
  headerKey: string;
  wrapTextCache: Map<string, string[]>;
  lastActiveIdx: number;
}

export function createCanvasRenderCache(): CanvasRenderCache {
  return {
    bgCanvas: null,
    bgKey: '',
    scanlineCanvas: null,
    scanlineKey: '',
    robloxStageCanvas: null,
    robloxStageKey: '',
    vinylDiscCanvas: null,
    vinylDiscKey: '',
    headerCanvas: null,
    headerKey: '',
    wrapTextCache: new Map(),
    lastActiveIdx: -1,
  };
}

export interface RenderFrameParams {
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  currentTime: number;
  lyrics: LyricLine[];
  track: TrackMetadata;
  styleConfig: VideoStyleConfig;
  coverImg: HTMLImageElement | null;
  customBgImg: HTMLImageElement | null;
  bgVideo?: HTMLVideoElement | null;
  bgVideoCrop?: BgVideoCropConfig | null;
  bgVideoCacheCanvas?: HTMLCanvasElement | null;
  hasCachedBgVideoFrame?: boolean;
  onBgVideoFrameDrawn?: () => void;
  captureBgVideoSnapshot?: boolean;
  renderScale?: number;
  renderCache?: CanvasRenderCache | null;
  cropRange?: { startTime: number; endTime: number } | null;
}

export function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  cache?: Map<string, string[]>
): string[] {
  const cacheKey = cache ? `${ctx.font}|${Math.round(maxWidth)}|${text}` : '';
  if (cache) {
    const cached = cache.get(cacheKey);
    if (cached) return cached;
  }

  const words = text.trim().split(/\s+/);
  if (words.length === 0 || (words.length === 1 && words[0] === '')) {
    return [];
  }

  const lines: string[] = [];
  let currentLine = '';

  for (const word of words) {
    const testLine = currentLine ? `${currentLine} ${word}` : word;
    if (ctx.measureText(testLine).width <= maxWidth) {
      currentLine = testLine;
      continue;
    }

    if (currentLine) {
      lines.push(currentLine);
      currentLine = '';
    }

    if (ctx.measureText(word).width > maxWidth) {
      let chunk = '';
      for (const ch of word) {
        if (ctx.measureText(chunk + ch).width > maxWidth && chunk) {
          lines.push(chunk);
          chunk = ch;
        } else {
          chunk += ch;
        }
      }
      currentLine = chunk;
    } else {
      currentLine = word;
    }
  }

  if (currentLine) {
    lines.push(currentLine);
  }

  if (cache) {
    if (cache.size >= 250) {
      cache.clear();
    }
    cache.set(cacheKey, lines);
  }

  return lines;
}

export function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  targetX: number,
  targetY: number,
  targetW: number,
  targetH: number
) {
  const imgW = img.naturalWidth || img.width;
  const imgH = img.naturalHeight || img.height;
  if (!imgW || !imgH) return;

  const scale = Math.max(targetW / imgW, targetH / imgH);
  const drawW = imgW * scale;
  const drawH = imgH * scale;
  const drawX = targetX + (targetW - drawW) / 2;
  const drawY = targetY + (targetH - drawH) / 2;

  ctx.drawImage(img, drawX, drawY, drawW, drawH);
}

export function drawCoverVideo(
  ctx: CanvasRenderingContext2D,
  video: HTMLVideoElement,
  targetX: number,
  targetY: number,
  targetW: number,
  targetH: number,
  bgCrop?: BgVideoCropConfig | null,
  bgVideoCacheCanvas?: HTMLCanvasElement | null,
  onBgVideoFrameDrawn?: () => void,
  shouldSnapshot = false,
  renderScale = 1
) {
  if (
    video.seeking ||
    video.readyState < 2 ||
    video.videoWidth <= 0 ||
    video.videoHeight <= 0
  ) {
    return false;
  }

  const baseScale = Math.max(targetW / video.videoWidth, targetH / video.videoHeight);
  const zoom = bgCrop ? Math.max(1, Math.min(2.5, bgCrop.zoom)) : 1;
  const scale = baseScale * zoom;
  const drawW = video.videoWidth * scale;
  const drawH = video.videoHeight * scale;
  const posX = (bgCrop?.offsetX ?? 50) / 100;
  const posY = (bgCrop?.offsetY ?? 50) / 100;
  const drawX = targetX + (targetW - drawW) * posX;
  const drawY = targetY + (targetH - drawH) * posY;

  ctx.save();
  ctx.beginPath();
  ctx.rect(targetX, targetY, targetW, targetH);
  ctx.clip();
  ctx.drawImage(video, drawX, drawY, drawW, drawH);
  ctx.restore();

  if (shouldSnapshot && bgVideoCacheCanvas && targetW > 0 && targetH > 0) {
    const pw = Math.max(1, Math.round(targetW * renderScale));
    const ph = Math.max(1, Math.round(targetH * renderScale));
    if (bgVideoCacheCanvas.width !== pw || bgVideoCacheCanvas.height !== ph) {
      bgVideoCacheCanvas.width = pw;
      bgVideoCacheCanvas.height = ph;
    }
    const cacheCtx = bgVideoCacheCanvas.getContext('2d');
    if (cacheCtx) {
      cacheCtx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
      cacheCtx.clearRect(0, 0, targetW, targetH);
      cacheCtx.drawImage(video, drawX - targetX, drawY - targetY, drawW, drawH);
      onBgVideoFrameDrawn?.();
    }
  }

  return true;
}

export function drawRoundedImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  size: number,
  radius: number
) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, size, size, radius);
  ctx.clip();
  drawCoverImage(ctx, img, x, y, size, size);
  ctx.restore();
}

function getHexLuminance(hex: string): number {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return 0.5;
  const r = Number.parseInt(clean.slice(0, 2), 16) / 255;
  const g = Number.parseInt(clean.slice(2, 4), 16) / 255;
  const b = Number.parseInt(clean.slice(4, 6), 16) / 255;
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function paintStaticBackground(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cfg: VideoStyleConfig,
  coverImg: HTMLImageElement | null,
  customBgImg: HTMLImageElement | null,
  brightness: number,
  renderScale: number
) {
  if (cfg.backgroundType === 'solid') {
    ctx.fillStyle = cfg.backgroundColor || '#0f172a';
    ctx.fillRect(0, 0, w, h);
    return;
  }

  if (cfg.backgroundType === 'custom-image') {
    if (customBgImg && customBgImg.complete && customBgImg.naturalWidth > 0) {
      ctx.fillStyle = '#09090b';
      ctx.fillRect(0, 0, w, h);
      drawCoverImage(ctx, customBgImg, 0, 0, w, h);
      ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
      ctx.fillRect(0, 0, w, h);
    } else if (cfg.customBgUrl) {
      ctx.fillStyle = '#09090b';
      ctx.fillRect(0, 0, w, h);
    } else {
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, cfg.backgroundColor || '#0f172a');
      grad.addColorStop(1, '#09090b');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
    }
    return;
  }

  if (coverImg && coverImg.complete && (coverImg.naturalWidth || coverImg.width) > 0) {
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, w, h);

    // Downscale 4x before blurring so Gaussian blur costs ~16x fewer pixels
    if (typeof document !== 'undefined') {
      const pw = Math.max(1, Math.round(w * renderScale));
      const ph = Math.max(1, Math.round(h * renderScale));
      const blurW = Math.max(120, Math.round(pw * 0.25));
      const blurH = Math.max(120, Math.round(ph * 0.25));
      const tmp = document.createElement('canvas');
      tmp.width = blurW;
      tmp.height = blurH;
      const tmpCtx = tmp.getContext('2d');
      if (tmpCtx) {
        tmpCtx.fillStyle = '#09090b';
        tmpCtx.fillRect(0, 0, blurW, blurH);
        tmpCtx.filter = `blur(8px) brightness(${brightness})`;
        drawCoverImage(tmpCtx, coverImg, -20, -20, blurW + 40, blurH + 40);
        tmpCtx.filter = 'none';
        ctx.drawImage(tmp, 0, 0, w, h);
      } else {
        ctx.save();
        ctx.filter = `blur(30px) brightness(${brightness})`;
        drawCoverImage(ctx, coverImg, -80, -80, w + 160, h + 160);
        ctx.restore();
      }
    } else {
      ctx.save();
      ctx.filter = `blur(30px) brightness(${brightness})`;
      drawCoverImage(ctx, coverImg, -80, -80, w + 160, h + 160);
      ctx.restore();
    }

    if (cfg.backgroundType !== 'custom-video') {
      const vignette = ctx.createRadialGradient(
        w / 2,
        h / 2,
        Math.min(w, h) * 0.15,
        w / 2,
        h / 2,
        Math.max(w, h) * 0.75
      );
      vignette.addColorStop(0, 'rgba(0, 0, 0, 0.08)');
      vignette.addColorStop(1, 'rgba(0, 0, 0, 0.5)');
      ctx.fillStyle = vignette;
      ctx.fillRect(0, 0, w, h);
    }
    return;
  }

  if (cfg.backgroundType === 'custom-video') {
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, w, h);
    return;
  }

  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, cfg.backgroundColor || '#0f172a');
  grad.addColorStop(1, '#09090b');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
}

function drawBackgroundLayer(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  cfg: VideoStyleConfig,
  coverImg: HTMLImageElement | null,
  customBgImg: HTMLImageElement | null,
  bgVideo: HTMLVideoElement | null | undefined,
  brightness = 0.45,
  videoScrim = 'rgba(0, 0, 0, 0.35)',
  bgVideoCrop: BgVideoCropConfig | null | undefined = null,
  bgVideoCacheCanvas: HTMLCanvasElement | null | undefined = null,
  hasCachedBgVideoFrame = false,
  onBgVideoFrameDrawn?: () => void,
  captureBgVideoSnapshot = false,
  renderScale = 1,
  renderCache?: CanvasRenderCache | null
) {
  ctx.save();
  if (cfg.backgroundType === 'custom-video') {
    const shouldSnap = captureBgVideoSnapshot || !hasCachedBgVideoFrame;
    if (
      bgVideo &&
      drawCoverVideo(
        ctx,
        bgVideo,
        0,
        0,
        w,
        h,
        bgVideoCrop,
        bgVideoCacheCanvas,
        onBgVideoFrameDrawn,
        shouldSnap,
        renderScale
      )
    ) {
      ctx.fillStyle = videoScrim;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
      return;
    }

    if (
      bgVideoCacheCanvas &&
      hasCachedBgVideoFrame &&
      bgVideoCacheCanvas.width > 0 &&
      bgVideoCacheCanvas.height > 0
    ) {
      // Hold last decoded video frame while seeking / looping so template BG never flashes
      ctx.drawImage(bgVideoCacheCanvas, 0, 0, w, h);
      ctx.fillStyle = videoScrim;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
      return;
    }

    if (cfg.customBgVideoUrl) {
      ctx.fillStyle = '#09090b';
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
      return;
    }
  }

  if (renderCache && typeof document !== 'undefined') {
    const pw = Math.max(1, Math.round(w * renderScale));
    const ph = Math.max(1, Math.round(h * renderScale));
    const bgKey = `${pw}x${ph}|${cfg.backgroundType}|${cfg.backgroundColor}|${brightness}|${
      coverImg?.src ?? ''
    }|${coverImg?.complete ?? false}|${coverImg?.naturalWidth ?? 0}|${customBgImg?.src ?? ''}|${
      customBgImg?.complete ?? false
    }|${customBgImg?.naturalWidth ?? 0}`;

    if (!renderCache.bgCanvas) {
      renderCache.bgCanvas = document.createElement('canvas');
    }
    if (renderCache.bgKey !== bgKey) {
      renderCache.bgCanvas.width = pw;
      renderCache.bgCanvas.height = ph;
      const cacheCtx = renderCache.bgCanvas.getContext('2d');
      if (cacheCtx) {
        cacheCtx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
        paintStaticBackground(
          cacheCtx,
          w,
          h,
          cfg,
          coverImg,
          customBgImg,
          brightness,
          renderScale
        );
        renderCache.bgKey = bgKey;
      }
    }
    ctx.drawImage(renderCache.bgCanvas, 0, 0, w, h);
  } else {
    paintStaticBackground(ctx, w, h, cfg, coverImg, customBgImg, brightness, renderScale);
  }
  ctx.restore();
}

function paintTrackHeaderContent(
  ctx: CanvasRenderingContext2D,
  w: number,
  isPortrait: boolean,
  cfg: VideoStyleConfig,
  track: TrackMetadata,
  coverImg: HTMLImageElement | null,
  pillBackground: boolean,
  wrapCache?: Map<string, string[]>
) {
  const padX = isPortrait ? 64 : 84;
  const headerY = isPortrait ? 96 : 64;
  const thumbSize = isPortrait ? 82 : 72;

  ctx.save();
  if (pillBackground) {
    const pillW = Math.min(w - padX * 2, isPortrait ? 760 : 680);
    ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.18)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(padX - 16, headerY - 14, pillW, thumbSize + 28, 22);
    ctx.fill();
    ctx.stroke();
  }

  if (coverImg) {
    drawRoundedImage(ctx, coverImg, padX, headerY, thumbSize, 16);
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.14)';
    ctx.beginPath();
    ctx.roundRect(padX, headerY, thumbSize, thumbSize, 16);
    ctx.fill();
  }

  const metaTextX = padX + thumbSize + 22;
  const maxMetaWidth =
    (pillBackground
      ? Math.min(w - padX * 2, isPortrait ? 720 : 640)
      : w - metaTextX - padX) -
    thumbSize -
    32;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 ${isPortrait ? 30 : 26}px "${cfg.fontFamily}", sans-serif`;
  const titleLines = wrapText(
    ctx,
    track.title || 'Untitled',
    Math.max(180, maxMetaWidth),
    wrapCache
  );
  ctx.fillText(titleLines[0] ?? '', metaTextX, headerY + 6);

  ctx.globalAlpha = 0.75;
  ctx.font = `500 ${isPortrait ? 22 : 20}px "${cfg.fontFamily}", sans-serif`;
  const artistLines = wrapText(
    ctx,
    track.artist || 'Unknown Artist',
    Math.max(180, maxMetaWidth),
    wrapCache
  );
  ctx.fillText(artistLines[0] ?? '', metaTextX, headerY + 44);
  ctx.restore();
}

function drawTrackHeader(
  ctx: CanvasRenderingContext2D,
  w: number,
  isPortrait: boolean,
  cfg: VideoStyleConfig,
  track: TrackMetadata,
  coverImg: HTMLImageElement | null,
  pillBackground = false,
  renderScale = 1,
  renderCache?: CanvasRenderCache | null
) {
  if (!cfg.showTrackHeader) return;

  if (renderCache && typeof document !== 'undefined') {
    const headerY = isPortrait ? 96 : 64;
    const thumbSize = isPortrait ? 82 : 72;
    const headerH = headerY + thumbSize + 40;
    const pw = Math.max(1, Math.round(w * renderScale));
    const ph = Math.max(1, Math.round(headerH * renderScale));
    const headerKey = `${renderScale}|${w}|${isPortrait}|${cfg.fontFamily}|${track.title}|${
      track.artist
    }|${coverImg?.src ?? ''}|${coverImg?.complete ?? false}|${
      coverImg?.naturalWidth ?? 0
    }|${pillBackground}`;

    if (!renderCache.headerCanvas) {
      renderCache.headerCanvas = document.createElement('canvas');
    }
    if (renderCache.headerKey !== headerKey) {
      renderCache.headerCanvas.width = pw;
      renderCache.headerCanvas.height = ph;
      const cacheCtx = renderCache.headerCanvas.getContext('2d');
      if (cacheCtx) {
        cacheCtx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
        cacheCtx.clearRect(0, 0, w, headerH);
        paintTrackHeaderContent(
          cacheCtx,
          w,
          isPortrait,
          cfg,
          track,
          coverImg,
          pillBackground,
          renderCache.wrapTextCache
        );
        renderCache.headerKey = headerKey;
      }
    }
    ctx.drawImage(renderCache.headerCanvas, 0, 0, w, headerH);
    return;
  }

  paintTrackHeaderContent(ctx, w, isPortrait, cfg, track, coverImg, pillBackground);
}

function drawBottomProgressBar(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  isPortrait: boolean,
  currentTime: number,
  duration: number,
  color: string,
  cropRange?: { startTime: number; endTime: number } | null
) {
  let pct = 0;
  if (cropRange && cropRange.endTime > cropRange.startTime) {
    const span = cropRange.endTime - cropRange.startTime;
    pct = Math.min(1, Math.max(0, (currentTime - cropRange.startTime) / span));
  } else if (duration > 0) {
    pct = Math.min(1, Math.max(0, currentTime / duration));
  } else {
    return;
  }

  const padX = isPortrait ? 64 : 84;
  ctx.save();
  ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.fillRect(padX, h - 52, w - padX * 2, 6);
  ctx.fillStyle = color;
  ctx.fillRect(padX, h - 52, (w - padX * 2) * pct, 6);
  ctx.restore();
}

interface KineticAnimState {
  opacity: number;
  offsetY: number;
  scale: number;
  displayText: string;
  lineProgress: number;
}

function computeKineticAnim(
  text: string,
  startTime: number,
  endTime: number,
  currentTime: number,
  animStyle: LyricAnimationStyle
): KineticAnimState {
  const elapsed = Math.max(0, currentTime - startTime);
  const lineDur = Math.max(0.25, endTime - startTime);
  const lineProgress = Math.min(1, Math.max(0, elapsed / lineDur));

  if (animStyle === 'fade') {
    const p = Math.min(1, elapsed / 0.25);
    const eased = 1 - Math.pow(1 - p, 3);
    return { opacity: eased, offsetY: 0, scale: 1, displayText: text, lineProgress };
  }

  if (animStyle === 'slide-up') {
    const p = Math.min(1, elapsed / 0.25);
    const eased = 1 - Math.pow(1 - p, 3);
    return {
      opacity: eased,
      offsetY: (1 - eased) * 48,
      scale: 1,
      displayText: text,
      lineProgress,
    };
  }

  if (animStyle === 'bounce-pop') {
    const p = Math.min(1, elapsed / 0.32);
    const scale =
      p < 0.65
        ? 0.72 + (p / 0.65) * 0.36
        : 1.08 - ((p - 0.65) / 0.35) * 0.08;
    const opacity = Math.min(1, p * 2.2);
    return { opacity, offsetY: 0, scale, displayText: text, lineProgress };
  }

  if (animStyle === 'typewriter') {
    const revealDur = Math.min(1.8, lineDur * 0.72);
    const p = Math.min(1, elapsed / Math.max(0.2, revealDur));
    const charCount = Math.max(1, Math.ceil(text.length * p));
    const cursor = p < 1 && Math.floor(currentTime * 6) % 2 === 0 ? '|' : '';
    return {
      opacity: 1,
      offsetY: 0,
      scale: 1,
      displayText: text.slice(0, charCount) + cursor,
      lineProgress,
    };
  }

  return { opacity: 1, offsetY: 0, scale: 1, displayText: text, lineProgress };
}

function drawActiveLyricBlock(params: {
  ctx: CanvasRenderingContext2D;
  centerX: number;
  centerY: number;
  maxWidth: number;
  fontSize: number;
  lineHeight: number;
  fontFamily: string;
  activeLine: LyricLine;
  currentTime: number;
  animStyle: LyricAnimationStyle;
  textColor: string;
  highlightColor: string;
  strokeOutline?: boolean;
  chromaticAberration?: boolean;
  wrapCache?: Map<string, string[]>;
}): number {
  const {
    ctx,
    centerX,
    centerY,
    maxWidth,
    fontSize,
    lineHeight,
    fontFamily,
    activeLine,
    currentTime,
    animStyle,
    textColor,
    highlightColor,
    strokeOutline = false,
    chromaticAberration = false,
    wrapCache,
  } = params;

  const anim = computeKineticAnim(
    activeLine.text,
    activeLine.startTime,
    activeLine.endTime,
    currentTime,
    animStyle
  );

  ctx.save();
  ctx.font = `800 ${fontSize}px "${fontFamily}", sans-serif`;
  const wrappedLines = wrapText(ctx, anim.displayText, maxWidth, wrapCache);
  const totalHeight = Math.max(lineHeight, wrappedLines.length * lineHeight);

  ctx.translate(centerX, centerY + anim.offsetY);
  ctx.scale(anim.scale, anim.scale);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.globalAlpha = anim.opacity;

  const topY = -totalHeight / 2;

  if (animStyle === 'karaoke-fill') {
    const allWords = activeLine.text.trim().split(/\s+/).filter(Boolean);
    const totalWords = Math.max(1, allWords.length);
    const activeWordFloat = anim.lineProgress * totalWords;

    let globalWordIndex = 0;
    wrappedLines.forEach((lineStr, lineIdx) => {
      const lineWords = lineStr.split(/\s+/).filter(Boolean);
      const totalLineW = ctx.measureText(lineStr).width;
      let cursorX = -totalLineW / 2;
      const y = topY + lineIdx * lineHeight;
      ctx.textAlign = 'left';

      lineWords.forEach((word, wIdx) => {
        const wordPlusSpace = wIdx < lineWords.length - 1 ? `${word} ` : word;
        const wordW = ctx.measureText(wordPlusSpace).width;
        const isLit = globalWordIndex < activeWordFloat;

        if (strokeOutline) {
          ctx.lineJoin = 'round';
          ctx.lineWidth = Math.max(8, Math.round(fontSize * 0.16));
          ctx.strokeStyle = 'rgba(0, 0, 0, 0.88)';
          ctx.strokeText(wordPlusSpace, cursorX, y);
        }

        ctx.shadowColor = isLit ? highlightColor : 'transparent';
        ctx.shadowBlur = isLit ? 8 : 0;
        ctx.fillStyle = isLit ? highlightColor : textColor;
        ctx.globalAlpha = isLit ? anim.opacity : anim.opacity * 0.45;
        ctx.fillText(wordPlusSpace, cursorX, y);

        cursorX += wordW;
        globalWordIndex++;
      });
    });
  } else {
    wrappedLines.forEach((lineStr, idx) => {
      const y = topY + idx * lineHeight;

      if (chromaticAberration) {
        ctx.save();
        ctx.globalAlpha = anim.opacity * 0.55;
        ctx.fillStyle = '#22d3ee';
        ctx.fillText(lineStr, -4, y);
        ctx.fillStyle = '#fb7185';
        ctx.fillText(lineStr, 4, y);
        ctx.restore();
      }

      if (strokeOutline) {
        ctx.lineJoin = 'round';
        ctx.lineWidth = Math.max(8, Math.round(fontSize * 0.16));
        ctx.strokeStyle = 'rgba(0, 0, 0, 0.88)';
        ctx.strokeText(lineStr, 0, y);
      }

      ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
      ctx.shadowBlur = 10;
      ctx.shadowOffsetY = 3;
      ctx.fillStyle = highlightColor || '#ffffff';
      ctx.fillText(lineStr, 0, y);
    });
  }

  ctx.restore();
  return totalHeight;
}

function drawContextLines(params: {
  ctx: CanvasRenderingContext2D;
  centerX: number;
  centerY: number;
  totalActiveHeight: number;
  maxWidth: number;
  fontSize: number;
  fontFamily: string;
  textColor: string;
  prevLine: LyricLine | null;
  nextLine: LyricLine | null;
  wrapCache?: Map<string, string[]>;
}) {
  const {
    ctx,
    centerX,
    centerY,
    totalActiveHeight,
    maxWidth,
    fontSize,
    fontFamily,
    textColor,
    prevLine,
    nextLine,
    wrapCache,
  } = params;

  const subFontSize = Math.max(24, Math.round(fontSize * 0.6));
  const subLineHeight = Math.round(subFontSize * 1.35);

  if (prevLine) {
    ctx.save();
    ctx.font = `600 ${subFontSize}px "${fontFamily}", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = textColor || '#ffffff';
    ctx.globalAlpha = 0.34;
    const wrappedPrev = wrapText(ctx, prevLine.text, maxWidth, wrapCache).slice(-2);
    const prevBaseY = centerY - totalActiveHeight / 2 - 42;
    wrappedPrev.forEach((line, idx) => {
      const offset = (wrappedPrev.length - 1 - idx) * subLineHeight;
      ctx.fillText(line, centerX, prevBaseY - offset);
    });
    ctx.restore();
  }

  if (nextLine) {
    ctx.save();
    ctx.font = `600 ${subFontSize}px "${fontFamily}", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = textColor || '#ffffff';
    ctx.globalAlpha = 0.38;
    const wrappedNext = wrapText(ctx, nextLine.text, maxWidth, wrapCache).slice(0, 2);
    const nextBaseY = centerY + totalActiveHeight / 2 + 42;
    wrappedNext.forEach((line, idx) => {
      ctx.fillText(line, centerX, nextBaseY + idx * subLineHeight);
    });
    ctx.restore();
  }
}

function drawIntroDisplay(
  ctx: CanvasRenderingContext2D,
  centerX: number,
  centerY: number,
  maxWidth: number,
  fontSize: number,
  lineHeight: number,
  cfg: VideoStyleConfig,
  track: TrackMetadata,
  hasLyrics: boolean,
  wrapCache?: Map<string, string[]>
) {
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = cfg.textColor || '#ffffff';
  ctx.shadowColor = 'rgba(0, 0, 0, 0.65)';
  ctx.shadowBlur = 10;

  ctx.font = `800 ${Math.round(fontSize * 0.92)}px "${cfg.fontFamily}", sans-serif`;
  const introLines = wrapText(ctx, track.title || 'Instrumental', maxWidth, wrapCache);
  const introHeight = introLines.length * lineHeight;
  const baseY = centerY - introHeight / 2 + lineHeight / 2;

  introLines.forEach((line, idx) => {
    ctx.fillText(line, centerX, baseY + idx * lineHeight);
  });

  ctx.globalAlpha = 0.68;
  ctx.font = `500 ${Math.round(fontSize * 0.5)}px "${cfg.fontFamily}", sans-serif`;
  ctx.fillText(
    hasLyrics ? track.artist || '♪ ♪ ♪' : 'Belum ada lirik tersinkronisasi',
    centerX,
    baseY + introLines.length * lineHeight + 22
  );
  ctx.restore();
}

/* ============================================================================
 * Template 1: Classic Blur
 * ========================================================================== */
function renderClassicTemplate(p: RenderFrameParams, activeIdx: number) {
  const {
    ctx,
    width: w,
    height: h,
    currentTime,
    lyrics,
    track,
    styleConfig: cfg,
    coverImg,
    customBgImg,
    bgVideo,
    bgVideoCrop,
    bgVideoCacheCanvas,
    hasCachedBgVideoFrame,
    onBgVideoFrameDrawn,
    captureBgVideoSnapshot = false,
    renderScale = 1,
    renderCache,
    cropRange,
  } = p;
  const isPortrait = cfg.aspectRatio === '9:16';
  const wrapCache = renderCache?.wrapTextCache;

  drawBackgroundLayer(
    ctx,
    w,
    h,
    cfg,
    coverImg,
    customBgImg,
    bgVideo,
    0.45,
    'rgba(0, 0, 0, 0.35)',
    bgVideoCrop,
    bgVideoCacheCanvas,
    hasCachedBgVideoFrame,
    onBgVideoFrameDrawn,
    captureBgVideoSnapshot,
    renderScale,
    renderCache
  );
  drawTrackHeader(
    ctx,
    w,
    isPortrait,
    cfg,
    track,
    coverImg,
    false,
    renderScale,
    renderCache
  );

  const scaleFactor = isPortrait ? 1 : 0.92;
  const fontSize = Math.round(cfg.fontSize * scaleFactor);
  const lineHeight = Math.round(fontSize * 1.32);
  const maxTextWidth = w * 0.84;
  const centerY = h * 0.52;

  if (activeIdx !== -1) {
    const activeLine = lyrics[activeIdx];
    const totalH = drawActiveLyricBlock({
      ctx,
      centerX: w / 2,
      centerY,
      maxWidth: maxTextWidth,
      fontSize,
      lineHeight,
      fontFamily: cfg.fontFamily,
      activeLine,
      currentTime,
      animStyle: cfg.animationStyle,
      textColor: cfg.textColor,
      highlightColor: cfg.highlightColor,
      wrapCache,
    });
    drawContextLines({
      ctx,
      centerX: w / 2,
      centerY,
      totalActiveHeight: totalH,
      maxWidth: maxTextWidth,
      fontSize,
      fontFamily: cfg.fontFamily,
      textColor: cfg.textColor,
      prevLine: activeIdx > 0 ? lyrics[activeIdx - 1] : null,
      nextLine: activeIdx < lyrics.length - 1 ? lyrics[activeIdx + 1] : null,
      wrapCache,
    });
  } else {
    drawIntroDisplay(
      ctx,
      w / 2,
      h * 0.5,
      maxTextWidth,
      fontSize,
      lineHeight,
      cfg,
      track,
      lyrics.length > 0,
      wrapCache
    );
  }

  drawBottomProgressBar(
    ctx,
    w,
    h,
    isPortrait,
    currentTime,
    track.duration,
    cfg.highlightColor,
    cropRange
  );
}

/* ============================================================================
 * Template 2: Roblox Stage (Blocky Avatar + Obby Baseplate + Chat Bubble)
 * ========================================================================== */
function paintRobloxStaticStage(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  isPortrait: boolean,
  floorTopY: number
) {
  ctx.save();
  const skyOverlay = ctx.createLinearGradient(0, 0, 0, h * 0.78);
  skyOverlay.addColorStop(0, 'rgba(14, 165, 233, 0.28)');
  skyOverlay.addColorStop(0.6, 'rgba(99, 102, 241, 0.18)');
  skyOverlay.addColorStop(1, 'rgba(15, 23, 42, 0.55)');
  ctx.fillStyle = skyOverlay;
  ctx.fillRect(0, 0, w, h);

  const floorGrad = ctx.createLinearGradient(0, floorTopY, 0, h);
  floorGrad.addColorStop(0, '#334155');
  floorGrad.addColorStop(1, '#1e293b');
  ctx.fillStyle = floorGrad;
  ctx.fillRect(0, floorTopY, w, h - floorTopY);

  ctx.fillStyle = '#38bdf8';
  ctx.fillRect(0, floorTopY, w, 5);

  const cols = isPortrait ? 9 : 14;
  const rows = 5;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.lineWidth = 2;

  for (let r = 0; r <= rows; r++) {
    const t = r / rows;
    const y = floorTopY + (h - floorTopY) * Math.pow(t, 1.3);
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
    ctx.stroke();
  }

  for (let c = -cols; c <= cols * 2; c++) {
    const topX = (c / cols) * w;
    const bottomX = w / 2 + (topX - w / 2) * 1.45;
    ctx.beginPath();
    ctx.moveTo(topX, floorTopY);
    ctx.lineTo(bottomX, h);
    ctx.stroke();
  }

  ctx.fillStyle = 'rgba(255, 255, 255, 0.13)';
  for (let r = 0; r < rows; r++) {
    const t = (r + 0.5) / rows;
    const y = floorTopY + (h - floorTopY) * Math.pow(t, 1.3);
    const studR = 5 + t * 5;
    for (let c = 0; c < cols; c++) {
      const topX = ((c + 0.5) / cols) * w;
      const x = w / 2 + (topX - w / 2) * (1 + t * 0.45);
      ctx.beginPath();
      ctx.ellipse(x, y, studR * 1.4, studR * 0.7, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
}

function renderRobloxTemplate(p: RenderFrameParams, activeIdx: number) {
  const {
    ctx,
    width: w,
    height: h,
    currentTime,
    lyrics,
    track,
    styleConfig: cfg,
    coverImg,
    customBgImg,
    bgVideo,
    bgVideoCrop,
    bgVideoCacheCanvas,
    hasCachedBgVideoFrame,
    onBgVideoFrameDrawn,
    captureBgVideoSnapshot = false,
    renderScale = 1,
    renderCache,
    cropRange,
  } = p;
  const isPortrait = cfg.aspectRatio === '9:16';
  const wrapCache = renderCache?.wrapTextCache;

  drawBackgroundLayer(
    ctx,
    w,
    h,
    cfg,
    coverImg,
    customBgImg,
    bgVideo,
    0.55,
    'rgba(0, 0, 0, 0.35)',
    bgVideoCrop,
    bgVideoCacheCanvas,
    hasCachedBgVideoFrame,
    onBgVideoFrameDrawn,
    captureBgVideoSnapshot,
    renderScale,
    renderCache
  );

  const floorTopY = isPortrait ? h * 0.72 : h * 0.74;

  if (renderCache && typeof document !== 'undefined') {
    const pw = Math.max(1, Math.round(w * renderScale));
    const ph = Math.max(1, Math.round(h * renderScale));
    const stageKey = `${renderScale}|${w}x${h}|${isPortrait}`;
    if (!renderCache.robloxStageCanvas) {
      renderCache.robloxStageCanvas = document.createElement('canvas');
    }
    if (renderCache.robloxStageKey !== stageKey) {
      renderCache.robloxStageCanvas.width = pw;
      renderCache.robloxStageCanvas.height = ph;
      const stageCtx = renderCache.robloxStageCanvas.getContext('2d');
      if (stageCtx) {
        stageCtx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
        stageCtx.clearRect(0, 0, w, h);
        paintRobloxStaticStage(stageCtx, w, h, isPortrait, floorTopY);
        renderCache.robloxStageKey = stageKey;
      }
    }
    ctx.drawImage(renderCache.robloxStageCanvas, 0, 0, w, h);
  } else {
    paintRobloxStaticStage(ctx, w, h, isPortrait, floorTopY);
  }

  const cubeConfigs = [
    { xFrac: 0.14, yFrac: 0.24, size: 54, color: '#38bdf8', speed: 1.1, phase: 0 },
    { xFrac: 0.85, yFrac: 0.22, size: 46, color: '#f472b6', speed: 0.9, phase: 1.7 },
    { xFrac: 0.18, yFrac: 0.62, size: 38, color: '#facc15', speed: 1.3, phase: 2.5 },
    { xFrac: 0.86, yFrac: 0.58, size: 52, color: '#34d399', speed: 1.0, phase: 4.1 },
  ];

  cubeConfigs.forEach((c) => {
    const cx = w * c.xFrac;
    const cy = h * c.yFrac + Math.sin(currentTime * c.speed + c.phase) * 20;
    const rot = currentTime * 0.65 * c.speed + c.phase;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(rot);
    ctx.fillStyle = c.color;
    ctx.globalAlpha = 0.26;
    ctx.beginPath();
    ctx.roundRect(-c.size / 2, -c.size / 2, c.size, c.size, 8);
    ctx.fill();
    ctx.globalAlpha = 0.7;
    ctx.strokeStyle = c.color;
    ctx.lineWidth = 3;
    ctx.strokeRect(-c.size / 2, -c.size / 2, c.size, c.size);
    ctx.restore();
  });

  const activeLine = activeIdx !== -1 ? lyrics[activeIdx] : null;
  const lineElapsed = activeLine ? Math.max(0, currentTime - activeLine.startTime) : 1;
  const jumpArc =
    activeLine && lineElapsed < 0.28
      ? Math.sin((lineElapsed / 0.28) * Math.PI) * 34
      : 0;

  const dancePhase = currentTime * 6.5;
  const bounce = Math.abs(Math.sin(dancePhase)) * 12 + jumpArc;
  const swayAngle = Math.sin(dancePhase * 0.5) * 0.06;

  const avatarScale = isPortrait ? 1.15 : 0.92;
  const avatarBaseX = w / 2;
  const avatarFootY = isPortrait ? floorTopY + 110 : floorTopY + 70;

  ctx.save();
  const shadowScale = Math.max(0.55, 1 - bounce / 120);
  ctx.fillStyle = 'rgba(0, 0, 0, 0.42)';
  ctx.beginPath();
  ctx.ellipse(
    avatarBaseX,
    avatarFootY + 12,
    82 * avatarScale * shadowScale,
    18 * avatarScale * shadowScale,
    0,
    0,
    Math.PI * 2
  );
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(avatarBaseX, avatarFootY - bounce);
  ctx.scale(avatarScale, avatarScale);
  ctx.rotate(swayAngle);

  const legSwing = Math.sin(dancePhase) * 0.22;
  const armSwing = Math.sin(dancePhase) * 0.42;

  ctx.save();
  ctx.translate(-26, -86);
  ctx.rotate(legSwing);
  ctx.fillStyle = '#1e3a8a';
  ctx.beginPath();
  ctx.roundRect(-22, 0, 44, 86, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.translate(26, -86);
  ctx.rotate(-legSwing);
  ctx.fillStyle = '#1d4ed8';
  ctx.beginPath();
  ctx.roundRect(-22, 0, 44, 86, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.translate(-68, -190);
  ctx.rotate(armSwing + 0.18);
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.roundRect(-18, 0, 36, 94, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.translate(68, -190);
  ctx.rotate(-armSwing - 0.18);
  ctx.fillStyle = '#facc15';
  ctx.beginPath();
  ctx.roundRect(-18, 0, 36, 94, 8);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.3)';
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();

  ctx.fillStyle = '#2563eb';
  ctx.beginPath();
  ctx.roundRect(-48, -194, 96, 110, 10);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.32)';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = 'rgba(255,255,255,0.16)';
  ctx.fillRect(-38, -184, 76, 14);
  ctx.fillStyle = '#fde047';
  ctx.font = '700 30px sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('♪', 0, -138);

  ctx.fillStyle = '#fde047';
  ctx.beginPath();
  ctx.roundRect(-40, -282, 80, 78, 18);
  ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.32)';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#18181b';
  ctx.beginPath();
  ctx.ellipse(-15, -248, 5, 7, 0, 0, Math.PI * 2);
  ctx.ellipse(15, -248, 5, 7, 0, 0, Math.PI * 2);
  ctx.fill();

  if (activeLine) {
    const mouthOpen = 6 + Math.abs(Math.sin(currentTime * 11)) * 6;
    ctx.beginPath();
    ctx.ellipse(0, -225, 11, mouthOpen, 0, 0, Math.PI * 2);
    ctx.fill();
  } else {
    ctx.lineWidth = 4;
    ctx.strokeStyle = '#18181b';
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(0, -230, 14, 0.2, Math.PI - 0.2);
    ctx.stroke();
  }

  ctx.restore();

  const headTopWorldY = avatarFootY - bounce - 295 * avatarScale;
  const bubbleMaxWidth = isPortrait ? w * 0.84 : w * 0.72;
  const fontSize = Math.round(cfg.fontSize * (isPortrait ? 0.94 : 0.86));
  const lineHeight = Math.round(fontSize * 1.28);

  const bubbleRawText = activeLine
    ? activeLine.text
    : `♪ ${track.title || 'Instrumental'}`;

  const anim = activeLine
    ? computeKineticAnim(
        bubbleRawText,
        activeLine.startTime,
        activeLine.endTime,
        currentTime,
        cfg.animationStyle
      )
    : { opacity: 1, offsetY: 0, scale: 1, displayText: bubbleRawText, lineProgress: 1 };

  ctx.save();
  ctx.font = `700 ${fontSize}px "${cfg.fontFamily}", sans-serif`;
  const innerPadX = 48;
  const innerPadY = 34;
  const wrapped = wrapText(ctx, anim.displayText, bubbleMaxWidth - innerPadX * 2, wrapCache);
  const longestLineW = wrapped.reduce(
    (max, line) => Math.max(max, ctx.measureText(line).width),
    180
  );

  const bubbleW = Math.min(bubbleMaxWidth, Math.max(260, longestLineW + innerPadX * 2));
  const bubbleH = Math.max(96, wrapped.length * lineHeight + innerPadY * 2);
  const bubbleBottomY = Math.min(headTopWorldY - 26, isPortrait ? h * 0.48 : h * 0.42);
  const bubbleCenterY = bubbleBottomY - bubbleH / 2 + anim.offsetY;

  ctx.translate(w / 2, bubbleCenterY);
  ctx.scale(anim.scale, anim.scale);
  ctx.globalAlpha = anim.opacity;

  ctx.shadowColor = 'rgba(0, 0, 0, 0.35)';
  ctx.shadowBlur = 14;
  ctx.shadowOffsetY = 6;

  ctx.fillStyle = 'rgba(255, 255, 255, 0.97)';
  ctx.beginPath();
  ctx.roundRect(-bubbleW / 2, -bubbleH / 2, bubbleW, bubbleH, 32);
  ctx.fill();

  ctx.shadowColor = 'transparent';
  ctx.beginPath();
  ctx.moveTo(-22, bubbleH / 2 - 2);
  ctx.lineTo(0, bubbleH / 2 + 26);
  ctx.lineTo(22, bubbleH / 2 - 2);
  ctx.closePath();
  ctx.fill();

  const bubbleTextColor =
    getHexLuminance(cfg.highlightColor) > 0.72 ? '#18181b' : cfg.highlightColor;
  ctx.fillStyle = bubbleTextColor;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';

  const textStartY = -(wrapped.length * lineHeight) / 2;
  wrapped.forEach((line, idx) => {
    ctx.fillText(line, 0, textStartY + idx * lineHeight);
  });
  ctx.restore();

  if (activeIdx !== -1 && activeIdx < lyrics.length - 1) {
    const nextText = lyrics[activeIdx + 1].text;
    ctx.save();
    ctx.font = `600 ${isPortrait ? 26 : 22}px "${cfg.fontFamily}", sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    const nextLine = wrapText(ctx, `Selanjutnya: ${nextText}`, w * 0.82, wrapCache)[0] ?? '';
    ctx.fillText(nextLine, w / 2, h - 86);
    ctx.restore();
  }

  drawTrackHeader(
    ctx,
    w,
    isPortrait,
    cfg,
    track,
    coverImg,
    true,
    renderScale,
    renderCache
  );
  drawBottomProgressBar(
    ctx,
    w,
    h,
    isPortrait,
    currentTime,
    track.duration,
    '#38bdf8',
    cropRange
  );
}

/* ============================================================================
 * Template 3: Vinyl Aesthetic (Spinning Record + Cover Art)
 * ========================================================================== */
function paintVinylDisc(
  ctx: CanvasRenderingContext2D,
  vinylR: number,
  coverImg: HTMLImageElement | null
) {
  ctx.save();
  ctx.shadowColor = 'rgba(0, 0, 0, 0.72)';
  ctx.shadowBlur = 32;
  ctx.fillStyle = '#09090b';
  ctx.beginPath();
  ctx.arc(0, 0, vinylR, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowColor = 'transparent';

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.08)';
  ctx.lineWidth = 2;
  for (let r = vinylR * 0.45; r < vinylR - 14; r += 12) {
    ctx.beginPath();
    ctx.arc(0, 0, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.12)';
  ctx.lineWidth = 18;
  ctx.beginPath();
  ctx.arc(0, 0, vinylR * 0.72, -0.7, 0.25);
  ctx.stroke();

  const labelR = vinylR * 0.37;
  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, labelR, 0, Math.PI * 2);
  ctx.clip();
  if (coverImg) {
    drawCoverImage(ctx, coverImg, -labelR, -labelR, labelR * 2, labelR * 2);
  } else {
    const labelGrad = ctx.createLinearGradient(-labelR, -labelR, labelR, labelR);
    labelGrad.addColorStop(0, '#f59e0b');
    labelGrad.addColorStop(1, '#b45309');
    ctx.fillStyle = labelGrad;
    ctx.fillRect(-labelR, -labelR, labelR * 2, labelR * 2);
  }
  ctx.restore();

  ctx.fillStyle = '#18181b';
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = 'rgba(255,255,255,0.4)';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function renderVinylTemplate(p: RenderFrameParams, activeIdx: number) {
  const {
    ctx,
    width: w,
    height: h,
    currentTime,
    lyrics,
    track,
    styleConfig: cfg,
    coverImg,
    customBgImg,
    bgVideo,
    bgVideoCrop,
    bgVideoCacheCanvas,
    hasCachedBgVideoFrame,
    onBgVideoFrameDrawn,
    captureBgVideoSnapshot = false,
    renderScale = 1,
    renderCache,
    cropRange,
  } = p;
  const isPortrait = cfg.aspectRatio === '9:16';
  const wrapCache = renderCache?.wrapTextCache;

  drawBackgroundLayer(
    ctx,
    w,
    h,
    cfg,
    coverImg,
    customBgImg,
    bgVideo,
    0.36,
    'rgba(0, 0, 0, 0.35)',
    bgVideoCrop,
    bgVideoCacheCanvas,
    hasCachedBgVideoFrame,
    onBgVideoFrameDrawn,
    captureBgVideoSnapshot,
    renderScale,
    renderCache
  );

  ctx.save();
  ctx.fillStyle = 'rgba(253, 230, 138, 0.16)';
  for (let i = 0; i < 14; i++) {
    const mx = (i * 197 + currentTime * 18) % w;
    const my = (i * 313 + Math.sin(currentTime + i) * 35) % h;
    ctx.beginPath();
    ctx.arc(mx, my, 2 + (i % 3), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  const vinylX = isPortrait ? w / 2 : w * 0.27;
  const vinylY = isPortrait ? h * 0.34 : h * 0.52;
  const vinylR = isPortrait ? 270 : 245;

  ctx.save();
  ctx.translate(vinylX, vinylY);
  ctx.rotate(currentTime * 1.35);

  if (renderCache && typeof document !== 'undefined') {
    const pad = 48;
    const boxLogical = (vinylR + pad) * 2;
    const boxPhysical = Math.max(1, Math.round(boxLogical * renderScale));
    const vinylKey = `${renderScale}|${vinylR}|${coverImg?.src ?? ''}|${
      coverImg?.complete ?? false
    }|${coverImg?.naturalWidth ?? 0}`;

    if (!renderCache.vinylDiscCanvas) {
      renderCache.vinylDiscCanvas = document.createElement('canvas');
    }
    if (renderCache.vinylDiscKey !== vinylKey) {
      renderCache.vinylDiscCanvas.width = boxPhysical;
      renderCache.vinylDiscCanvas.height = boxPhysical;
      const discCtx = renderCache.vinylDiscCanvas.getContext('2d');
      if (discCtx) {
        discCtx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
        discCtx.clearRect(0, 0, boxLogical, boxLogical);
        discCtx.translate(vinylR + pad, vinylR + pad);
        paintVinylDisc(discCtx, vinylR, coverImg);
        renderCache.vinylDiscKey = vinylKey;
      }
    }
    ctx.drawImage(
      renderCache.vinylDiscCanvas,
      -(vinylR + pad),
      -(vinylR + pad),
      boxLogical,
      boxLogical
    );
  } else {
    paintVinylDisc(ctx, vinylR, coverImg);
  }
  ctx.restore();

  drawTrackHeader(
    ctx,
    w,
    isPortrait,
    cfg,
    track,
    coverImg,
    false,
    renderScale,
    renderCache
  );

  const lyricCenterX = isPortrait ? w / 2 : w * 0.67;
  const lyricCenterY = isPortrait ? h * 0.69 : h * 0.52;
  const maxTextWidth = isPortrait ? w * 0.84 : w * 0.48;
  const fontSize = Math.round(cfg.fontSize * (isPortrait ? 0.94 : 0.88));
  const lineHeight = Math.round(fontSize * 1.32);

  if (activeIdx !== -1) {
    const activeLine = lyrics[activeIdx];
    const totalH = drawActiveLyricBlock({
      ctx,
      centerX: lyricCenterX,
      centerY: lyricCenterY,
      maxWidth: maxTextWidth,
      fontSize,
      lineHeight,
      fontFamily: cfg.fontFamily,
      activeLine,
      currentTime,
      animStyle: cfg.animationStyle,
      textColor: cfg.textColor,
      highlightColor: cfg.highlightColor,
      wrapCache,
    });
    drawContextLines({
      ctx,
      centerX: lyricCenterX,
      centerY: lyricCenterY,
      totalActiveHeight: totalH,
      maxWidth: maxTextWidth,
      fontSize,
      fontFamily: cfg.fontFamily,
      textColor: cfg.textColor,
      prevLine: activeIdx > 0 ? lyrics[activeIdx - 1] : null,
      nextLine: activeIdx < lyrics.length - 1 ? lyrics[activeIdx + 1] : null,
      wrapCache,
    });
  } else {
    drawIntroDisplay(
      ctx,
      lyricCenterX,
      lyricCenterY,
      maxTextWidth,
      fontSize,
      lineHeight,
      cfg,
      track,
      lyrics.length > 0,
      wrapCache
    );
  }

  drawBottomProgressBar(
    ctx,
    w,
    h,
    isPortrait,
    currentTime,
    track.duration,
    cfg.highlightColor,
    cropRange
  );
}

/* ============================================================================
 * Template 4: Retro VHS (Video BG Support + CRT Scanlines + Camcorder HUD)
 * ========================================================================== */
function renderRetroVhsTemplate(p: RenderFrameParams, activeIdx: number) {
  const {
    ctx,
    width: w,
    height: h,
    currentTime,
    lyrics,
    track,
    styleConfig: cfg,
    coverImg,
    customBgImg,
    bgVideo,
    bgVideoCrop,
    bgVideoCacheCanvas,
    hasCachedBgVideoFrame,
    onBgVideoFrameDrawn,
    captureBgVideoSnapshot = false,
    renderScale = 1,
    renderCache,
    cropRange,
  } = p;
  const isPortrait = cfg.aspectRatio === '9:16';
  const wrapCache = renderCache?.wrapTextCache;

  drawBackgroundLayer(
    ctx,
    w,
    h,
    cfg,
    coverImg,
    customBgImg,
    bgVideo,
    0.42,
    'rgba(12, 10, 20, 0.30)',
    bgVideoCrop,
    bgVideoCacheCanvas,
    hasCachedBgVideoFrame,
    onBgVideoFrameDrawn,
    captureBgVideoSnapshot,
    renderScale,
    renderCache
  );

  // Subtle CRT Scanlines (cached offscreen)
  ctx.save();
  if (renderCache && typeof document !== 'undefined') {
    const pw = Math.max(1, Math.round(w * renderScale));
    const ph = Math.max(1, Math.round(h * renderScale));
    const scanKey = `${renderScale}|${w}x${h}`;
    if (!renderCache.scanlineCanvas) {
      renderCache.scanlineCanvas = document.createElement('canvas');
    }
    if (renderCache.scanlineKey !== scanKey) {
      renderCache.scanlineCanvas.width = pw;
      renderCache.scanlineCanvas.height = ph;
      const scanCtx = renderCache.scanlineCanvas.getContext('2d');
      if (scanCtx) {
        scanCtx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
        scanCtx.clearRect(0, 0, w, h);
        scanCtx.fillStyle = 'rgba(0, 0, 0, 0.22)';
        for (let y = 0; y < h; y += 6) {
          scanCtx.fillRect(0, y, w, 2);
        }
        renderCache.scanlineKey = scanKey;
      }
    }
    ctx.drawImage(renderCache.scanlineCanvas, 0, 0, w, h);
  } else {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
    for (let y = 0; y < h; y += 6) {
      ctx.fillRect(0, y, w, 2);
    }
  }

  // Rolling VHS tape tracking shimmer band
  const bandY = ((currentTime * 110) % (h + 240)) - 120;
  const shimmer = ctx.createLinearGradient(0, bandY - 50, 0, bandY + 50);
  shimmer.addColorStop(0, 'rgba(255, 255, 255, 0)');
  shimmer.addColorStop(0.5, 'rgba(255, 255, 255, 0.06)');
  shimmer.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = shimmer;
  ctx.fillRect(0, bandY - 50, w, 100);
  ctx.restore();

  // Camcorder Corner HUD
  const hudPad = isPortrait ? 56 : 76;
  ctx.save();
  ctx.font = `700 ${isPortrait ? 30 : 28}px "JetBrains Mono", monospace`;
  ctx.textBaseline = 'top';

  const recVisible = Math.floor(currentTime * 2) % 2 === 0;
  if (recVisible) {
    ctx.fillStyle = '#ef4444';
    ctx.beginPath();
    ctx.arc(hudPad + 12, hudPad + 16, 10, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#f4f4f5';
  ctx.textAlign = 'left';
  ctx.fillText('REC   PLAY ►', hudPad + 34, hudPad);

  ctx.textAlign = 'right';
  ctx.fillStyle = 'rgba(244, 244, 245, 0.85)';
  ctx.fillText('HI-FI STEREO', w - hudPad, hudPad);

  const hudTime =
    cropRange && cropRange.endTime > cropRange.startTime
      ? Math.max(0, currentTime - cropRange.startTime)
      : currentTime;
  const hrs = Math.floor(hudTime / 3600);
  const mins = Math.floor((hudTime % 3600) / 60);
  const secs = Math.floor(hudTime % 60);
  const tc = `SP  ${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'bottom';
  ctx.fillText(tc, hudPad, h - hudPad - 22);

  if (cfg.showTrackHeader) {
    ctx.textAlign = 'right';
    ctx.fillStyle = 'rgba(253, 224, 71, 0.85)';
    const tag = track.artist ? `${track.artist} - ${track.title}` : track.title;
    const shortTag = wrapText(ctx, tag, w * 0.5, wrapCache)[0] ?? '';
    ctx.fillText(shortTag, w - hudPad, h - hudPad - 22);
  }
  ctx.restore();

  const fontSize = Math.round(cfg.fontSize * (isPortrait ? 0.92 : 0.88));
  const lineHeight = Math.round(fontSize * 1.35);
  const maxTextWidth = w * 0.84;
  const centerY = isPortrait ? h * 0.64 : h * 0.62;

  if (activeIdx !== -1) {
    drawActiveLyricBlock({
      ctx,
      centerX: w / 2,
      centerY,
      maxWidth: maxTextWidth,
      fontSize,
      lineHeight,
      fontFamily: cfg.fontFamily,
      activeLine: lyrics[activeIdx],
      currentTime,
      animStyle: cfg.animationStyle,
      textColor: cfg.textColor,
      highlightColor: cfg.highlightColor,
      strokeOutline: true,
      chromaticAberration: true,
      wrapCache,
    });
  } else {
    drawIntroDisplay(
      ctx,
      w / 2,
      h * 0.52,
      maxTextWidth,
      fontSize,
      lineHeight,
      cfg,
      track,
      lyrics.length > 0,
      wrapCache
    );
  }

  drawBottomProgressBar(
    ctx,
    w,
    h,
    isPortrait,
    currentTime,
    track.duration,
    cfg.highlightColor,
    cropRange
  );
}

/* ============================================================================
 * Main Template Dispatcher
 * ========================================================================== */
function findActiveLyricIndex(
  lyrics: LyricLine[],
  currentTime: number,
  renderCache?: CanvasRenderCache | null
): number {
  const cachedIdx = renderCache?.lastActiveIdx ?? -1;
  if (cachedIdx >= 0 && cachedIdx < lyrics.length) {
    const cur = lyrics[cachedIdx];
    if (currentTime >= cur.startTime && currentTime < cur.endTime) {
      return cachedIdx;
    }
    const nextIdx = cachedIdx + 1;
    if (nextIdx < lyrics.length) {
      const next = lyrics[nextIdx];
      if (currentTime >= next.startTime && currentTime < next.endTime) {
        if (renderCache) renderCache.lastActiveIdx = nextIdx;
        return nextIdx;
      }
    }
  }

  const found = lyrics.findIndex(
    (line) => currentTime >= line.startTime && currentTime < line.endTime
  );
  if (renderCache) {
    renderCache.lastActiveIdx = found;
  }
  return found;
}

export function renderTemplateFrame(params: RenderFrameParams) {
  const { currentTime, lyrics, styleConfig, renderCache } = params;
  const activeIdx = findActiveLyricIndex(lyrics, currentTime, renderCache);

  switch (styleConfig.template) {
    case 'roblox':
      renderRobloxTemplate(params, activeIdx);
      break;
    case 'vinyl':
      renderVinylTemplate(params, activeIdx);
      break;
    case 'retro-vhs':
      renderRetroVhsTemplate(params, activeIdx);
      break;
    case 'classic':
    default:
      renderClassicTemplate(params, activeIdx);
      break;
  }
}
