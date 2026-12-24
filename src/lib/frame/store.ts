import { create } from "zustand";
import type { Draft, SavedPhoto } from "./types";

const KEY = "framecoach.library.v1";

type Screen = "camera" | "editor" | "library";

type FrameState = {
  screen: Screen;
  photos: SavedPhoto[];
  draft: Draft | null;
  setScreen: (screen: Screen) => void;
  setDraft: (draft: Draft | null) => void;
  hydrate: () => void;
  saveDraft: (thumb?: string) => SavedPhoto | null;
  remove: (id: string) => void;
};

function persist(photos: SavedPhoto[]) {
  let list = photos.slice(0, 10);
  while (list.length) {
    try {
      localStorage.setItem(KEY, JSON.stringify(list));
      return list;
    } catch {
      list = list.slice(0, -1);
    }
  }
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore quota */
  }
  return [];
}

export const useFrame = create<FrameState>((set, get) => ({
  screen: "camera",
  photos: [],
  draft: null,
  setScreen: (screen) => set({ screen }),
  setDraft: (draft) => set({ draft, screen: draft ? "editor" : get().screen }),
  hydrate: () => {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as SavedPhoto[];
      if (Array.isArray(parsed)) set({ photos: parsed });
    } catch {
      /* ignore broken cache */
    }
  },
  saveDraft: (thumb?: string) => {
    const draft = get().draft;
    if (!draft) return null;
    const id = draft.existingId ?? `fc_${draft.created}`;
    const photo: SavedPhoto = {
      id,
      created: draft.created,
      base: draft.base,
      thumb: thumb || draft.base,
      grade: draft.grade,
      frame: draft.frame,
      dateStamp: draft.dateStamp,
      ratio: draft.ratio,
      meta: draft.meta,
    };
    const rest = get().photos.filter((p) => p.id !== id);
    const photos = persist([photo, ...rest]);
    set({ photos, draft: { ...draft, existingId: id } });
    return photos.find((p) => p.id === id) ?? photo;
  },
  remove: (id) => {
    const photos = persist(get().photos.filter((p) => p.id !== id));
    set({ photos });
  },
}));
