import { boundsOf } from "../pdf/geometry.ts";
import { LINE_HEIGHT } from "../pdf/textLayout.ts";
import { cssColor } from "./PageView.tsx";
import { TEXT_FONT, type TextDraft, textQuad } from "./textBox.ts";

interface Props {
  draft: TextDraft;
  scale: number;
  onChange(text: string): void;
  onFinish(): void;
}

/** Campo sobre a página, com a mesma aparência que o texto terá no PDF. */
export function TextInput({ draft, scale, onChange, onFinish }: Props) {
  const { left, top, right, bottom } = boundsOf(textQuad(draft));
  return (
    <textarea
      autoFocus
      aria-label="Texto a escrever"
      value={draft.text}
      wrap="off"
      spellCheck={false}
      className="absolute z-10 cursor-text resize-none overflow-hidden bg-white/70 whitespace-pre outline-2 outline-offset-4 outline-dashed outline-[#0b6b50]"
      style={{
        left: left * scale,
        top: top * scale,
        // Folga para o cursor não rolar o conteúdo ao chegar no fim da linha.
        width: (right - left + draft.size * 0.5) * scale,
        height: (bottom - top) * scale,
        font: `${draft.size * scale}px/${LINE_HEIGHT} ${TEXT_FONT}`,
        color: cssColor(draft.color),
      }}
      onFocus={(event) => event.target.setSelectionRange(draft.text.length, draft.text.length)}
      onChange={(event) => onChange(event.target.value)}
      onBlur={onFinish}
      onKeyDown={(event) => {
        if (event.key !== "Escape" && !(event.key === "Enter" && event.ctrlKey)) return;
        event.preventDefault();
        event.stopPropagation();
        onFinish();
      }}
      onPointerDown={(event) => event.stopPropagation()}
      onPointerUp={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
      onDoubleClick={(event) => event.stopPropagation()}
    />
  );
}
