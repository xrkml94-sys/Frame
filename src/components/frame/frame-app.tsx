import { useEffect } from "react";
import { CameraView } from "./camera-view";
import { EditorView } from "./editor-view";
import { LibraryView } from "./library-view";
import { useFrame } from "@/lib/frame/store";

export function FrameApp() {
  const screen = useFrame((s) => s.screen);
  const hydrate = useFrame((s) => s.hydrate);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  return (
    <main className="stage-shell">
      <section className="stage" aria-label="Framecoach">
        {screen === "camera" ? <CameraView /> : null}
        {screen === "editor" ? <EditorView /> : null}
        {screen === "library" ? <LibraryView /> : null}
      </section>
    </main>
  );
}
