import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { type MouseEvent, useRef } from "react";
import type { PageSize } from "../pdf/types.ts";
import { PageCanvas } from "../shared/PageCanvas.tsx";
import { plural } from "../shared/plural.ts";
import { useVisible } from "../shared/useVisible.ts";
import type { MergePage } from "./pages.ts";

const THUMBNAIL = { width: 136, height: 176 };

interface Props {
  item: MergePage;
  size: PageSize;
  fileName: string;
  position: number;
  selected: boolean;
  /** Quantas páginas vão junto ao arrastar esta. */
  movingCount: number;
  /** Outra página está sendo arrastada e leva esta junto. */
  following: boolean;
  disabled: boolean;
  onSelect(event: MouseEvent): void;
  onRemove(): void;
}

export function PageCard(props: Props) {
  const { item, size, fileName, position, selected, movingCount, following, disabled } = props;
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: item.id,
    disabled,
  });
  const thumbnail = useRef<HTMLSpanElement>(null);
  const visible = useVisible(thumbnail);
  const scale = Math.min(THUMBNAIL.width / size.width, THUMBNAIL.height / size.height);
  const label = `página ${item.page + 1} de ${fileName}`;

  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Translate.toString(transform), transition }}
      className={`relative rounded-lg border bg-surface ${selected ? "border-action ring-2 ring-action" : "border-line"} ${isDragging ? "z-10 shadow-xl" : ""} ${following ? "opacity-40" : ""}`}
    >
      <button
        type="button"
        {...attributes}
        {...listeners}
        aria-label={`Posição ${position}: ${label}`}
        aria-pressed={selected}
        disabled={disabled}
        onClick={props.onSelect}
        className="flex w-full cursor-grab touch-manipulation flex-col items-center gap-2 rounded-lg p-2 select-none [-webkit-touch-callout:none] sm:p-3 active:cursor-grabbing"
      >
        <span ref={thumbnail} className="flex items-center justify-center" style={THUMBNAIL}>
          <span
            className="relative block bg-white shadow-md"
            style={{ width: size.width * scale, height: size.height * scale }}
          >
            {visible && <PageCanvas docId={item.docId} page={item.page} scale={scale} />}
          </span>
        </span>
        <span className="w-full text-left">
          <span className="block text-sm font-semibold">{position}</span>
          <span className="block truncate text-xs text-muted" title={fileName}>
            {fileName}
          </span>
          <span className="block text-xs text-muted">página {item.page + 1}</span>
        </span>
      </button>
      {isDragging && movingCount > 1 && (
        <span className="absolute -top-2 -left-2 rounded-full bg-action px-2.5 py-1 text-xs font-semibold text-on-action">
          {plural(movingCount, "página", "páginas")}
        </span>
      )}
      <button
        type="button"
        onClick={props.onRemove}
        disabled={disabled}
        aria-label={`Remover ${label}`}
        title="Remover página"
        className="absolute top-1.5 right-1.5 flex size-7 items-center justify-center rounded-full border border-line bg-surface text-muted hover:border-danger hover:text-danger disabled:hidden"
      >
        <svg viewBox="0 0 12 12" className="size-3" aria-hidden="true">
          <path d="M2 2l8 8M10 2l-8 8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
        </svg>
      </button>
    </li>
  );
}
