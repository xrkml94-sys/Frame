import {
  HSL_CHANNELS,
  clamp,
  type FrameStyle,
  type Grade,
  type HslAdj,
  type HslChannel,
  type LookId,
  type ShotMeta,
} from "./types";
import { visibleSourceRect } from "./analyze";

const HUE_CENTER: Record<HslChannel, number> = {
  red: 0,
  orange: 28,
  yellow: 55,
  green: 130,
  aqua: 185,
  blue: 230,
};

export function emptyHsl(): Record<HslChannel, HslAdj> {
  return {
    red: { h: 0, s: 0, l: 0 },
    orange: { h: 0, s: 0, l: 0 },
    yellow: { h: 0, s: 0, l: 0 },
    green: { h: 0, s: 0, l: 0 },
    aqua: { h: 0, s: 0, l: 0 },
    blue: { h: 0, s: 0, l: 0 },
  };
}

export function makeGrade(partial?: Partial<Grade>): Grade {
  const base: Grade = {
    look: "studio",
    exposure: 0,
    contrast: 0.06,
    highlights: -0.02,
    shadows: 0.04,
    whites: 0,
    blacks: 0,
    fade: 0,
    temperature: 0.02,
    tint: 0,
    saturation: 0.02,
    vibrance: 0.06,
    grain: 0.08,
    vignette: 0.1,
    halation: 0,
    glow: 0,
    leak: 0,
    dust: 0,
    motion: 0,
    shadowTone: 0,
    highlightTone: 0,
    hsl: emptyHsl(),
  };
  if (!partial) return base;
  return {
    ...base,
    ...partial,
    hsl: { ...base.hsl, ...partial.hsl },
  };
}

export const LOOKS: { id: LookId; name: string; en: string; swatch: string; grade: Partial<Grade> }[] = [
  {
    id: "studio",
    name: "สตูดิโอ",
    en: "STUDIO",
    swatch: "linear-gradient(160deg,#f4efe6,#c8c2b4)",
    grade: { contrast: 0.08, saturation: 0.04, vibrance: 0.1, vignette: 0.08, grain: 0.06 },
  },
  {
    id: "porta",
    name: "พอร์ตา",
    en: "PORTA 400",
    swatch: "linear-gradient(160deg,#f0c9a0,#c4846a 55%,#6d5348)",
    grade: {
      exposure: 0.08,
      contrast: -0.06,
      temperature: 0.3,
      tint: 0.06,
      shadows: 0.2,
      highlights: -0.14,
      saturation: -0.1,
      fade: 0.1,
      grain: 0.22,
      vignette: 0.16,
      shadowTone: 0.4,
      highlightTone: -0.12,
    },
  },
  {
    id: "night",
    name: "ไนท์",
    en: "NIGHT 800",
    swatch: "linear-gradient(160deg,#1c2430,#8a5a3a 60%,#e7b15a)",
    grade: {
      exposure: 0.1,
      contrast: 0.22,
      temperature: 0.14,
      tint: -0.05,
      fade: 0.04,
      grain: 0.5,
      saturation: -0.05,
      shadows: 0.08,
      highlightTone: -0.4,
      shadowTone: 0.45,
      halation: 0.42,
      vignette: 0.32,
    },
  },
  {
    id: "amber",
    name: "แอมเบอร์",
    en: "AMBER",
    swatch: "linear-gradient(160deg,#e7d3a1,#b86a3c 50%,#6a4a32)",
    grade: {
      exposure: 0.02,
      contrast: -0.18,
      fade: 0.32,
      temperature: 0.16,
      tint: 0.12,
      saturation: -0.34,
      grain: 0.66,
      leak: 0.6,
      dust: 0.5,
      vignette: 0.4,
      shadowTone: 0.25,
    },
  },
  {
    id: "graphite",
    name: "กราไฟต์",
    en: "GRAPHITE",
    swatch: "linear-gradient(160deg,#f2f2f0,#6e6e6a 45%,#161616)",
    grade: {
      saturation: -1,
      vibrance: 0,
      contrast: 0.3,
      grain: 0.36,
      blacks: 0.08,
      vignette: 0.32,
      fade: 0.05,
      temperature: 0,
      tint: 0,
    },
  },
  {
    id: "golden",
    name: "โกลด์",
    en: "GOLDEN",
    swatch: "linear-gradient(160deg,#f6d48a,#e0903a 55%,#8a4b28)",
    grade: {
      exposure: 0.14,
      temperature: 0.46,
      shadows: 0.18,
      highlights: -0.1,
      saturation: 0.06,
      vibrance: 0.12,
      vignette: 0.22,
      grain: 0.16,
      shadowTone: 0.5,
    },
  },
  {
    id: "coast",
    name: "โคสต์",
    en: "COAST",
    swatch: "linear-gradient(160deg,#d5e4ea,#7ea3b0 50%,#35505c)",
    grade: {
      temperature: -0.32,
      tint: 0.04,
      contrast: 0.04,
      saturation: -0.08,
      highlights: -0.18,
      fade: 0.12,
      grain: 0.18,
      vignette: 0.16,
      highlightTone: -0.28,
    },
  },
];

export function gradeFromLook(id: LookId) {
  const look = LOOKS.find((l) => l.id === id) ?? LOOKS[0];
  return makeGrade({ ...look.grade, look: look.id });
}

function smoothstep(e0: number, e1: number, x: number) {
  const t = clamp((x - e0) / (e1 - e0), 0, 1);
  return t * t * (3 - 2 * t);
}

function hash(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function hslOf(r: number, g: number, b: number) {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (d < 1e-5) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  h *= 60;
  if (h < 0) h += 360;
  return { h, s, l };
}

function rgbOf(h: number, s: number, l: number) {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hp = h / 60;
  const x = c * (1 - Math.abs((hp % 2) - 1));
  let r = 0;
  let g = 0;
  let b = 0;
  if (hp < 1) [r, g, b] = [c, x, 0];
  else if (hp < 2) [r, g, b] = [x, c, 0];
  else if (hp < 3) [r, g, b] = [0, c, x];
  else if (hp < 4) [r, g, b] = [0, x, c];
  else if (hp < 5) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];
  const m = l - c / 2;
  return [r + m, g + m, b + m];
}

function hueDist(a: number, b: number) {
  const d = Math.abs(a - b) % 360;
  return d > 180 ? 360 - d : d;
}

function nearestChannel(h: number): { id: HslChannel; dist: number } {
  let best: HslChannel = "red";
  let dist = 999;
  for (const ch of HSL_CHANNELS) {
    const d = hueDist(h, HUE_CENTER[ch.id]);
    if (d < dist) {
      dist = d;
      best = ch.id;
    }
  }
  return { id: best, dist };
}

function downsampleLum(src: Uint8ClampedArray, W: number, H: number, sw: number, sh: number) {
  const map = new Float32Array(sw * sh);
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      const sx = Math.min(W - 1, Math.floor(((x + 0.5) * W) / sw));
      const sy = Math.min(H - 1, Math.floor(((y + 0.5) * H) / sh));
      const i = (sy * W + sx) * 4;
      const r = src[i] ?? 0;
      const g = src[i + 1] ?? 0;
      const b = src[i + 2] ?? 0;
      map[y * sw + x] = (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
    }
  }
  const blurred = new Float32Array(map.length);
  const rad = 2;
  for (let y = 0; y < sh; y++) {
    for (let x = 0; x < sw; x++) {
      let acc = 0;
      let n = 0;
      for (let oy = -rad; oy <= rad; oy++) {
        for (let ox = -rad; ox <= rad; ox++) {
          const xx = clamp(x + ox, 0, sw - 1);
          const yy = clamp(y + oy, 0, sh - 1);
          acc += map[yy * sw + xx] ?? 0;
          n++;
        }
      }
      blurred[y * sw + x] = acc / n;
    }
  }
  return { blurred, sw, sh };
}

export function applyGrade(image: ImageData, grade: Grade) {
  const { data, width: W, height: H } = image;
  const src = new Uint8ClampedArray(data);
  const exp = Math.pow(2, grade.exposure);
  const cMul = 1 + grade.contrast;
  const satMul = 1 + grade.saturation;
  const hslActive = HSL_CHANNELS.some((ch) => {
    const a = grade.hsl[ch.id];
    return Math.abs(a.h) + Math.abs(a.s) + Math.abs(a.l) > 0.01;
  });
  const soft =
    Math.abs(grade.halation) > 0.01 || Math.abs(grade.glow) > 0.01
      ? downsampleLum(src, W, H, Math.max(12, Math.round(W / 12)), Math.max(12, Math.round(H / 12)))
      : null;

  const out = data;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const p = (y * W + x) * 4;
      let r = (src[p] ?? 0) / 255;
      let g = (src[p + 1] ?? 0) / 255;
      let b = (src[p + 2] ?? 0) / 255;
      r *= exp;
      g *= exp;
      b *= exp;
      r += grade.temperature * 0.14;
      b -= grade.temperature * 0.14;
      g += grade.tint * 0.08;
      r -= grade.tint * 0.03;
      b -= grade.tint * 0.03;

      const y0 = clamp(0.2126 * r + 0.7152 * g + 0.0722 * b, 0, 1.4);
      const sh = (1 - smoothstep(0, 0.55, y0)) * grade.shadows * 0.32;
      const hi = smoothstep(0.45, 1, y0) * grade.highlights * 0.32;
      r += sh + hi;
      g += sh + hi;
      b += sh + hi;

      r = (r - 0.5) * cMul + 0.5;
      g = (g - 0.5) * cMul + 0.5;
      b = (b - 0.5) * cMul + 0.5;

      const blackPoint = grade.blacks * 0.18;
      const whitePoint = 1 - grade.whites * 0.16;
      const span = Math.max(0.25, whitePoint - blackPoint);
      r = (r - blackPoint) / span;
      g = (g - blackPoint) / span;
      b = (b - blackPoint) / span;

      const fade = grade.fade;
      r = r * (1 - fade * 0.42) + fade * 0.12;
      g = g * (1 - fade * 0.42) + fade * 0.1;
      b = b * (1 - fade * 0.42) + fade * 0.08;

      const y1 = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      const maxc = Math.max(r, g, b);
      const minc = Math.min(r, g, b);
      const vib = 1 + grade.vibrance * (1 - clamp(maxc - minc, 0, 1));
      const sat = satMul * vib;
      r = y1 + (r - y1) * sat;
      g = y1 + (g - y1) * sat;
      b = y1 + (b - y1) * sat;

      const y2 = clamp(0.2126 * r + 0.7152 * g + 0.0722 * b, 0, 1);
      if (y2 < 0.5 && grade.shadowTone) {
        const m = (0.5 - y2) * 2 * 0.22 * Math.abs(grade.shadowTone);
        if (grade.shadowTone > 0) {
          r += m;
          b -= m * 0.45;
        } else {
          b += m;
          r -= m * 0.3;
        }
      } else if (y2 >= 0.5 && grade.highlightTone) {
        const m = (y2 - 0.5) * 2 * 0.2 * Math.abs(grade.highlightTone);
        if (grade.highlightTone > 0) {
          r += m;
          g += m * 0.25;
        } else {
          b += m;
          g += m * 0.15;
        }
      }

      if (hslActive) {
        const hsl = hslOf(clamp(r, 0, 1), clamp(g, 0, 1), clamp(b, 0, 1));
        if (hsl.s > 0.05) {
          const near = nearestChannel(hsl.h);
          if (near.dist < 38) {
            const adj = grade.hsl[near.id];
            const w = 1 - near.dist / 38;
            const nh = (hsl.h + adj.h * 28 * w + 360) % 360;
            const ns = clamp(hsl.s * (1 + adj.s * w), 0, 1);
            const nl = clamp(hsl.l + adj.l * 0.22 * w, 0, 1);
            const rgb = rgbOf(nh, ns, nl);
            r = rgb[0] ?? r;
            g = rgb[1] ?? g;
            b = rgb[2] ?? b;
          }
        }
      }

      if (soft) {
        const sx = Math.min(soft.sw - 1, Math.floor(((x + 0.5) * soft.sw) / W));
        const sy = Math.min(soft.sh - 1, Math.floor(((y + 0.5) * soft.sh) / H));
        const glow = soft.blurred[sy * soft.sw + sx] ?? 0;
        const halo = Math.max(0, glow - 0.45) * grade.halation;
        r += halo * 0.55;
        g += halo * 0.12;
        b += glow * grade.glow * 0.18;
        g += glow * grade.glow * 0.16;
        b += glow * grade.glow * 0.14;
      }

      const nx = x / W - 0.5;
      const ny = y / H - 0.5;
      const vig = Math.sqrt(nx * nx * 1.15 + ny * ny) * 1.35;
      const vAmt = clamp(vig, 0, 1) * grade.vignette * 0.72;
      r *= 1 - vAmt;
      g *= 1 - vAmt;
      b *= 1 - vAmt;

      if (grade.leak > 0.01) {
        const ld = Math.max(0, 1 - Math.hypot(x / W - 0.08, y / H - 0.02) * 1.15);
        const leak = ld * ld * grade.leak * 0.55;
        r += leak * 0.85;
        g += leak * 0.35;
        b += leak * 0.05;
        const ld2 = Math.max(0, 1 - Math.hypot(x / W - 0.95, y / H - 0.9) * 1.4);
        const leak2 = ld2 * grade.leak * 0.28;
        r += leak2 * 0.4;
        b += leak2 * 0.35;
      }

      const nseed = y * W + x;
      if (grade.dust > 0.01 && hash(nseed * 1.7) > 1 - grade.dust * 0.03) {
        const speck = hash(nseed * 3.1) > 0.5 ? 0.85 : 0.15;
        r = speck;
        g = speck * 0.95;
        b = speck * 0.85;
      }
      if (grade.grain > 0.01) {
        const gn = (hash(nseed * 9.3) - 0.5) * grade.grain * 0.42;
        r += gn;
        g += gn;
        b += gn;
      }

      out[p] = Math.round(clamp(r, 0, 1) * 255);
      out[p + 1] = Math.round(clamp(g, 0, 1) * 255);
      out[p + 2] = Math.round(clamp(b, 0, 1) * 255);
    }
  }

  if (grade.motion > 0.04) {
    const copy = new Uint8ClampedArray(out);
    const radius = Math.max(1, Math.round(grade.motion * 10));
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        let r = 0;
        let g = 0;
        let b = 0;
        let n = 0;
        for (let k = -radius; k <= radius; k++) {
          const xx = clamp(x + k, 0, W - 1);
          const i = (y * W + xx) * 4;
          r += copy[i] ?? 0;
          g += copy[i + 1] ?? 0;
          b += copy[i + 2] ?? 0;
          n++;
        }
        const p = (y * W + x) * 4;
        out[p] = r / n;
        out[p + 1] = g / n;
        out[p + 2] = b / n;
      }
    }
  }
  return image;
}

export function outputSize(aspect: number, maxEdge: number) {
  if (aspect >= 1) {
    return { w: maxEdge, h: Math.max(1, Math.round(maxEdge / aspect)) };
  }
  return { w: Math.max(1, Math.round(maxEdge * aspect)), h: maxEdge };
}

export function snapshotVisible(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  aspect: number,
  zoom: number,
  px: number,
  py: number,
  maxEdge: number,
) {
  const size = outputSize(aspect, maxEdge);
  const canvas = document.createElement("canvas");
  canvas.width = size.w;
  canvas.height = size.h;
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const vis = visibleSourceRect(srcW, srcH, aspect, zoom, px, py);
  ctx.drawImage(source, vis.x, vis.y, vis.w, vis.h, 0, 0, size.w, size.h);
  return canvas;
}

function stampDate(ctx: CanvasRenderingContext2D, w: number, h: number, created: number) {
  const d = new Date(created);
  const text = d
    .toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
    .toUpperCase();
  const size = Math.max(14, Math.round(w * 0.038));
  ctx.save();
  ctx.font = `600 ${size}px ui-monospace, SFMono-Regular, Menlo, monospace`;
  ctx.fillStyle = "rgba(226, 122, 58, 0.92)";
  ctx.textAlign = "right";
  ctx.textBaseline = "bottom";
  ctx.shadowColor = "rgba(0,0,0,0.35)";
  ctx.shadowBlur = 4;
  ctx.fillText(text, w - size * 0.7, h - size * 0.55);
  ctx.restore();
}

function paintFrame(
  photo: HTMLCanvasElement,
  style: FrameStyle,
  meta: ShotMeta,
  created: number,
) {
  if (style === "plain") return photo;
  const pad = style === "paper" || style === "specs" ? 0.07 : style === "negative" ? 0.1 : 0.075;
  const bottomExtra = style === "paper" || style === "specs" ? 0.11 : style === "negative" ? 0.02 : 0.01;
  const bw = Math.round(photo.width * pad);
  const top = Math.round(photo.height * pad);
  const bot = Math.round(photo.height * (pad + bottomExtra));
  const canvas = document.createElement("canvas");
  canvas.width = photo.width + bw * 2;
  canvas.height = photo.height + top + bot;
  const ctx = canvas.getContext("2d");
  if (!ctx) return photo;

  if (style === "white" || style === "specs") ctx.fillStyle = "#f7f4ee";
  else if (style === "paper") ctx.fillStyle = "#efe6d6";
  else ctx.fillStyle = "#0a0a0a";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  if (style === "paper") {
    for (let i = 0; i < 90; i++) {
      const hx = Math.abs(Math.sin(i * 12.9898) * 43758.5453);
      const hy = Math.abs(Math.sin(i * 78.233) * 24634.6345);
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = i % 2 ? "#8a7352" : "#fffaf2";
      ctx.fillRect((hx % 1) * canvas.width, (hy % 1) * canvas.height, 1.4, 1.4);
    }
    ctx.globalAlpha = 1;
  }

  if (style === "negative") {
    ctx.fillStyle = "#f0d48a";
    const holeH = Math.max(8, Math.round(canvas.height * 0.028));
    const holeW = Math.max(6, Math.round(bw * 0.42));
    for (let y = holeH; y < canvas.height - holeH; y += holeH * 2.3) {
      roundRect(ctx, bw * 0.28, y, holeW, holeH, 2);
      roundRect(ctx, canvas.width - bw * 0.28 - holeW, y, holeW, holeH, 2);
      ctx.fill();
    }
    ctx.font = `600 ${Math.max(11, Math.round(bw * 0.34))}px ui-monospace, monospace`;
    ctx.fillText("FRAMECOACH  400", bw + 8, Math.max(16, top * 0.62));
  }

  ctx.drawImage(photo, bw, top);

  if (style === "specs" || style === "paper") {
    ctx.fillStyle = style === "paper" ? "#6d6458" : "#2a2926";
    const size = Math.max(12, Math.round(photo.width * 0.032));
    ctx.font = `500 ${size}px ui-sans-serif, system-ui, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const caption = `FRAMECOACH   ${meta.focal}mm   ${meta.shutter}   ISO ${meta.iso}`;
    ctx.fillText(caption, canvas.width / 2, canvas.height - bot * 0.58);
    ctx.font = `500 ${Math.round(size * 0.82)}px ui-sans-serif, system-ui, sans-serif`;
    ctx.fillStyle = "#8a8174";
    const when = new Date(created)
      .toLocaleDateString("en-GB", { day: "2-digit", month: "short", year: "numeric" })
      .toUpperCase();
    ctx.fillText(when, canvas.width / 2, canvas.height - bot * 0.28);
  }
  return canvas;
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function renderFinal(
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  aspect: number,
  zoom: number,
  px: number,
  py: number,
  grade: Grade,
  frame: FrameStyle,
  dateStamp: boolean,
  meta: ShotMeta,
  created: number,
  maxEdge: number,
) {
  const photo = snapshotVisible(source, srcW, srcH, aspect, zoom, px, py, maxEdge);
  const ctx = photo.getContext("2d");
  if (!ctx) return photo;
  const image = ctx.getImageData(0, 0, photo.width, photo.height);
  applyGrade(image, grade);
  ctx.putImageData(image, 0, 0);
  if (dateStamp) stampDate(ctx, photo.width, photo.height, created);
  return paintFrame(photo, frame, meta, created);
}

export function canvasToJpeg(canvas: HTMLCanvasElement, quality = 0.82) {
  return canvas.toDataURL("image/jpeg", quality);
}

export function loadImage(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("โหลดภาพไม่สำเร็จ"));
    img.src = src;
  });
}

export function liveFilter(exposure: number, contrast: number, temperature: number) {
  const brightness = Math.pow(2, exposure * 0.85);
  const c = 1 + contrast * 0.8;
  const warm = Math.max(0, temperature);
  const cool = Math.max(0, -temperature);
  const saturate = 1 + warm * 0.08 - cool * 0.06;
  const sepia = warm * 0.35;
  const hue = -warm * 16 + cool * 12;
  return `brightness(${brightness.toFixed(3)}) contrast(${c.toFixed(3)}) saturate(${saturate.toFixed(3)}) sepia(${sepia.toFixed(3)}) hue-rotate(${hue.toFixed(1)}deg)`;
}
