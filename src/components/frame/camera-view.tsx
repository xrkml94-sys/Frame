import { useEffect, useRef, useState } from "react";
import {
  Aperture,
  Camera,
  Grid3x3,
  ImagePlus,
  Images,
  PersonStanding,
  Scan,
  SlidersHorizontal,
  SwitchCamera,
  X,
  Zap,
} from "lucide-react";
import {
  analyzeSource,
  clampPan,
  coverBoxToView,
  planForAnchor,
  planWithTarget,
  projectSubject,
  subjectIntent,
  viewBoxToCover,
  type Plan,
  type ToneRead,
} from "@/lib/frame/analyze";
import { aiState } from "@/lib/frame/ai";
import { canvasToJpeg, gradeFromLook, liveFilter, snapshotVisible } from "@/lib/frame/grade";
import { POSE_GROUPS, POSES, PoseGlyph } from "@/lib/frame/poses";
import { useFrame } from "@/lib/frame/store";
import {
  DEMOS,
  ISOS,
  RATIOS,
  SHUTTERS,
  aspectOf,
  clamp,
  type Box,
  type Mode,
  type RatioId,
  type ShotMeta,
  type SourceKind,
} from "@/lib/frame/types";

function clickShutter() {
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return;
  const ctx = new Ctx();
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = "triangle";
  osc.frequency.value = 1640;
  gain.gain.setValueAtTime(0.0001, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.07, ctx.currentTime + 0.004);
  gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.06);
  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.07);
  osc.onended = () => void ctx.close();
}

export function CameraView() {
  const photos = useFrame((s) => s.photos);
  const setDraft = useFrame((s) => s.setDraft);
  const setScreen = useFrame((s) => s.setScreen);

  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const zoomRef = useRef(1);
  const panRef = useRef({ x: 0.5, y: 0.5 });
  const animRef = useRef(0);
  const followRef = useRef(true);
  const guidedRef = useRef(false);
  const modeRef = useRef<Mode>("scan");
  const autoZoomRef = useRef(true);
  const kindRef = useRef<SourceKind>("demo");
  const aspectRef = useRef(3 / 4);
  const intentRef = useRef<{ tx: number; ty: number; ideal: number } | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const drawStart = useRef<{ x: number; y: number } | null>(null);
  const pinchRef = useRef<{ zoom: number; dist: number } | null>(null);
  const dragRef = useRef<{ pan: { x: number; y: number }; x: number; y: number } | null>(null);
  const drawRef = useRef<Box | null>(null);
  const captureRef = useRef<() => void>(() => {});
  const scanRef = useRef<() => void>(() => {});
  const resetRef = useRef<() => void>(() => {});

  const [ratio, setRatio] = useState<RatioId>("3:4");
  const [mode, setMode] = useState<Mode>("scan");
  const [demoIndex, setDemoIndex] = useState(0);
  const [sourceKind, setSourceKind] = useState<SourceKind>("demo");
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0.5, y: 0.5 });
  const [cover, setCover] = useState<Box | null>(null);
  const [anchor, setAnchor] = useState<Box | null>(null);
  const [drawRect, setDrawRect] = useState<Box | null>(null);
  const [plan, setPlan] = useState<Plan | null>(null);
  const [guided, setGuided] = useState(false);
  const [scanning, setScanning] = useState(false);
  const [moving, setMoving] = useState(false);
  const [tone, setTone] = useState<ToneRead | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [grid, setGrid] = useState(true);
  const [autoZoom, setAutoZoom] = useState(true);
  const [autoTone, setAutoTone] = useState(true);
  const [ev, setEv] = useState(0);
  const [iso, setIso] = useState(200);
  const [shutterIdx, setShutterIdx] = useState(3);
  const [flash, setFlash] = useState(false);
  const [manual, setManual] = useState(false);
  const [poseSheet, setPoseSheet] = useState(false);
  const [poseGroup, setPoseGroup] = useState<(typeof POSE_GROUPS)[number]>("ยืน");
  const [poseId, setPoseId] = useState(POSES[0]?.id ?? "pocket");
  const [poseOpacity, setPoseOpacity] = useState(0.62);
  const [poseScale, setPoseScale] = useState(1);
  const [facing, setFacing] = useState<"environment" | "user">("environment");
  const [camError, setCamError] = useState<string | null>(null);
  const [focus, setFocus] = useState<{ x: number; y: number; n: number } | null>(null);
  const [flashing, setFlashing] = useState(false);
  const [roll, setRoll] = useState(0);
  const [levelOn, setLevelOn] = useState(false);
  const [frameBox, setFrameBox] = useState({ w: 280, h: 372, top: 76 });
  const [busy, setBusy] = useState(false);

  const aspect = aspectOf(ratio);
  const shutter = SHUTTERS[shutterIdx] ?? SHUTTERS[3];
  const pose = POSES.find((item) => item.id === poseId) ?? POSES[0];

  guidedRef.current = guided;
  modeRef.current = mode;
  autoZoomRef.current = autoZoom;
  kindRef.current = sourceKind;
  aspectRef.current = aspect;
  zoomRef.current = zoom;
  panRef.current = pan;

  const isoEv = Math.log2(iso / 100) * 0.42;
  const shutEv = Math.log2((shutter?.seconds ?? 1 / 125) / (1 / 125)) * 0.32;
  const totalEv = (autoTone && tone ? tone.exposure : 0) + ev + isoEv + shutEv;
  const filter = liveFilter(
    totalEv,
    autoTone && tone ? tone.contrast * 0.65 : 0.04,
    autoTone && tone ? tone.temperature : 0,
  );

  function sourceInfo() {
    if (kindRef.current === "camera" && videoRef.current && videoRef.current.videoWidth > 0) {
      const video = videoRef.current;
      return { el: video as CanvasImageSource, w: video.videoWidth, h: video.videoHeight };
    }
    const img = imgRef.current;
    if (img && img.naturalWidth > 0) return { el: img as CanvasImageSource, w: img.naturalWidth, h: img.naturalHeight };
    return null;
  }

  function stopStream() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  function resetFraming() {
    cancelAnimationFrame(animRef.current);
    followRef.current = true;
    intentRef.current = null;
    setZoom(1);
    setPan({ x: 0.5, y: 0.5 });
    setCover(null);
    setAnchor(null);
    setDrawRect(null);
    setPlan(null);
    setGuided(false);
    setMoving(false);
    setNote(null);
    drawRef.current = null;
  }

  function animateTo(targetZ: number, targetX: number, targetY: number) {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const fromZ = zoomRef.current;
    const from = { ...panRef.current };
    if (reduce) {
      setZoom(targetZ);
      setPan(clampPan(targetX, targetY, targetZ));
      return;
    }
    cancelAnimationFrame(animRef.current);
    const t0 = performance.now();
    setMoving(true);
    const step = (now: number) => {
      const t = Math.min(1, (now - t0) / 980);
      const e = 1 - Math.pow(1 - t, 3);
      const z = fromZ + (targetZ - fromZ) * e;
      setZoom(z);
      setPan(clampPan(from.x + (targetX - from.x) * e, from.y + (targetY - from.y) * e, z));
      if (t < 1) animRef.current = requestAnimationFrame(step);
      else setMoving(false);
    };
    animRef.current = requestAnimationFrame(step);
  }

  function goToPlan(next: Plan) {
    setPlan(next);
    setGuided(true);
    setNote(null);
    followRef.current = true;
    if (!autoZoomRef.current) return;
    if (kindRef.current === "camera") return;
    animateTo(next.zoom, next.px, next.py);
  }

  function commitDraw(rect: Box) {
    const coverBox = viewBoxToCover(rect, zoomRef.current, panRef.current.x, panRef.current.y);
    intentRef.current = null;
    setAnchor(coverBox);
    setDrawRect(null);
    goToPlan(planForAnchor(coverBox, 4));
  }

  function scan() {
    const src = sourceInfo();
    setScanning(true);
    setMode("scan");
    window.setTimeout(() => setScanning(false), 880);
    if (!src) {
      setNote("รอให้ภาพพร้อมก่อน");
      return;
    }
    if (aiState !== "ready") {
      setNote(aiState === "loading" ? "กำลังโหลด AI ลองสแกนอีกครั้ง" : "โหลด AI ไม่สำเร็จ");
      return;
    }
    const read = analyzeSource(src.el, src.w, src.h, aspectRef.current, zoomRef.current, panRef.current.x, panRef.current.y);
    setTone(read.tone);
    if (!read.cover) {
      setGuided(false);
      setPlan(null);
      setCover(null);
      intentRef.current = null;
      setNote("ยังไม่เจอตัวแบบ — ขยับเข้าใกล้แล้วสแกนอีกครั้ง");
      return;
    }
    const intent = subjectIntent(read.cover, read.skin);
    intentRef.current = intent;
    setCover(read.cover);
    setAnchor(null);
    goToPlan(planWithTarget(read.cover, intent.tx, intent.ty, intent.ideal, 4));
  }

  async function capture() {
    const src = sourceInfo();
    if (!src || busy) return;
    setBusy(true);
    if (flash) setFlashing(true);
    try {
      clickShutter();
    } catch {
      /* audio is optional */
    }
    try {
      const baseGrade = gradeFromLook("studio");
      const grade = {
        ...baseGrade,
        exposure: (autoTone && tone ? tone.exposure : 0) + ev + isoEv + shutEv,
        contrast: clamp(baseGrade.contrast + (autoTone && tone ? tone.contrast * 0.55 : 0), -1, 1),
        temperature: clamp(baseGrade.temperature + (autoTone && tone ? tone.temperature : 0), -1, 1),
        tint: clamp(baseGrade.tint + (autoTone && tone ? tone.tint : 0), -1, 1),
        grain: clamp(baseGrade.grain + (iso >= 1600 ? 0.34 : iso >= 800 ? 0.22 : iso >= 400 ? 0.1 : 0), 0, 1),
        motion: (shutter?.seconds ?? 0) >= 1 / 30 ? 0.55 : (shutter?.seconds ?? 0) >= 1 / 60 ? 0.22 : 0,
      };
      const shot = snapshotVisible(src.el, src.w, src.h, aspect, zoomRef.current, panRef.current.x, panRef.current.y, 1280);
      const meta: ShotMeta = {
        zoom: Number(zoomRef.current.toFixed(2)),
        ev: Number(totalEv.toFixed(2)),
        iso,
        shutter: shutter?.label ?? "1/125",
        focal: Math.round(26 * zoomRef.current),
        scene: sourceKind === "demo" ? (DEMOS[demoIndex]?.name ?? "ตัวอย่าง") : sourceKind === "camera" ? "กล้อง" : "นำเข้า",
      };
      setDraft({
        base: canvasToJpeg(shot, 0.86),
        grade,
        frame: "plain",
        dateStamp: false,
        ratio,
        meta,
        created: Date.now(),
      });
    } finally {
      setBusy(false);
      window.setTimeout(() => setFlashing(false), 460);
    }
  }

  captureRef.current = () => void capture();
  scanRef.current = () => scan();
  resetRef.current = () => resetFraming();

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const measure = () => {
      const rect = el.getBoundingClientRect();
      const availW = rect.width - 28;
      const availH = Math.max(180, rect.height - 300);
      let w = availW;
      let h = w / aspect;
      if (h > availH) {
        h = availH;
        w = h * aspect;
      }
      setFrameBox({ w, h, top: 64 + Math.max(0, (availH - h) / 2) });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [aspect]);

  useEffect(() => {
    if (sourceKind !== "camera") {
      stopStream();
      return;
    }
    let cancel = false;
    void (async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: { facingMode: facing, width: { ideal: 1600 }, height: { ideal: 1200 } },
        });
        if (cancel) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        stopStream();
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setCamError(null);
      } catch {
        if (!cancel) {
          setCamError("ใช้กล้องไม่ได้ — เปิดสิทธิ์กล้อง หรืออยู่กับภาพตัวอย่าง");
          setSourceKind("demo");
        }
      }
    })();
    return () => {
      cancel = true;
    };
  }, [sourceKind, facing]);

  useEffect(() => () => stopStream(), []);

  useEffect(() => {
    const timer = window.setInterval(() => {
      const src = sourceInfo();
      if (!src) return;
      const read = analyzeSource(
        src.el,
        src.w,
        src.h,
        aspectRef.current,
        zoomRef.current,
        panRef.current.x,
        panRef.current.y,
      );
      setTone(read.tone);
      const tracking =
        kindRef.current === "camera" &&
        guidedRef.current &&
        modeRef.current === "scan" &&
        intentRef.current &&
        read.cover;
      if (!tracking || !read.cover || !intentRef.current) return;
      setCover(read.cover);
      const next = planWithTarget(read.cover, intentRef.current.tx, intentRef.current.ty, intentRef.current.ideal, 4);
      setPlan(next);
      if (!autoZoomRef.current || !followRef.current) return;
      const z = zoomRef.current + (next.zoom - zoomRef.current) * 0.34;
      setZoom(z);
      setPan(
        clampPan(
          panRef.current.x + (next.px - panRef.current.x) * 0.34,
          panRef.current.y + (next.py - panRef.current.y) * 0.34,
          z,
        ),
      );
    }, 400);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    const onOrient = (event: DeviceOrientationEvent) => {
      if (typeof event.gamma === "number") setRoll(event.gamma);
    };
    window.addEventListener("deviceorientation", onOrient);
    return () => window.removeEventListener("deviceorientation", onOrient);
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const tag = (event.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      if (event.code === "Space") {
        event.preventDefault();
        captureRef.current();
      } else if (event.key === "s" || event.key === "S") scanRef.current();
      else if (event.key >= "1" && event.key <= "4") {
        setSourceKind("demo");
        setDemoIndex(Number(event.key) - 1);
        resetRef.current();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  function pointOf(event: React.PointerEvent) {
    const rect = frameRef.current?.getBoundingClientRect();
    if (!rect) return { x: 0.5, y: 0.5 };
    return {
      x: clamp((event.clientX - rect.left) / rect.width, 0, 1),
      y: clamp((event.clientY - rect.top) / rect.height, 0, 1),
    };
  }

  function onPointerDown(event: React.PointerEvent<HTMLDivElement>) {
    cancelAnimationFrame(animRef.current);
    setMoving(false);
    event.currentTarget.setPointerCapture(event.pointerId);
    const p = pointOf(event);
    pointers.current.set(event.pointerId, p);
    if (pointers.current.size >= 2) {
      const pts = [...pointers.current.values()];
      pinchRef.current = {
        zoom: zoomRef.current,
        dist: Math.hypot((pts[0]?.x ?? 0) - (pts[1]?.x ?? 0), (pts[0]?.y ?? 0) - (pts[1]?.y ?? 0)),
      };
      drawStart.current = null;
      followRef.current = false;
      return;
    }
    drawStart.current = p;
    dragRef.current = { pan: { ...panRef.current }, x: p.x, y: p.y };
  }

  function onPointerMove(event: React.PointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return;
    const p = pointOf(event);
    pointers.current.set(event.pointerId, p);
    if (pointers.current.size >= 2 && pinchRef.current && pinchRef.current.dist > 0.01) {
      const pts = [...pointers.current.values()];
      const dist = Math.hypot((pts[0]?.x ?? 0) - (pts[1]?.x ?? 0), (pts[0]?.y ?? 0) - (pts[1]?.y ?? 0));
      const z = clamp(pinchRef.current.zoom * (dist / pinchRef.current.dist), 1, 4);
      setZoom(z);
      setPan(clampPan(panRef.current.x, panRef.current.y, z));
      return;
    }
    if (!drawStart.current || !dragRef.current) return;
    const dx = p.x - drawStart.current.x;
    const dy = p.y - drawStart.current.y;
    if (modeRef.current === "draw") {
      const rect = {
        x: Math.min(drawStart.current.x, p.x),
        y: Math.min(drawStart.current.y, p.y),
        w: Math.abs(dx),
        h: Math.abs(dy),
      };
      drawRef.current = rect;
      setDrawRect(rect);
      return;
    }
    if (Math.abs(dx) + Math.abs(dy) < 0.008) return;
    followRef.current = false;
    const z = zoomRef.current;
    setPan(clampPan(dragRef.current.pan.x - dx / z, dragRef.current.pan.y - dy / z, z));
  }

  function onPointerUp(event: React.PointerEvent<HTMLDivElement>) {
    const start = drawStart.current;
    pointers.current.delete(event.pointerId);
    if (pointers.current.size > 0) return;
    const p = pointOf(event);
    if (start && Math.hypot(p.x - start.x, p.y - start.y) < 0.02) {
      setFocus({ x: p.x, y: p.y, n: Date.now() });
      void focusPoint(p.x, p.y);
      drawRef.current = null;
      setDrawRect(null);
    } else if (modeRef.current === "draw" && drawRef.current && drawRef.current.w > 0.08 && drawRef.current.h > 0.08) {
      commitDraw(drawRef.current);
      drawRef.current = null;
    }
    drawStart.current = null;
    dragRef.current = null;
    pinchRef.current = null;
  }

  async function focusPoint(x: number, y: number) {
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track?.applyConstraints) return;
    try {
      await track.applyConstraints({ advanced: [{ pointsOfInterest: [{ x, y }] }] } as unknown as MediaTrackConstraints);
    } catch {
      /* tap focus is optional */
    }
  }

  async function toggleTorch(next: boolean) {
    setFlash(next);
    const track = streamRef.current?.getVideoTracks()[0];
    if (!track?.applyConstraints) return;
    try {
      await track.applyConstraints({ advanced: [{ torch: next }] } as unknown as MediaTrackConstraints);
    } catch {
      /* torch is optional */
    }
  }

  async function enableLevel() {
    const ctor = DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> };
    if (typeof ctor.requestPermission === "function") {
      try {
        const result = await ctor.requestPermission();
        if (result !== "granted") return;
      } catch {
        return;
      }
    }
    setLevelOn((value) => !value);
  }

  const subject = cover ? projectSubject(cover, zoom, pan.x, pan.y) : null;
  const anchorView = anchor ? coverBoxToView(anchor, zoom, pan.x, pan.y) : null;
  const coach = coaching({ scanning, guided, plan, moving, mode, note, camError, roll, levelOn, zoom, pan });
  const mediaStyle: React.CSSProperties = {
    position: "absolute",
    width: `${zoom * 100}%`,
    height: `${zoom * 100}%`,
    maxWidth: "none",
    left: `${(0.5 - pan.x * zoom) * 100}%`,
    top: `${(0.5 - pan.y * zoom) * 100}%`,
    objectFit: "cover",
    filter,
  };
  const stillSrc = sourceKind === "file" && fileUrl ? fileUrl : (DEMOS[demoIndex]?.src ?? DEMOS[0].src);
  const last = photos[0];

  return (
    <div ref={stageRef} className="relative h-full w-full select-none">
      <header className="safe-t absolute inset-x-0 top-0 z-20 flex items-center justify-between px-4">
        <button type="button" className="glass-btn overflow-hidden" aria-label="คลังภาพ" onClick={() => setScreen("library")}>
          {last ? <img src={last.thumb} alt="" className="h-full w-full object-cover" /> : <Images className="size-5" />}
        </button>
        <div className="text-center">
          <p className="font-display text-lg leading-none text-fg">Framecoach</p>
          <p className="mt-1 text-xs tracking-widest text-muted">
            {formatEv(totalEv)} {Math.round(26 * zoom)}mm {shutter?.label} ISO {iso}
          </p>
        </div>
        <button type="button" className="glass-btn" data-on={flash} aria-label="แฟลช" onClick={() => void toggleTorch(!flash)}>
          <Zap className="size-5" />
        </button>
      </header>

      <div
        ref={frameRef}
        className="touch-none absolute left-1/2 overflow-hidden rounded-2xl bg-ink"
        style={{ width: frameBox.w, height: frameBox.h, top: frameBox.top, transform: "translateX(-50%)" }}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerUp}
        onPointerCancel={onPointerUp}
        onWheel={(event) => {
          followRef.current = false;
          const z = clamp(zoomRef.current * (event.deltaY < 0 ? 1.07 : 0.93), 1, 4);
          setZoom(z);
          setPan(clampPan(panRef.current.x, panRef.current.y, z));
        }}
      >
        <img ref={imgRef} src={stillSrc} alt="ภาพในช่องมอง" draggable={false} style={{ ...mediaStyle, opacity: sourceKind === "camera" ? 0 : 1 }} />
        <video ref={videoRef} playsInline muted autoPlay style={{ ...mediaStyle, opacity: sourceKind === "camera" ? 1 : 0 }} />
        {grid ? <div className="vf-grid pointer-events-none absolute inset-0" /> : null}
        {levelOn ? (
          <div
            className="pointer-events-none absolute left-1/2 top-1/2 h-px w-1/3"
            style={{
              background: Math.abs(roll) < 1.7 ? "var(--color-brass)" : "var(--color-fg)",
              transform: `translate(-50%, -50%) rotate(${clamp(-roll, -28, 28)}deg)`,
            }}
          />
        ) : null}
        {guided && plan ? (
          <div
            className="pointer-events-none absolute size-3 rounded-full border border-brass"
            style={{ left: `${plan.tx * 100}%`, top: `${plan.ty * 100}%`, transform: "translate(-50%, -50%)" }}
          />
        ) : null}
        {subject && guided && mode === "scan" ? (
          <div
            className="subject-box"
            style={{
              left: `${(subject.x - subject.w / 2) * 100}%`,
              top: `${(subject.y - subject.h / 2) * 100}%`,
              width: `${subject.w * 100}%`,
              height: `${subject.h * 100}%`,
            }}
          >
            <i />
            <i />
            <i />
            <i />
          </div>
        ) : null}
        {anchorView && guided && mode === "draw" ? (
          <div
            className="brackets"
            style={{
              left: `${anchorView.x * 100}%`,
              top: `${anchorView.y * 100}%`,
              width: `${anchorView.w * 100}%`,
              height: `${anchorView.h * 100}%`,
            }}
          >
            <i />
            <i />
            <i />
            <i />
          </div>
        ) : null}
        {drawRect && mode === "draw" ? (
          <div
            className="pointer-events-none absolute border border-dashed border-brass"
            style={{
              left: `${drawRect.x * 100}%`,
              top: `${drawRect.y * 100}%`,
              width: `${drawRect.w * 100}%`,
              height: `${drawRect.h * 100}%`,
            }}
          />
        ) : null}
        {mode === "pose" && pose ? (
          <div
            className="pointer-events-none absolute inset-x-0 bottom-0 flex justify-center text-fg"
            style={{ opacity: poseOpacity, transform: `scale(${poseScale})`, transformOrigin: "center bottom" }}
          >
            <PoseGlyph pose={pose} className="h-64 w-auto" />
          </div>
        ) : null}
        {scanning ? <div className="scanline" /> : null}
        {focus ? <div key={focus.n} className="focus-box" style={{ left: `${focus.x * 100}%`, top: `${focus.y * 100}%` }} /> : null}
        {flashing ? <div className="flash" /> : null}
        <div className="pointer-events-none absolute inset-x-0 top-3 flex justify-center px-3">
          <div className="hint-pill" data-ready={coach.aligned}>
            <span className="text-xs tracking-widest text-brass">{coach.kicker}</span>
            <span className="text-center text-sm text-fg">{coach.text}</span>
          </div>
        </div>
      </div>

      <div className="safe-b absolute inset-x-0 bottom-0 z-20 px-3">
        {sourceKind === "demo" ? (
          <div className="mb-2 flex justify-center gap-1">
            {DEMOS.map((demo, index) => (
              <button
                key={demo.id}
                type="button"
                className="chip"
                data-on={demoIndex === index}
                onClick={() => {
                  setDemoIndex(index);
                  resetFraming();
                }}
              >
                {demo.name}
              </button>
            ))}
          </div>
        ) : (
          <p className="mb-2 text-center text-xs text-muted">{sourceKind === "camera" ? "กล้องสด" : "ภาพที่นำเข้า"}</p>
        )}
        <div className="mb-2 flex items-center justify-center gap-2">
          <button type="button" className="chip" data-on={Math.abs(zoom - 1) < 0.08} onClick={() => snapZoom(1)}>
            1×
          </button>
          <button type="button" className="chip" data-on={Math.abs(zoom - 2) < 0.15} onClick={() => snapZoom(2)}>
            2×
          </button>
          <button type="button" className="chip" data-on={autoZoom} onClick={() => setAutoZoom((value) => !value)}>
            ซูมอัตโนมัติ
          </button>
          <button type="button" className="chip" data-on={autoTone} onClick={() => setAutoTone((value) => !value)}>
            โทนอัตโนมัติ
          </button>
        </div>
        <div className="mb-2 flex items-center justify-center gap-1">
          <button type="button" className="mode-btn" data-on={mode === "scan"} onClick={() => { setMode("scan"); setPoseSheet(false); }}>
            สแกน
          </button>
          <button
            type="button"
            className="mode-btn"
            data-on={mode === "draw"}
            onClick={() => {
              setMode("draw");
              setGuided(false);
              setPlan(null);
              setAnchor(null);
              setPoseSheet(false);
              setNote(null);
            }}
          >
            วาดกรอบ
          </button>
          <button type="button" className="mode-btn" data-on={mode === "pose"} onClick={() => { setMode("pose"); setPoseSheet(true); }}>
            ท่าโพส
          </button>
        </div>
        <div className="mb-2 flex items-center justify-between px-3">
          <button type="button" className="glass-btn" aria-label="สแกนฉาก" onClick={scan}>
            <Scan className="size-5" />
          </button>
          <button type="button" className="shutter" data-ready={coach.aligned} aria-label="ถ่ายภาพ" onClick={() => void capture()}>
            <i />
          </button>
          <button
            type="button"
            className="glass-btn"
            data-on={manual}
            aria-label="ตั้งค่ากล้อง"
            onClick={() => {
              setManual((value) => !value);
              setPoseSheet(false);
            }}
          >
            <SlidersHorizontal className="size-5" />
          </button>
        </div>
        <div className="mb-1 flex items-center justify-center gap-3">
          <button type="button" className="glass-btn" aria-label="นำเข้ารูป" onClick={() => fileRef.current?.click()}>
            <ImagePlus className="size-5" />
          </button>
          <button
            type="button"
            className="glass-btn"
            aria-label={sourceKind === "camera" ? "ใช้ภาพตัวอย่าง" : "เปิดกล้อง"}
            onClick={() => {
              resetFraming();
              setSourceKind((value) => (value === "camera" ? "demo" : "camera"));
            }}
          >
            {sourceKind === "camera" ? <Aperture className="size-5" /> : <Camera className="size-5" />}
          </button>
          <button
            type="button"
            className="glass-btn"
            aria-label="สลับกล้อง"
            onClick={() => {
              if (sourceKind !== "camera") setSourceKind("camera");
              setFacing((value) => (value === "environment" ? "user" : "environment"));
              resetFraming();
            }}
          >
            <SwitchCamera className="size-5" />
          </button>
          <button type="button" className="chip" onClick={() => { setRatio(nextRatio(ratio)); resetFraming(); }}>
            {ratio}
          </button>
        </div>
      </div>

      {manual ? (
        <div className="sheet safe-b">
          <div className="mb-3 flex items-center justify-between">
            <p className="text-sm">ควบคุมกล้อง</p>
            <button type="button" aria-label="ปิด" onClick={() => setManual(false)}>
              <X className="size-5" />
            </button>
          </div>
          <Field label="ชดเชยแสง" value={formatEv(ev)} min={-2} max={2} step={0.1} current={ev} onChange={setEv} />
          <p className="mb-1 text-xs text-muted">ISO</p>
          <div className="mb-3 flex flex-wrap gap-1">
            {ISOS.map((value) => (
              <button key={value} type="button" className="chip" data-on={iso === value} onClick={() => setIso(value)}>
                {value}
              </button>
            ))}
          </div>
          <p className="mb-1 text-xs text-muted">ความเร็วชัตเตอร์</p>
          <div className="mb-3 flex flex-wrap gap-1">
            {SHUTTERS.map((item, index) => (
              <button key={item.label} type="button" className="chip" data-on={shutterIdx === index} onClick={() => setShutterIdx(index)}>
                {item.label}
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-1">
            <button type="button" className="chip" data-on={grid} onClick={() => setGrid((value) => !value)}>
              <Grid3x3 className="mr-1 inline size-3.5" /> ตาราง
            </button>
            <button type="button" className="chip" data-on={levelOn} onClick={() => void enableLevel()}>
              ระดับ
            </button>
            <button type="button" className="chip" data-on={autoTone} onClick={() => setAutoTone((value) => !value)}>
              โทนอัตโนมัติ
            </button>
            <button type="button" className="chip" data-on={autoZoom} onClick={() => setAutoZoom((value) => !value)}>
              ซูมอัตโนมัติ
            </button>
          </div>
        </div>
      ) : null}

      {poseSheet && mode === "pose" ? (
        <div className="sheet safe-b">
          <div className="mb-2 flex items-center justify-between">
            <p className="flex items-center gap-2 text-sm">
              <PersonStanding className="size-4" /> ท่าโพส
            </p>
            <button type="button" aria-label="ปิด" onClick={() => setPoseSheet(false)}>
              <X className="size-5" />
            </button>
          </div>
          <div className="mb-2 flex gap-1">
            {POSE_GROUPS.map((group) => (
              <button key={group} type="button" className="chip" data-on={poseGroup === group} onClick={() => setPoseGroup(group)}>
                {group}
              </button>
            ))}
          </div>
          <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
            {POSES.filter((item) => item.group === poseGroup).map((item) => (
              <button
                key={item.id}
                type="button"
                data-on={poseId === item.id}
                className="chip flex w-20 flex-none flex-col items-center gap-1 py-2"
                onClick={() => setPoseId(item.id)}
              >
                <PoseGlyph pose={item} className="h-16 w-full" />
                <span className="text-xs">{item.name}</span>
              </button>
            ))}
          </div>
          <Field label="ความชัดของเส้น" value={poseOpacity.toFixed(2)} min={0.2} max={0.9} step={0.02} current={poseOpacity} onChange={setPoseOpacity} />
          <Field label="ขนาดท่า" value={poseScale.toFixed(2)} min={0.7} max={1.35} step={0.02} current={poseScale} onChange={setPoseScale} />
        </div>
      ) : null}

      <input
        ref={fileRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (!file) return;
          const url = URL.createObjectURL(file);
          setFileUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return url;
          });
          setSourceKind("file");
          resetFraming();
          event.target.value = "";
        }}
      />
    </div>
  );

  function snapZoom(value: number) {
    followRef.current = false;
    const next = clampPan(panRef.current.x, panRef.current.y, value);
    animateTo(value, next.x, next.y);
  }
}

function coaching(args: {
  scanning: boolean;
  guided: boolean;
  plan: Plan | null;
  moving: boolean;
  mode: Mode;
  note: string | null;
  camError: string | null;
  roll: number;
  levelOn: boolean;
  zoom: number;
  pan: { x: number; y: number };
}) {
  if (args.scanning) return { kicker: "สแกน", text: "กำลังอ่านแสง ตัวแบบ และองค์ประกอบ", aligned: false };
  if (args.note && !args.guided) return { kicker: "สแกน", text: args.note, aligned: false };
  if (!args.guided || !args.plan) {
    if (args.mode === "draw") return { kicker: "กรอบของคุณ", text: "ลากวงสิ่งที่อยากได้ แล้วปล่อย", aligned: false };
    if (args.mode === "pose") return { kicker: "ท่าโพส", text: "จับตัวแบบให้ทับเส้น แล้วกดชัตเตอร์", aligned: false };
    return { kicker: "FRAMECOACH", text: args.camError ?? "เล็งตัวแบบ แล้วกดสแกน", aligned: false };
  }
  if (args.moving) return { kicker: "อัตโนมัติ", text: "กำลังซูมและจัดเฟรม", aligned: false };
  if (args.levelOn && Math.abs(args.roll) > 3.4) {
    return { kicker: "ระดับ", text: args.roll > 0 ? "เอียงกล้องไปทางซ้าย" : "เอียงกล้องไปทางขวา", aligned: false };
  }
  if (args.plan.limitX) {
    return { kicker: "ขยับ", text: args.plan.limitDirX < 0 ? "หันกล้องไปทางซ้าย" : "หันกล้องไปทางขวา", aligned: false };
  }
  if (args.plan.limitY) {
    return { kicker: "ขยับ", text: args.plan.limitDirY < 0 ? "เงยกล้องขึ้นเล็กน้อย" : "ก้มกล้องลงเล็กน้อย", aligned: false };
  }
  const zoomClose = Math.abs(args.zoom - args.plan.zoom) < 0.1;
  const panClose = Math.abs(args.pan.x - args.plan.px) < 0.04 && Math.abs(args.pan.y - args.plan.py) < 0.04;
  if (zoomClose && panClose) return { kicker: "พร้อม", text: "พอดีแล้ว — กดชัตเตอร์", aligned: true };
  if (args.zoom + 0.1 < args.plan.zoom) return { kicker: "ซูม", text: `ซูมเข้า ${args.plan.zoom.toFixed(1)}×`, aligned: false };
  if (args.zoom - 0.1 > args.plan.zoom) {
    return { kicker: "ซูม", text: args.plan.zoom <= 1.05 ? "ถอยออกอีกนิด" : `ซูมออกเหลือ ${args.plan.zoom.toFixed(1)}×`, aligned: false };
  }
  if (Math.abs(args.pan.x - args.plan.px) >= 0.04) {
    return { kicker: "จัดเฟรม", text: args.pan.x < args.plan.px ? "หันกล้องไปทางขวา" : "หันกล้องไปทางซ้าย", aligned: false };
  }
  return { kicker: "จัดเฟรม", text: args.pan.y < args.plan.py ? "ก้มกล้องลงเล็กน้อย" : "เงยกล้องขึ้นเล็กน้อย", aligned: false };
}

function nextRatio(current: RatioId): RatioId {
  const index = RATIOS.findIndex((item) => item.id === current);
  return RATIOS[(index + 1) % RATIOS.length]?.id ?? "3:4";
}

function formatEv(value: number) {
  return `${value >= 0 ? "+" : ""}${value.toFixed(1)}`;
}

function Field({
  label,
  value,
  min,
  max,
  step,
  current,
  onChange,
}: {
  label: string;
  value: string;
  min: number;
  max: number;
  step: number;
  current: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="mb-3 block">
      <span className="mb-1 flex justify-between text-xs text-muted">
        <span>{label}</span>
        <span className="text-fg">{value}</span>
      </span>
      <input className="fc-range" type="range" min={min} max={max} step={step} value={current} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );
}
