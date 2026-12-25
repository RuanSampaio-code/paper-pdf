import { useRef } from "react";
import type { PageSize } from "../pdf/types.ts";
import { PageCanvas } from "../shared/PageCanvas.tsx";
import { useVisible } from "../shared/useVisible.ts";

const WIDTH = 104;

export function Thumbnail({ docId, page, size }: { docId: number; page: number; size: PageSize }) {
  const button = useRef<HTMLButtonElement>(null);
  const visible = useVisible(button);
  const scale = WIDTH / size.width;

  return (
    <button
      ref={button}
      type="button"
      aria-label={`Ir para a página ${page + 1}`}
      className="flex flex-col items-center gap-1 text-xs text-muted hover:text-ink"
      onClick={() => document.getElementById(`pagina-${page + 1}`)?.scrollIntoView()}
    >
      <span
        className="relative block bg-white shadow-sm"
        style={{ width: WIDTH, height: size.height * scale }}
      >
        {visible && <PageCanvas docId={docId} page={page} scale={scale} />}
      </span>
      {page + 1}
    </button>
  );
}
