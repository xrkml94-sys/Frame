import { ChevronLeft, Trash2 } from "lucide-react";
import { makeGrade } from "@/lib/frame/grade";
import { useFrame } from "@/lib/frame/store";
import type { SavedPhoto } from "@/lib/frame/types";

export function LibraryView() {
  const photos = useFrame((s) => s.photos);
  const remove = useFrame((s) => s.remove);
  const setDraft = useFrame((s) => s.setDraft);

  function open(photo: SavedPhoto) {
    setDraft({
      base: photo.base,
      grade: { ...makeGrade(), ...photo.grade, hsl: { ...makeGrade().hsl, ...photo.grade?.hsl } },
      frame: photo.frame,
      dateStamp: photo.dateStamp,
      ratio: photo.ratio,
      meta: photo.meta,
      created: photo.created,
      existingId: photo.id,
    });
  }

  return (
    <div className="flex h-full flex-col">
      <header className="safe-t flex items-center justify-between px-3 pb-3">
        <button type="button" className="glass-btn" aria-label="กลับไปถ่าย" onClick={() => useFrame.setState({ screen: "camera" })}>
          <ChevronLeft className="size-5" />
        </button>
        <div className="text-center">
          <p className="font-display text-lg leading-none">คลัง</p>
          <p className="mt-1 text-xs text-muted">{photos.length} ภาพ</p>
        </div>
        <span className="w-11" />
      </header>
      {photos.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-3 px-8 text-center">
          <p className="font-display text-3xl">ยังไม่มีภาพ</p>
          <p className="text-sm text-muted">สแกนเฟรม กดชัตเตอร์ แล้วเก็บโทนกับกรอบไว้ที่นี่</p>
          <button type="button" className="mode-btn" data-on="true" onClick={() => useFrame.setState({ screen: "camera" })}>
            กลับไปถ่าย
          </button>
        </div>
      ) : (
        <div className="grid flex-1 grid-cols-3 content-start gap-1 overflow-y-auto px-1 pb-6">
          {photos.map((photo) => (
            <div key={photo.id} className="relative aspect-[3/4] overflow-hidden bg-bg-2">
              <button type="button" className="h-full w-full" onClick={() => open(photo)} aria-label="เปิดภาพ">
                <img src={photo.thumb || photo.base} alt="" className="h-full w-full object-cover" />
              </button>
              <button
                type="button"
                className="absolute top-1 right-1 grid size-7 place-items-center rounded-full bg-ink/80 text-fg"
                aria-label="ลบภาพ"
                onClick={() => remove(photo.id)}
              >
                <Trash2 className="size-3.5" />
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
