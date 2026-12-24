export type RatioId = "3:4" | "4:5" | "1:1" | "9:16";
export type FrameStyle = "plain" | "white" | "paper" | "black" | "negative" | "specs";
export type LookId = "studio" | "porta" | "night" | "amber" | "graphite" | "golden" | "coast";
export type HslChannel = "red" | "orange" | "yellow" | "green" | "aqua" | "blue";
export type Mode = "scan" | "draw" | "pose";
export type SourceKind = "demo" | "camera" | "file";

export type Box = { x: number; y: number; w: number; h: number };

export type HslAdj = { h: number; s: number; l: number };

export type Grade = {
  look: LookId;
  exposure: number;
  contrast: number;
  highlights: number;
  shadows: number;
  whites: number;
  blacks: number;
  fade: number;
  temperature: number;
  tint: number;
  saturation: number;
  vibrance: number;
  grain: number;
  vignette: number;
  halation: number;
  glow: number;
  leak: number;
  dust: number;
  motion: number;
  shadowTone: number;
  highlightTone: number;
  hsl: Record<HslChannel, HslAdj>;
};

export type ShotMeta = {
  zoom: number;
  ev: number;
  iso: number;
  shutter: string;
  focal: number;
  scene: string;
};

export type SavedPhoto = {
  id: string;
  created: number;
  base: string;
  thumb: string;
  grade: Grade;
  frame: FrameStyle;
  dateStamp: boolean;
  ratio: RatioId;
  meta: ShotMeta;
};

export type Draft = {
  base: string;
  grade: Grade;
  frame: FrameStyle;
  dateStamp: boolean;
  ratio: RatioId;
  meta: ShotMeta;
  created: number;
  existingId?: string;
};

export const RATIOS: { id: RatioId; label: string; aspect: number }[] = [
  { id: "3:4", label: "3:4", aspect: 3 / 4 },
  { id: "4:5", label: "4:5", aspect: 4 / 5 },
  { id: "1:1", label: "1:1", aspect: 1 },
  { id: "9:16", label: "9:16", aspect: 9 / 16 },
];

export const SHUTTERS = [
  { label: "1/1000", seconds: 1 / 1000 },
  { label: "1/500", seconds: 1 / 500 },
  { label: "1/250", seconds: 1 / 250 },
  { label: "1/125", seconds: 1 / 125 },
  { label: "1/60", seconds: 1 / 60 },
  { label: "1/30", seconds: 1 / 30 },
];

export const ISOS = [100, 200, 400, 800, 1600];

export const DEMOS = [
  { id: "cafe", src: "/demo/cafe.jpg", name: "คาเฟ่" },
  { id: "street", src: "/demo/street.jpg", name: "ซอย" },
  { id: "still", src: "/demo/still.jpg", name: "นิ่ง" },
  { id: "beach", src: "/demo/beach.jpg", name: "ทะเล" },
] as const;

export const HSL_CHANNELS: { id: HslChannel; label: string }[] = [
  { id: "red", label: "แดง" },
  { id: "orange", label: "ส้ม" },
  { id: "yellow", label: "เหลือง" },
  { id: "green", label: "เขียว" },
  { id: "aqua", label: "ฟ้า" },
  { id: "blue", label: "น้ำเงิน" },
];

export function clamp(n: number, a: number, b: number) {
  return Math.max(a, Math.min(b, n));
}

export function aspectOf(id: RatioId) {
  return RATIOS.find((r) => r.id === id)?.aspect ?? 3 / 4;
}
