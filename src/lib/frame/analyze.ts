import { detectSubject } from "./ai";
import { clamp, type Box } from "./types";

export type ToneRead = {
  exposure: number;
  contrast: number;
  temperature: number;
  tint: number;
  luminance: number;
};

export type SubjectRead = {
  box: Box | null;
  cover: Box | null;
  tone: ToneRead;
  skin: boolean;
};

export type Plan = {
  zoom: number;
  px: number;
  py: number;
  tx: number;
  ty: number;
  limitX: boolean;
  limitY: boolean;
  limitDirX: -1 | 0 | 1;
  limitDirY: -1 | 0 | 1;
};

const NEUTRAL: ToneRead = {
  exposure: 0,
  contrast: 0,
  temperature: 0,
  tint: 0,
  luminance: 0.5,
};

export function coverRect(srcW: number, srcH: number, aspect: number) {
  const srcAspect = srcW / Math.max(1, srcH);
  if (srcAspect > aspect) {
    const h = srcH;
    const w = srcH * aspect;
    return { x: (srcW - w) / 2, y: 0, w, h };
  }
  const w = srcW;
  const h = srcW / aspect;
  return { x: 0, y: (srcH - h) / 2, w, h };
}

export function visibleSourceRect(
  srcW: number,
  srcH: number,
  aspect: number,
  zoom: number,
  px: number,
  py: number,
) {
  const cover = coverRect(srcW, srcH, aspect);
  const z = Math.max(1, zoom);
  const vw = cover.w / z;
  const vh = cover.h / z;
  const x = cover.x + clamp(px, 0, 1) * cover.w - vw / 2;
  const y = cover.y + clamp(py, 0, 1) * cover.h - vh / 2;
  return clampPixelRect({ x, y, w: vw, h: vh }, srcW, srcH);
}

function clampPixelRect(
  r: { x: number; y: number; w: number; h: number },
  srcW: number,
  srcH: number,
) {
  const x = clamp(r.x, 0, srcW - 1);
  const y = clamp(r.y, 0, srcH - 1);
  const w = Math.max(1, Math.min(r.w, srcW - x));
  const h = Math.max(1, Math.min(r.h, srcH - y));
  return { x, y, w, h };
}

export function clampPan(px: number, py: number, zoom: number) {
  const min = 0.5 / Math.max(1, zoom);
  const max = 1 - min;
  return { x: clamp(px, min, max), y: clamp(py, min, max) };
}

export function viewBoxToCover(box: Box, zoom: number, px: number, py: number): Box {
  return {
    x: px + (box.x - 0.5) / zoom,
    y: py + (box.y - 0.5) / zoom,
    w: box.w / zoom,
    h: box.h / zoom,
  };
}

export function coverBoxToView(box: Box, zoom: number, px: number, py: number): Box {
  return {
    x: (box.x - px) * zoom + 0.5,
    y: (box.y - py) * zoom + 0.5,
    w: box.w * zoom,
    h: box.h * zoom,
  };
}

export function analyzeSource(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  aspect: number,
  zoom: number,
  px: number,
  py: number,
): SubjectRead {
  if (srcW < 2 || srcH < 2) {
    return { box: null, cover: null, tone: NEUTRAL, skin: false };
  }
  const AW = 72;
  const AH = Math.max(48, Math.round(AW / aspect));
  const canvas = document.createElement("canvas");
  canvas.width = AW;
  canvas.height = AH;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return { box: null, cover: null, tone: NEUTRAL, skin: false };
  const vis = visibleSourceRect(srcW, srcH, aspect, zoom, px, py);
  ctx.drawImage(source, vis.x, vis.y, vis.w, vis.h, 0, 0, AW, AH);
  const { data } = ctx.getImageData(0, 0, AW, AH);
  const read = readPixels(data, AW, AH);
  // Tone comes from the small canvas; the subject comes from the AI model.
  const large = document.createElement("canvas");
  large.width = 320;
  large.height = Math.round(320 / aspect);
  large.getContext("2d")?.drawImage(source, vis.x, vis.y, vis.w, vis.h, 0, 0, large.width, large.height);
  const found = detectSubject(large);
  const box = found?.box ?? null;
  const cover = box ? viewBoxToCover(box, zoom, px, py) : null;
  return { tone: read.tone, box, cover, skin: found?.person ?? false };
}

function readPixels(data: Uint8ClampedArray, W: number, H: number): Omit<SubjectRead, "cover"> {
  const N = W * H;
  const lum = new Float32Array(N);
  const interest = new Float32Array(N);
  const skin = new Uint8Array(N);
  let sumL = 0;
  let sumR = 0;
  let sumG = 0;
  let sumB = 0;
  let skinCount = 0;

  for (let i = 0; i < N; i++) {
    const r = data[i * 4] ?? 0;
    const g = data[i * 4 + 1] ?? 0;
    const b = data[i * 4 + 2] ?? 0;
    const y = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    lum[i] = y;
    sumL += y;
    sumR += r;
    sumG += g;
    sumB += b;
    const cb = 128 - 0.168736 * r - 0.331264 * g + 0.5 * b;
    const cr = 128 + 0.5 * r - 0.418688 * g - 0.081312 * b;
    if (cr > 133 && cr < 183 && cb > 77 && cb < 135 && y > 0.16 && y < 0.96) {
      skin[i] = 1;
      skinCount++;
    }
  }

  for (let y = 1; y < H - 1; y++) {
    for (let x = 1; x < W - 1; x++) {
      const i = y * W + x;
      const yv = lum[i] ?? 0;
      const c =
        Math.abs(yv - (lum[i - 1] ?? 0)) +
        Math.abs(yv - (lum[i + 1] ?? 0)) +
        Math.abs(yv - (lum[i - W] ?? 0)) +
        Math.abs(yv - (lum[i + W] ?? 0));
      const nx = x / W - 0.5;
      const ny = y / H - 0.46;
      const center = Math.exp(-(nx * nx * 2.2 + ny * ny * 1.8));
      interest[i] = c * 2.1 + (skin[i] ?? 0) * 1.7 + center * 0.22;
    }
  }

  let box: Box | null = null;
  let usedSkin = false;
  if (skinCount > N * 0.015 && skinCount < N * 0.72) {
    box = bboxOf(skin, W, H);
    usedSkin = Boolean(box);
  }
  if (!box) box = bestWindow(interest, W, H);

  const avgL = sumL / N;
  let variance = 0;
  for (let i = 0; i < N; i++) {
    const d = (lum[i] ?? 0) - avgL;
    variance += d * d;
  }
  const std = Math.sqrt(variance / N);
  const meanR = sumR / N;
  const meanG = sumG / N;
  const meanB = sumB / N;
  const cast = (meanR - meanB) / 255;
  const tone: ToneRead = {
    luminance: avgL,
    exposure: clamp(Math.log2(0.48 / Math.max(0.1, avgL)) * 0.58, -0.85, 0.85),
    contrast: clamp(std < 0.15 ? 0.2 : std > 0.28 ? -0.04 : 0.08, -0.25, 0.32),
    temperature: clamp(-cast * 0.95, -0.5, 0.5),
    tint: clamp((((meanG * 2 - meanR - meanB) / 255) * -0.7), -0.3, 0.3),
  };

  return { box, tone, skin: usedSkin };
}

function bboxOf(mask: Uint8Array, W: number, H: number): Box | null {
  let minX = W;
  let minY = H;
  let maxX = 0;
  let maxY = 0;
  let n = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (!mask[y * W + x]) continue;
      n++;
      if (x < minX) minX = x;
      if (y < minY) minY = y;
      if (x > maxX) maxX = x;
      if (y > maxY) maxY = y;
    }
  }
  if (n < 10) return null;
  let x = minX / W;
  let y = minY / H;
  let w = (maxX - minX + 1) / W;
  let h = (maxY - minY + 1) / H;
  if (h < 0.5 && y < 0.62) {
    const cx = x + w / 2;
    w = Math.min(0.92, w * 2.15);
    h = Math.min(0.94, h * 2.7);
    x = cx - w / 2;
    y = y - h * 0.05;
  }
  return clampBox({ x, y, w, h });
}

function bestWindow(score: Float32Array, W: number, H: number): Box | null {
  const S = W + 1;
  const integ = new Float32Array(S * (H + 1));
  for (let y = 0; y < H; y++) {
    let row = 0;
    for (let x = 0; x < W; x++) {
      row += score[y * W + x] ?? 0;
      integ[(y + 1) * S + (x + 1)] = (integ[y * S + (x + 1)] ?? 0) + row;
    }
  }
  const rect = (x0: number, y0: number, x1: number, y1: number) =>
    (integ[y1 * S + x1] ?? 0) -
    (integ[y0 * S + x1] ?? 0) -
    (integ[y1 * S + x0] ?? 0) +
    (integ[y0 * S + x0] ?? 0);

  const global = rect(0, 0, W, H) / (W * H);
  let best = -Infinity;
  let found: Box | null = null;
  const widths = [0.28, 0.4, 0.52, 0.66];
  const heights = [0.34, 0.48, 0.62, 0.78];
  for (const fw of widths) {
    for (const fh of heights) {
      const ww = Math.max(6, Math.round(fw * W));
      const hh = Math.max(6, Math.round(fh * H));
      const stepX = Math.max(2, Math.round(ww / 4));
      const stepY = Math.max(2, Math.round(hh / 4));
      for (let y = 0; y + hh <= H; y += stepY) {
        for (let x = 0; x + ww <= W; x += stepX) {
          const avg = rect(x, y, x + ww, y + hh) / (ww * hh);
          const cx = (x + ww / 2) / W;
          const cy = (y + hh / 2) / H;
          const edge = cx < 0.07 || cx > 0.93 || cy < 0.05 || cy > 0.95 ? 0.82 : 1;
          const v = avg * edge;
          if (v > best) {
            best = v;
            found = { x: x / W, y: y / H, w: ww / W, h: hh / H };
          }
        }
      }
    }
  }
  if (!found || best < global * 1.15) return null;
  return found;
}

function clampBox(b: Box): Box {
  const x = clamp(b.x, 0, 0.98);
  const y = clamp(b.y, 0, 0.98);
  const w = clamp(b.w, 0.08, 1 - x);
  const h = clamp(b.h, 0.08, 1 - y);
  return { x, y, w, h };
}

export function planWithTarget(
  cover: Box,
  tx: number,
  ty: number,
  ideal: number,
  maxZoom: number,
): Plan {
  const current = Math.max(cover.w, cover.h);
  const zoom = clamp(ideal / Math.max(0.12, current), 1, maxZoom);
  const cx = cover.x + cover.w / 2;
  const cy = cover.y + cover.h / 2;
  return finishPlan(cx, cy, tx, ty, zoom);
}

export function subjectIntent(cover: Box, skin: boolean) {
  const portrait = skin || cover.h / Math.max(0.05, cover.w) > 1.15;
  const ideal = portrait ? 0.7 : 0.5;
  const cx = cover.x + cover.w / 2;
  const cy = cover.y + cover.h / 2;
  const current = Math.max(cover.w, cover.h);
  const large = current > 0.62;
  const tx = large ? 0.5 : cx < 0.5 ? 0.34 : 0.66;
  const ty = large ? 0.48 : cy < 0.5 ? 0.36 : 0.64;
  return { tx, ty, ideal, portrait };
}

export function planForAnchor(anchor: Box, maxZoom: number): Plan {
  const zFit = Math.min(0.92 / Math.max(0.08, anchor.w), 0.92 / Math.max(0.08, anchor.h));
  const zoom = clamp(zFit, 1, maxZoom);
  const cx = anchor.x + anchor.w / 2;
  const cy = anchor.y + anchor.h / 2;
  return finishPlan(cx, cy, 0.5, 0.5, zoom);
}

function finishPlan(cx: number, cy: number, tx: number, ty: number, zoom: number): Plan {
  const rawPx = cx - (tx - 0.5) / zoom;
  const rawPy = cy - (ty - 0.5) / zoom;
  const min = 0.5 / zoom;
  const max = 1 - min;
  const px = clamp(rawPx, min, max);
  const py = clamp(rawPy, min, max);
  const limitX = Math.abs(rawPx - px) > 0.035;
  const limitY = Math.abs(rawPy - py) > 0.035;
  return {
    zoom,
    px,
    py,
    tx,
    ty,
    limitX,
    limitY,
    limitDirX: !limitX ? 0 : rawPx < px ? -1 : 1,
    limitDirY: !limitY ? 0 : rawPy < py ? -1 : 1,
  };
}

export function projectSubject(cover: Box, zoom: number, px: number, py: number) {
  const cx = cover.x + cover.w / 2;
  const cy = cover.y + cover.h / 2;
  return {
    x: (cx - px) * zoom + 0.5,
    y: (cy - py) * zoom + 0.5,
    w: cover.w * zoom,
    h: cover.h * zoom,
  };
}
