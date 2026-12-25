import { useEffect, useRef, useState } from "react";
import { pdf } from "../pdf/client.ts";

interface Props {
  docId: number;
  page: number;
  /** Pixels de tela por ponto do PDF. */
  scale: number;
}

export function PageCanvas({ docId, page, scale }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    pdf
      .renderPage(docId, page, scale * devicePixelRatio)
      .then(({ width, height, pixels }) => {
        if (cancelled || !canvas.current) return;
        canvas.current.width = width;
        canvas.current.height = height;
        canvas.current.getContext("2d")?.putImageData(new ImageData(pixels, width, height), 0, 0);
        setFailed(false);
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [docId, page, scale]);

  if (failed) {
    return (
      <p className="p-4 text-sm text-[#b3261e]">Não foi possível mostrar a página {page + 1}.</p>
    );
  }
  return <canvas ref={canvas} className="absolute inset-0 size-full" />;
}
