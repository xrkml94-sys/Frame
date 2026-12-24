import { FilesetResolver, ObjectDetector } from "@mediapipe/tasks-vision";
import type { Box } from "./types";

let detector: ObjectDetector | null = null;
export let aiState: "loading" | "ready" | "failed" = "loading";

void (async () => {
  try {
    const files = await FilesetResolver.forVisionTasks("/wasm");
    detector = await ObjectDetector.createFromOptions(files, {
      baseOptions: { modelAssetPath: "/models/detector.tflite" },
      runningMode: "IMAGE",
      scoreThreshold: 0.35,
      maxResults: 8,
    });
    aiState = "ready";
  } catch (error) {
    aiState = "failed";
    console.error("AI load failed", error);
  }
})();

/** Main subject as a 0..1 box: people first, then the largest, most confident, most central object. */
export function detectSubject(canvas: HTMLCanvasElement): { box: Box; person: boolean } | null {
  if (!detector) return null;
  let best: { box: Box; person: boolean } | null = null;
  let bestScore = 0;
  for (const found of detector.detect(canvas).detections) {
    const b = found.boundingBox;
    const category = found.categories[0];
    if (!b || !category) continue;
    const box = {
      x: b.originX / canvas.width,
      y: b.originY / canvas.height,
      w: b.width / canvas.width,
      h: b.height / canvas.height,
    };
    const person = category.categoryName === "person";
    const off = Math.hypot(box.x + box.w / 2 - 0.5, box.y + box.h / 2 - 0.5);
    const score = category.score * Math.sqrt(box.w * box.h) * (1.2 - off) * (person ? 2 : 1);
    if (score > bestScore) {
      bestScore = score;
      best = { box, person };
    }
  }
  return best;
}
