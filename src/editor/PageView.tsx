import { type MouseEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { pdf } from "../pdf/client.ts";
import { type Bounds, boundsOf, quadOf } from "../pdf/geometry.ts";
import { LINE_HEIGHT } from "../pdf/textLayout.ts";
import type { PageSize, PageText, Quad, Rgb } from "../pdf/types.ts";
import type { PendingEdit } from "./DocumentView.tsx";
import { PageCanvas } from "../shared/PageCanvas.tsx";
import {
  contains,
  positionAt,
  selectRange,
  selectWord,
  type TextPosition,
  type TextSelection,
} from "./selection.ts";
import { useVisible } from "../shared/useVisible.ts";
import { TEXT_FONT } from "./textBox.ts";

const points = ([ax, ay, bx, by, cx, cy, dx, dy]: Quad) =>
  `${ax},${ay} ${bx},${by} ${dx},${dy} ${cx},${cy}`;
export type AreaTool = "erase" | "blur";

const clamp = (value: number, max: number) => Math.max(0, Math.min(value, max));
export const cssColor = (color: Rgb) => `rgb(${color.map((c) => Math.round(c * 255)).join(" ")})`;

interface Props {
  docId: number;
  page: number;
  size: PageSize;
  scale: number;
  edits: PendingEdit[];
  selection: TextSelection | undefined;
  /** Com uma ferramenta de área, arrastar desenha um retângulo em vez de selecionar texto. */
  areaTool: AreaTool | undefined;
  /** Com a ferramenta Escrever, um clique abre um campo de texto. */
  writing: boolean;
  /** Há um texto sendo digitado: o próximo clique só o conclui. */
  typing: boolean;
  /** Campo de texto aberto nesta página. */
  textInput: ReactNode;
  /** Barra de ações, mostrada logo abaixo do trecho em foco. */
  toolbar: ReactNode;
  toolbarAnchor: Quad | undefined;
  onSelect(selection: TextSelection | undefined): void;
  onDrawArea(area: Quad): void;
  onPickEdit(id: string): void;
  onNoText(): void;
  onWrite(point: { x: number; y: number }): void;
  onMoveText(id: string, dx: number, dy: number): void;
}

export function PageView(props: Props) {
  const { docId, page, size, scale, edits, selection, areaTool, writing, toolbar } = props;
  const container = useRef<HTMLDivElement>(null);
  const drag = useRef<{
    from?: TextPosition;
    /** Texto escrito que está sendo levado para outro lugar. */
    movingId?: string;
    finishing: boolean;
    x: number;
    y: number;
    moved: boolean;
  }>(undefined);
  const [moving, setMoving] = useState<{ id: string; dx: number; dy: number }>();
  const writeOnClick = useRef(false);
  const [area, setArea] = useState<Bounds>();
  const [text, setText] = useState<PageText>();
  const visible = useVisible(container);

  useEffect(() => {
    if (!visible || text) return;
    let cancelled = false;
    pdf.getPageText(docId, page).then(
      (loaded) => {
        if (!cancelled) setText(loaded);
      },
      () => {}, // A falha da página já aparece no lugar da imagem.
    );
    return () => {
      cancelled = true;
    };
  }, [docId, page, visible, text]);

  function locate(event: MouseEvent) {
    const box = container.current!.getBoundingClientRect();
    const point = { x: (event.clientX - box.left) / scale, y: (event.clientY - box.top) / scale };
    return { point, position: text && positionAt(text, point) };
  }

  /** Retângulo entre o início do arraste e o cursor, dentro da página. */
  function areaTo(event: MouseEvent, start: { x: number; y: number }): Bounds {
    const box = container.current!.getBoundingClientRect();
    const xs = [start.x, event.clientX].map((x) => clamp((x - box.left) / scale, size.width));
    const ys = [start.y, event.clientY].map((y) => clamp((y - box.top) / scale, size.height));
    return {
      left: Math.min(...xs),
      top: Math.min(...ys),
      right: Math.max(...xs),
      bottom: Math.max(...ys),
    };
  }

  function offsetTo(event: MouseEvent, start: { x: number; y: number }) {
    return { dx: (event.clientX - start.x) / scale, dy: (event.clientY - start.y) / scale };
  }

  /** Caixa na tela, já com o deslocamento de um texto em movimento. */
  function boxStyle(quad: Quad, id?: string) {
    const { left, top, right, bottom } = boundsOf(quad);
    const { dx, dy } = moving && moving.id === id ? moving : { dx: 0, dy: 0 };
    return {
      left: (left + dx) * scale,
      top: (top + dy) * scale,
      width: (right - left) * scale,
      height: (bottom - top) * scale,
    };
  }

  const eraseStyle = "pointer-events-none absolute border border-dashed border-[#c62828] bg-white/80";
  const blurStyle = "pointer-events-none absolute bg-black/10";
  const blurFilter = { backdropFilter: `blur(${5 * scale}px)` };
  const anchor = props.toolbarAnchor && boundsOf(props.toolbarAnchor);

  return (
    <div
      ref={container}
      id={`pagina-${page + 1}`}
      role="group"
      aria-label={`Página ${page + 1}`}
      data-text-ready={text !== undefined}
      className={`relative mx-auto shrink-0 bg-white shadow-md select-none ${areaTool ? "cursor-crosshair touch-none" : "cursor-text touch-pan-y"}`}
      style={{ width: size.width * scale, height: size.height * scale }}
      onPointerDown={(event) => {
        if (event.button !== 0) return;
        const { point, position } = locate(event);
        const start = { x: event.clientX, y: event.clientY, moved: false, finishing: props.typing };
        const written = areaTool
          ? undefined
          : edits.findLast(
              (edit) => edit.kind === "write" && edit.quads.some((quad) => contains(quad, point)),
            );
        if (written || writing) {
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { ...start, movingId: written?.id };
          return;
        }
        if (!areaTool && !position) {
          if (text) props.onNoText();
          return;
        }
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { ...start, from: areaTool ? undefined : position };
      }}
      onPointerMove={(event) => {
        const current = drag.current;
        if (!current) return;
        // Tremor de um clique comum não conta como seleção.
        current.moved ||= Math.hypot(event.clientX - current.x, event.clientY - current.y) > 3;
        if (!current.moved) return;
        if (current.movingId) return setMoving({ id: current.movingId, ...offsetTo(event, current) });
        if (writing) return;
        if (!current.from) return setArea(areaTo(event, current));
        const { position } = locate(event);
        if (text && position) props.onSelect(selectRange(text, current.from, position));
      }}
      onPointerUp={(event) => {
        const current = drag.current;
        drag.current = undefined;
        setArea(undefined);
        setMoving(undefined);
        writeOnClick.current = false;
        if (!current) return;
        if (current.moved) {
          if (current.movingId) {
            const { dx, dy } = offsetTo(event, current);
            props.onMoveText(current.movingId, dx, dy);
          } else if (!current.from && areaTool) props.onDrawArea(quadOf(areaTo(event, current)));
          return;
        }
        if (writing) {
          writeOnClick.current = !current.finishing;
          return;
        }
        const { point } = locate(event);
        const picked = edits.findLast((edit) => edit.quads.some((quad) => contains(quad, point)));
        if (picked) props.onPickEdit(picked.id);
        else props.onSelect(undefined);
      }}
      onPointerCancel={() => {
        drag.current = undefined;
        setArea(undefined);
        setMoving(undefined);
      }}
      // No toque, abrir o campo antes do clique faria ele perder o foco na hora.
      onClick={(event) => {
        if (!writing || !writeOnClick.current) return;
        writeOnClick.current = false;
        const { point } = locate(event);
        const written = edits.findLast(
          (edit) => edit.kind === "write" && edit.quads.some((quad) => contains(quad, point)),
        );
        if (written) props.onPickEdit(written.id);
        else props.onWrite(point);
      }}
      onDoubleClick={(event) => {
        if (areaTool || writing) return;
        const { position } = locate(event);
        if (text && position) props.onSelect(selectWord(text, position));
      }}
    >
      {visible && <PageCanvas docId={docId} page={page} scale={scale} />}
      <svg
        viewBox={`0 0 ${size.width} ${size.height}`}
        className="pointer-events-none absolute inset-0 size-full mix-blend-multiply"
        aria-hidden="true"
      >
        {edits.map((edit) =>
          edit.quads.map((quad, index) =>
            edit.kind === "highlight" ? (
              <polygon
                key={`${edit.id}-${index}`}
                data-edit="highlight"
                points={points(quad)}
                fill={cssColor(edit.color)}
              />
            ) : edit.kind === "remove" ? (
              <g key={`${edit.id}-${index}`} data-edit="remove">
                <polygon points={points(quad)} fill="#ffc9c4" stroke="#c62828" strokeWidth="0.6" strokeDasharray="2 1.5" />
                <line
                  x1={(quad[0] + quad[4]) / 2}
                  y1={(quad[1] + quad[5]) / 2}
                  x2={(quad[2] + quad[6]) / 2}
                  y2={(quad[3] + quad[7]) / 2}
                  stroke="#c62828"
                  strokeWidth="1.2"
                />
              </g>
            ) : null,
          ),
        )}
        {selection?.quads.map((quad, index) => (
          <polygon key={index} points={points(quad)} fill="#a9cdfb" />
        ))}
      </svg>
      {/* Na ordem feita, como no arquivo: um texto pode ficar sobre uma área apagada. */}
      {edits.map((edit) => {
        if (edit.kind === "write") {
          return (
            <div
              key={edit.id}
              data-edit="write"
              className="absolute cursor-move whitespace-pre outline-offset-4 outline-[#0b6b50] hover:outline-1 hover:outline-dashed"
              style={{
                ...boxStyle(edit.quads[0]!, edit.id),
                font: `${edit.size * scale}px/${LINE_HEIGHT} ${TEXT_FONT}`,
                color: cssColor(edit.color),
              }}
            >
              {edit.text}
            </div>
          );
        }
        if (edit.kind !== "erase" && edit.kind !== "blur") return null;
        return edit.quads.map((quad, index) => (
          <div
            key={`${edit.id}-${index}`}
            data-edit={edit.kind}
            className={edit.kind === "erase" ? eraseStyle : blurStyle}
            style={{ ...boxStyle(quad), ...(edit.kind === "blur" && blurFilter) }}
          />
        ));
      })}
      {area && (
        <div
          className={areaTool === "erase" ? eraseStyle : blurStyle}
          style={{ ...boxStyle(quadOf(area)), ...(areaTool === "blur" && blurFilter) }}
        />
      )}
      {props.textInput}
      {anchor && (
        <div
          className="absolute z-20 cursor-default"
          style={{
            left: Math.max(0, Math.min(anchor.left * scale, size.width * scale - 380)),
            top: anchor.bottom * scale + 8,
            width: "max-content",
            maxWidth: Math.max(240, size.width * scale),
          }}
          // Mantém o foco no campo de texto ao usar a barra.
          onMouseDown={(event) => event.preventDefault()}
          onPointerDown={(event) => event.stopPropagation()}
          onPointerUp={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
          onDoubleClick={(event) => event.stopPropagation()}
        >
          {toolbar}
        </div>
      )}
    </div>
  );
}
