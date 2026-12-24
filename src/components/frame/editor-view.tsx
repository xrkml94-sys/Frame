import { Capacitor } from "@capacitor/core";
import { Directory, Filesystem } from "@capacitor/filesystem";
import { Share } from "@capacitor/share";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Check, Download, RotateCcw, Share2, Trash2 } from "lucide-react";
import { canvasToJpeg, gradeFromLook, loadImage, renderFinal } from "@/lib/frame/grade";
import { useFrame } from "@/lib/frame/store";
import {
  HSL_CHANNELS,
  clamp,
  type FrameStyle,
  type Grade,
  type HslChannel,
  type LookId,
} from "@/lib/frame/types";
import { LOOKS } from "@/lib/frame/grade";

const FRAMES: { id: FrameStyle; name: string }[] = [
  { id: "plain", name: "ไร้ขอบ" },
  { id: "white", name: "ขาว" },
  { id: "paper", name: "กระดาษ" },
  { id: "black", name: "ดำ" },
  { id: "negative", name: "เนกาทีฟ" },
  { id: "specs", name: "สเปก" },
];

const TABS = ["แสง", "สี", "เอฟเฟกต์", "กรอบ"] as const;

export function EditorView() {
  const draft = useFrame((s) => s.draft);
  const setDraft = useFrame((s) => s.setDraft);
  const saveDraft = useFrame((s) => s.saveDraft);
  const remove = useFrame((s) => s.remove);
  const [tab, setTab] = useState<(typeof TABS)[number]>("แสง");
  const [preview, setPreview] = useState<string | null>(null);
  const [compare, setCompare] = useState(false);
  const [saved, setSaved] = useState(false);
  const [channel, setChannel] = useState<HslChannel>("red");
  const [swatches, setSwatches] = useState<Partial<Record<LookId, string>>>({});
  const imageRef = useRef<HTMLImageElement | null>(null);

  const [imageReady, setImageReady] = useState(0);

  useEffect(() => {
    if (!draft) {
      useFrame.setState({ screen: "camera" });
      return;
    }
    let cancel = false;
    imageRef.current = null;
    void loadImage(draft.base).then((image) => {
      if (cancel) return;
      imageRef.current = image;
      setImageReady((value) => value + 1);
    });
    return () => {
      cancel = true;
    };
  }, [draft?.base]);

  useEffect(() => {
    if (!draft || !imageReady) return;
    let cancel = false;
    const timer = window.setTimeout(() => {
      const image = imageRef.current;
      if (!image) return;
      const aspect = image.naturalWidth / image.naturalHeight;
      const canvas = renderFinal(
        image,
        image.naturalWidth,
        image.naturalHeight,
        aspect,
        1,
        0.5,
        0.5,
        draft.grade,
        draft.frame,
        draft.dateStamp,
        draft.meta,
        draft.created,
        1100,
      );
      if (!cancel) setPreview(canvasToJpeg(canvas, 0.84));
    }, 40);
    return () => {
      cancel = true;
      window.clearTimeout(timer);
    };
  }, [draft, imageReady]);

  useEffect(() => {
    if (!draft) return;
    let cancel = false;
    void (async () => {
      const image = await loadImage(draft.base);
      if (cancel) return;
      const aspect = image.naturalWidth / image.naturalHeight;
      const next: Partial<Record<LookId, string>> = {};
      for (const look of LOOKS) {
        const canvas = renderFinal(
          image,
          image.naturalWidth,
          image.naturalHeight,
          aspect,
          1,
          0.5,
          0.5,
          gradeFromLook(look.id),
          "plain",
          false,
          draft.meta,
          draft.created,
          160,
        );
        next[look.id] = canvasToJpeg(canvas, 0.68);
      }
      if (!cancel) setSwatches(next);
    })();
    return () => {
      cancel = true;
    };
  }, [draft?.base]);

  if (!draft) return null;

  function patch(partial: Partial<Grade>) {
    const current = useFrame.getState().draft;
    if (!current) return;
    setSaved(false);
    setDraft({ ...current, grade: { ...current.grade, ...partial, hsl: partial.hsl ?? current.grade.hsl } });
  }

  function chooseLook(id: LookId) {
    const current = useFrame.getState().draft;
    if (!current) return;
    setSaved(false);
    setDraft({ ...current, grade: gradeFromLook(id) });
  }

  async function save() {
    const current = useFrame.getState().draft;
    const image = imageRef.current;
    if (!current || !image) return;
    const aspect = image.naturalWidth / image.naturalHeight;
    const thumbCanvas = renderFinal(
      image,
      image.naturalWidth,
      image.naturalHeight,
      aspect,
      1,
      0.5,
      0.5,
      current.grade,
      current.frame,
      current.dateStamp,
      current.meta,
      current.created,
      480,
    );
    saveDraft(canvasToJpeg(thumbCanvas, 0.72));
    setSaved(true);
  }

  async function share() {
    if (!preview) return;
    if (Capacitor.isNativePlatform()) {
      try {
        const { uri } = await Filesystem.writeFile({
          path: `framecoach-${draft?.created ?? Date.now()}.jpg`,
          data: preview.split(",")[1] ?? "",
          directory: Directory.Cache,
        });
        await Share.share({ title: "Framecoach", files: [uri] });
      } catch {
        /* user closed the share sheet */
      }
      return;
    }
    const blob = await (await fetch(preview)).blob();
    const file = new File([blob], `framecoach-${draft?.created ?? Date.now()}.jpg`, { type: "image/jpeg" });
    const nav = navigator as Navigator & { canShare?: (data: ShareData) => boolean };
    if (nav.share && nav.canShare?.({ files: [file] })) {
      await nav.share({ files: [file], title: "Framecoach" });
      return;
    }
    const link = document.createElement("a");
    link.href = preview;
    link.download = file.name;
    link.click();
  }

  const grade = draft.grade;
  const hsl = grade.hsl[channel];

  return (
    <div className="flex h-full flex-col">
      <header className="safe-t flex items-center justify-between px-4 pb-2">
        <button type="button" className="text-sm text-muted" onClick={() => useFrame.setState({ screen: "camera", draft: null })}>
          ถ่ายใหม่
        </button>
        <p className="font-display text-lg">แล็บ</p>
        <button type="button" className="text-sm text-brass" onClick={() => void save()}>
          {saved ? "เก็บแล้ว" : "บันทึก"}
        </button>
      </header>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-5">
        <img
          src={compare ? draft.base : (preview ?? draft.base)}
          alt="ภาพหลังปรับโทน"
          className="max-h-full max-w-full rounded-sm object-contain"
        />
        <button
          type="button"
          className="glass-btn absolute right-4 bottom-3"
          aria-label="เทียบกับต้นฉบับ"
          onPointerDown={() => setCompare(true)}
          onPointerUp={() => setCompare(false)}
          onPointerLeave={() => setCompare(false)}
        >
          <RotateCcw className="size-4" />
        </button>
      </div>
      <div className="safe-b border-t border-line bg-bg px-3 pt-3">
        <div className="mb-3 flex gap-2 overflow-x-auto pb-1">
          {LOOKS.map((look) => (
            <button key={look.id} type="button" className="look-card" data-on={grade.look === look.id} onClick={() => chooseLook(look.id)}>
              <span className="swatch" style={{ "--swatch": look.swatch } as CSSProperties}>
                {swatches[look.id] ? <img src={swatches[look.id]} alt="" className="h-full w-full object-cover" /> : null}
              </span>
              <span className="block text-xs text-fg">{look.name}</span>
              <span className="block text-xs tracking-widest text-muted">{look.en}</span>
            </button>
          ))}
        </div>
        <div className="mb-3 flex gap-1">
          {TABS.map((item) => (
            <button key={item} type="button" className="mode-btn" data-on={tab === item} onClick={() => setTab(item)}>
              {item}
            </button>
          ))}
        </div>
        <div className="max-h-44 overflow-y-auto pr-1">
          {tab === "แสง" ? (
            <>
              <Slider label="แสง" value={grade.exposure} min={-2} max={2} onChange={(exposure) => patch({ exposure })} />
              <Slider label="คอนทราสต์" value={grade.contrast} min={-1} max={1} onChange={(contrast) => patch({ contrast })} />
              <Slider label="ไฮไลต์" value={grade.highlights} min={-1} max={1} onChange={(highlights) => patch({ highlights })} />
              <Slider label="เงา" value={grade.shadows} min={-1} max={1} onChange={(shadows) => patch({ shadows })} />
              <Slider label="ขาว" value={grade.whites} min={-1} max={1} onChange={(whites) => patch({ whites })} />
              <Slider label="ดำ" value={grade.blacks} min={-1} max={1} onChange={(blacks) => patch({ blacks })} />
              <Slider label="เฟด" value={grade.fade} min={0} max={1} onChange={(fade) => patch({ fade })} />
              <Slider label="อุณหภูมิ" value={grade.temperature} min={-1} max={1} onChange={(temperature) => patch({ temperature })} />
              <Slider label="ทินต์" value={grade.tint} min={-1} max={1} onChange={(tint) => patch({ tint })} />
            </>
          ) : null}
          {tab === "สี" ? (
            <>
              <Slider label="ความอิ่มสี" value={grade.saturation} min={-1} max={1} onChange={(saturation) => patch({ saturation })} />
              <Slider label="ความสด" value={grade.vibrance} min={-1} max={1} onChange={(vibrance) => patch({ vibrance })} />
              <Slider label="โทนเงา" value={grade.shadowTone} min={-1} max={1} onChange={(shadowTone) => patch({ shadowTone })} />
              <Slider label="โทนไฮไลต์" value={grade.highlightTone} min={-1} max={1} onChange={(highlightTone) => patch({ highlightTone })} />
              <div className="mb-2 flex flex-wrap gap-1">
                {HSL_CHANNELS.map((item) => (
                  <button key={item.id} type="button" className="chip" data-on={channel === item.id} onClick={() => setChannel(item.id)}>
                    {item.label}
                  </button>
                ))}
              </div>
              <Slider
                label="ฮิว"
                value={hsl.h}
                min={-1}
                max={1}
                onChange={(h) => patch({ hsl: { ...grade.hsl, [channel]: { ...hsl, h } } })}
              />
              <Slider
                label="อิ่มตัว"
                value={hsl.s}
                min={-1}
                max={1}
                onChange={(s) => patch({ hsl: { ...grade.hsl, [channel]: { ...hsl, s } } })}
              />
              <Slider
                label="สว่าง"
                value={hsl.l}
                min={-1}
                max={1}
                onChange={(l) => patch({ hsl: { ...grade.hsl, [channel]: { ...hsl, l } } })}
              />
            </>
          ) : null}
          {tab === "เอฟเฟกต์" ? (
            <>
              <Slider label="เกรน" value={grade.grain} min={0} max={1} onChange={(grain) => patch({ grain })} />
              <Slider label="ฮาเลชัน" value={grade.halation} min={0} max={1} onChange={(halation) => patch({ halation })} />
              <Slider label="โกลว์" value={grade.glow} min={0} max={1} onChange={(glow) => patch({ glow })} />
              <Slider label="วินเยต" value={grade.vignette} min={0} max={1} onChange={(vignette) => patch({ vignette })} />
              <Slider label="แสงรั่ว" value={grade.leak} min={0} max={1} onChange={(leak) => patch({ leak })} />
              <Slider label="ฝุ่น" value={grade.dust} min={0} max={1} onChange={(dust) => patch({ dust })} />
              <Slider label="เบลอการเคลื่อน" value={grade.motion} min={0} max={1} onChange={(motion) => patch({ motion })} />
            </>
          ) : null}
          {tab === "กรอบ" ? (
            <>
              <div className="mb-3 grid grid-cols-3 gap-2">
                {FRAMES.map((item) => (
                  <button key={item.id} type="button" className="chip" data-on={draft.frame === item.id} onClick={() => { setSaved(false); setDraft({ ...draft, frame: item.id }); }}>
                    {item.name}
                  </button>
                ))}
              </div>
              <button
                type="button"
                className="chip"
                data-on={draft.dateStamp}
                onClick={() => { setSaved(false); setDraft({ ...draft, dateStamp: !draft.dateStamp }); }}
              >
                ประทับวันที่
              </button>
            </>
          ) : null}
        </div>
        <div className="mt-3 flex items-center justify-between">
          <button
            type="button"
            className="text-sm text-muted"
            onClick={() => {
              if (draft.existingId) remove(draft.existingId);
              useFrame.setState({ screen: "camera", draft: null });
            }}
          >
            <Trash2 className="mr-1 inline size-4" /> ลบ
          </button>
          <div className="flex gap-2">
            <button type="button" className="glass-btn" aria-label="ดาวน์โหลดหรือแชร์" onClick={() => void share()}>
              {Capacitor.isNativePlatform() || typeof navigator.share === "function" ? <Share2 className="size-4" /> : <Download className="size-4" />}
            </button>
            <button type="button" className="glass-btn" data-on={saved} aria-label="บันทึกเข้าคลัง" onClick={() => void save()}>
              {saved ? <Check className="size-4" /> : <Download className="size-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

function Slider({
  label,
  value,
  min,
  max,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="mb-3 block">
      <span className="mb-1 flex justify-between text-xs text-muted">
        <span>{label}</span>
        <span className="text-fg">{clamp(value, min, max).toFixed(2)}</span>
      </span>
      <input className="fc-range" type="range" min={min} max={max} step={0.01} value={value} onChange={(event) => onChange(Number(event.target.value))} />
    </label>
  );
}
