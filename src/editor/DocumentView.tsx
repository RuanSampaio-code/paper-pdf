import { useEffect, useLayoutEffect, useReducer, useRef, useState } from "react";
import { pdf } from "../pdf/client.ts";
import { errorMessage } from "../pdf/errors.ts";
import { strip } from "../pdf/geometry.ts";
import type { Edit, PageSize, Rgb } from "../pdf/types.ts";
import { download } from "../shared/download.ts";
import { FilePicker, primaryButton, secondaryButton } from "../shared/FilePicker.tsx";
import { plural } from "../shared/plural.ts";
import { useFileDrop } from "../shared/useFileDrop.ts";
import { useUnloadWarning } from "../shared/useUnloadWarning.ts";
import { type History, type HistoryAction, historyReducer } from "../shared/history.ts";
import { type AreaTool, cssColor, PageView } from "./PageView.tsx";
import type { TextSelection } from "./selection.ts";
import { TEXT_SIZES, textColors, type TextDraft, textQuad } from "./textBox.ts";
import { TextInput } from "./TextInput.tsx";
import { Thumbnail } from "./Thumbnail.tsx";
import { scrollerProps } from "../shared/useVisible.ts";

export interface OpenDocument {
  docId: number;
  name: string;
  pages: PageSize[];
}

export type PendingEdit = Edit & { id: string };

/** O que a barra de ações controla: um texto selecionado ou uma edição já feita. */
type Focus = { page: number } & (
  | { kind: "text"; selection: TextSelection }
  | { kind: "edit"; id: string }
);

const listFormat = new Intl.ListFormat("pt-BR");
const CSS_PIXELS_PER_POINT = 96 / 72;
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 4;
const ZOOM_STEP = 1.25;

const highlightColors: { name: string; color: Rgb }[] = [
  { name: "amarelo", color: [1, 0.9, 0.25] },
  { name: "verde", color: [0.65, 0.95, 0.6] },
  { name: "rosa", color: [1, 0.72, 0.86] },
];

const editLabels: Record<Edit["kind"], string> = {
  remove: "Manter este texto",
  highlight: "Tirar marcação",
  erase: "Manter esta área",
  blur: "Tirar borrão",
  write: "Excluir texto",
};

type Tool = AreaTool | "write";

const tools: { tool: Tool; label: string; hint: string }[] = [
  {
    tool: "write",
    label: "Escrever",
    hint: "Clique na página para escrever. Arraste um texto escrito para mover.",
  },
  { tool: "erase", label: "Apagar área", hint: "Arraste para desenhar a área a apagar." },
  { tool: "blur", label: "Borrar área", hint: "Arraste para desenhar a área a borrar." },
];

const barButton = "rounded px-2.5 py-1.5 text-sm font-medium hover:bg-canvas";

interface Props {
  document: OpenDocument;
  active: boolean;
  /** Erro ao abrir outro arquivo por cima deste. */
  openError: string | undefined;
  onOpen(files: File[]): void;
}

export function DocumentView({ document: { docId, name, pages }, active, openError, onOpen }: Props) {
  const [history, dispatch] = useReducer(
    historyReducer as (
      state: History<PendingEdit[]>,
      action: HistoryAction<PendingEdit[]>,
    ) => History<PendingEdit[]>,
    { past: [], present: [], future: [] },
  );
  const edits = history.present;
  const [saved, setSaved] = useState(edits);
  const [draft, setDraft] = useState<TextDraft>();
  // Fechar o campo dispara outro "blur"; a referência evita concluir duas vezes.
  const openDraft = useRef<TextDraft>(undefined);
  const hasDraftText = Boolean(draft?.text.trim());
  const dirty = (edits !== saved && edits.length > 0) || hasDraftText;
  const [textStyle, setTextStyle] = useState({ size: 12, color: textColors[0]!.color });
  const [focus, setFocus] = useState<Focus>();
  const [tool, setTool] = useState<Tool>();
  const [exporting, setExporting] = useState(false);
  const [notice, setNotice] = useState<{ text: string; error?: boolean }>();
  const [zoom, setZoom] = useState(1);
  const scroller = useRef<HTMLDivElement>(null);
  const previousZoom = useRef(zoom);
  const scale = zoom * CSS_PIXELS_PER_POINT;

  const { dropping, dropProps } = useFileDrop(replaceDocument);

  // Abre em 100%, ou menor se a página não couber na largura.
  useLayoutEffect(() => {
    const widest = Math.max(...pages.map((page) => page.width)) * CSS_PIXELS_PER_POINT;
    const available = (scroller.current?.clientWidth ?? 0) - 48;
    if (available > 0) setZoom(Math.max(MIN_ZOOM, Math.min(1, available / widest)));
  }, [pages]);

  // Mantém o mesmo trecho na tela ao mudar o zoom.
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollTop *= zoom / previousZoom.current;
    previousZoom.current = zoom;
  }, [zoom]);

  useUnloadWarning(dirty);

  function replaceDocument(files: File[]) {
    if (files.length === 0) return;
    if (dirty && !confirm("Abrir outro PDF e descartar as alterações deste?")) return;
    onOpen(files);
  }

  function change(update: (current: PendingEdit[]) => PendingEdit[]) {
    dispatch({ type: "change", update });
    setFocus(undefined);
    setNotice(undefined);
  }

  function step(type: "undo" | "redo") {
    dispatch({ type });
    setFocus(undefined);
    setNotice(undefined);
  }

  function updateDraft(next: TextDraft | undefined) {
    openDraft.current = next;
    setDraft(next);
  }

  function startWriting(page: number, point: { x: number; y: number }) {
    setFocus(undefined);
    setNotice(undefined);
    // O clique marca o meio da primeira linha.
    const y = Math.max(0, point.y - textStyle.size * 0.6);
    updateDraft({ page, x: point.x, y, text: "", ...textStyle });
  }

  function rewrite(id: string) {
    const edit = edits.find((candidate) => candidate.id === id);
    if (edit?.kind !== "write") return;
    const [x, y] = edit.quads[0]!;
    setFocus(undefined);
    updateDraft({ id, page: edit.page, x, y, text: edit.text, size: edit.size, color: edit.color });
  }

  /** Conclui o campo aberto; vazio, ele some e apaga o texto que estava sendo alterado. */
  function finishWriting() {
    const finished = openDraft.current;
    if (!finished) return;
    updateDraft(undefined);
    const { id, page, size, color } = finished;
    const text = finished.text.replaceAll("\t", "    ").trimEnd();
    const previous = edits.find((edit) => edit.id === id);
    if (!text) {
      if (previous) change((current) => current.filter((edit) => edit.id !== id));
      return;
    }
    if (
      previous?.kind === "write" &&
      previous.text === text &&
      previous.size === size &&
      previous.color === color
    ) {
      return;
    }
    const edit: PendingEdit = {
      id: id ?? crypto.randomUUID(),
      kind: "write",
      page,
      text,
      size,
      color,
      quads: [textQuad({ ...finished, text })],
    };
    change((current) =>
      previous ? current.map((other) => (other.id === id ? edit : other)) : [...current, edit],
    );
  }

  function styleDraft(style: Partial<typeof textStyle>) {
    setTextStyle((current) => ({ ...current, ...style }));
    if (openDraft.current) updateDraft({ ...openDraft.current, ...style });
  }

  function resizeDraft(direction: 1 | -1) {
    const size = TEXT_SIZES[TEXT_SIZES.indexOf(draft?.size ?? 12) + direction];
    if (size) styleDraft({ size });
  }

  function moveText(id: string, dx: number, dy: number) {
    change((current) =>
      current.map((edit) => {
        if (edit.id !== id || edit.kind !== "write") return edit;
        const { width, height } = pages[edit.page]!;
        const [left, top] = edit.quads[0]!;
        // Um pedaço sempre fica na página, para dar para pegar de novo.
        const x = Math.max(0, Math.min(left + dx, width - edit.size));
        const y = Math.max(0, Math.min(top + dy, height - edit.size));
        return { ...edit, quads: [textQuad({ ...edit, x, y })] };
      }),
    );
  }

  function addEdit(style: { kind: "remove" } | { kind: "highlight"; color: Rgb }) {
    if (focus?.kind !== "text") return;
    const edit = { id: crypto.randomUUID(), page: focus.page, ...focus.selection, ...style };
    change((current) => [...current, edit]);
  }

  function blurSelection() {
    if (focus?.kind !== "text") return;
    // Um pouco menor que a seleção, para o borrão não cobrir as linhas vizinhas.
    const quads = focus.selection.quads.map((quad) => strip(quad, 0.08, 0.95));
    const edit = { id: crypto.randomUUID(), page: focus.page, kind: "blur" as const, quads };
    change((current) => [...current, edit]);
  }

  async function copy() {
    if (focus?.kind !== "text") return;
    try {
      await navigator.clipboard.writeText(focus.selection.text);
      setNotice({ text: "Texto copiado." });
    } catch {
      setNotice({ text: "O navegador não permitiu copiar o texto.", error: true });
    }
  }

  async function save() {
    setExporting(true);
    setFocus(undefined);
    setNotice(undefined);
    try {
      const result = await pdf.exportDocument(docId, edits);
      const fileName = `${name.replace(/\.pdf$/i, "")}-editado.pdf`;
      download(result.file, fileName);
      setSaved(edits);
      const warnings = [
        result.leftoverText &&
          "o texto removido ainda aparece fora das páginas (título, índice ou comentários)",
        result.coveredDrawings &&
          "um desenho maior que a área foi coberto, mas continua no arquivo",
        result.missingCharacters &&
          `estes caracteres não puderam ser escritos: ${result.missingCharacters}`,
        result.uncheckedAttachments && "o PDF tem anexos, que não foram verificados",
      ].filter(Boolean);
      setNotice(
        warnings.length > 0
          ? { text: `${fileName} foi baixado. Atenção: ${warnings.join("; ")}.`, error: true }
          : { text: `Pronto. ${fileName} foi baixado.` },
      );
    } catch (error) {
      setNotice({ text: errorMessage(error), error: true });
    } finally {
      setExporting(false);
    }
  }

  const focusedEdit = focus?.kind === "edit" ? edits.find((edit) => edit.id === focus.id) : undefined;
  const removeEdit = (id: string) =>
    change((current) => current.filter((edit) => edit.id !== id));

  // Sem lista de dependências: o atalho sempre usa o estado atual.
  useEffect(() => {
    if (!active || exporting || draft) return;
    const onKey = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const command = event.ctrlKey || event.metaKey;
      if (command && key === "z") step(event.shiftKey ? "redo" : "undo");
      else if (command && key === "y") step("redo");
      else if (command && key === "c" && focus?.kind === "text") void copy();
      else if (key === "delete" && focus?.kind === "text") addEdit({ kind: "remove" });
      else if (key === "delete" && focusedEdit?.kind === "write") removeEdit(focusedEdit.id);
      else if (key === "escape") {
        setFocus(undefined);
        setTool(undefined);
      } else return;
      event.preventDefault();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  const count = (kind: Edit["kind"], one: string, many: string) => {
    const total = edits.filter((edit) => edit.kind === kind).length;
    return total > 0 ? [plural(total, one, many)] : [];
  };
  const pending = [
    ...count("remove", "remoção", "remoções"),
    ...count("erase", "área apagada", "áreas apagadas"),
    ...count("blur", "trecho borrado", "trechos borrados"),
    ...count("write", "texto escrito", "textos escritos"),
    ...count("highlight", "marcação", "marcações"),
  ];
  const toolHint = tools.find((candidate) => candidate.tool === tool)?.hint;

  let status = "Selecione um texto para marcar, borrar ou remover. Clique duplo seleciona a palavra.";
  if (exporting) status = "Gerando o PDF…";
  else if (openError) status = openError;
  else if (notice) status = notice.text;
  else if (pending.length > 0) status = `${listFormat.format(pending)}. As mudanças só entram no arquivo ao baixar.`;
  if ((toolHint || draft) && !exporting && !notice && !openError) {
    status = draft
      ? "Digite o texto. Enter quebra a linha; Esc ou um clique fora conclui."
      : `${toolHint} Esc volta para a seleção de texto.`;
  }
  const isError = !exporting && Boolean(openError ?? notice?.error);

  const toolbar = (
    <div
      role="toolbar"
      aria-label="Ações do texto"
      className="flex flex-wrap items-center gap-1 rounded-lg border border-line bg-surface p-1 whitespace-nowrap text-ink shadow-lg"
    >
      {draft ? (
        <>
          <button
            type="button"
            aria-label="Diminuir letra"
            className={barButton}
            disabled={draft.size === TEXT_SIZES[0]}
            onClick={() => resizeDraft(-1)}
          >
            A−
          </button>
          <span className="min-w-6 text-center text-sm tabular-nums">{draft.size}</span>
          <button
            type="button"
            aria-label="Aumentar letra"
            className={barButton}
            disabled={draft.size === TEXT_SIZES.at(-1)}
            onClick={() => resizeDraft(1)}
          >
            A+
          </button>
          {textColors.map(({ name: colorName, color }) => (
            <button
              key={colorName}
              type="button"
              aria-label={`Escrever em ${colorName}`}
              title={`Escrever em ${colorName}`}
              aria-pressed={draft.color === color}
              className="m-1 size-6 rounded-full border-2 border-surface ring-1 ring-line aria-pressed:ring-2 aria-pressed:ring-action"
              style={{ background: cssColor(color) }}
              onClick={() => styleDraft({ color })}
            />
          ))}
          <button type="button" className={barButton} onClick={finishWriting}>
            Concluir
          </button>
        </>
      ) : focusedEdit ? (
        <>
          {focusedEdit.kind === "write" && (
            <button type="button" className={barButton} onClick={() => rewrite(focusedEdit.id)}>
              Alterar texto
            </button>
          )}
          <button type="button" className={barButton} onClick={() => removeEdit(focusedEdit.id)}>
            {editLabels[focusedEdit.kind]}
          </button>
        </>
      ) : (
        <>
          <span className="pl-2 text-sm text-muted">Marcar</span>
          {highlightColors.map(({ name: colorName, color }) => (
            <button
              key={colorName}
              type="button"
              aria-label={`Marcar de ${colorName}`}
              title={`Marcar de ${colorName}`}
              className="m-1 size-6 rounded-full border border-black/30"
              style={{ background: cssColor(color) }}
              onClick={() => addEdit({ kind: "highlight", color })}
            />
          ))}
          <button
            type="button"
            className={`${barButton} text-danger`}
            onClick={() => addEdit({ kind: "remove" })}
          >
            Remover
          </button>
          <button type="button" className={barButton} onClick={blurSelection}>
            Borrar
          </button>
          <button type="button" className={barButton} onClick={copy}>
            Copiar
          </button>
        </>
      )}
    </div>
  );

  return (
    <div className="flex min-h-0 flex-1 flex-col" {...dropProps}>
      {/* Em telas estreitas as ferramentas vão para uma segunda linha, que rola para o lado. */}
      <header className="flex shrink-0 flex-wrap items-center gap-2 border-b border-line bg-surface px-3 py-2 sm:px-6">
        <h1 className="min-w-0 flex-1 truncate font-semibold" title={name}>
          {name}
        </h1>
        <div className="order-last -m-1 flex w-[calc(100%+0.5rem)] items-center gap-2 overflow-x-auto p-1 lg:order-none lg:w-auto">
        {tools.map(({ tool: value, label }) => (
          <button
            key={value}
            type="button"
            aria-pressed={tool === value}
            className={`${secondaryButton} aria-pressed:border-action aria-pressed:bg-action aria-pressed:text-on-action`}
            disabled={exporting}
            onClick={() => {
              setTool(tool === value ? undefined : value);
              setFocus(undefined);
              setNotice(undefined);
            }}
          >
            {label}
          </button>
        ))}
        <FilePicker className={secondaryButton} disabled={exporting} onFiles={replaceDocument}>
          Abrir outro
        </FilePicker>
        <button
          type="button"
          className={secondaryButton}
          disabled={history.past.length === 0 || exporting}
          onClick={() => step("undo")}
        >
          Desfazer
        </button>
        <button
          type="button"
          className={secondaryButton}
          disabled={history.future.length === 0 || exporting}
          onClick={() => step("redo")}
        >
          Refazer
        </button>
        <div className="flex shrink-0 items-center">
          <button
            type="button"
            aria-label="Diminuir zoom"
            className={secondaryButton}
            disabled={zoom <= MIN_ZOOM}
            onClick={() => setZoom(Math.max(MIN_ZOOM, zoom / ZOOM_STEP))}
          >
            −
          </button>
          <span className="w-14 text-center text-sm tabular-nums">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            aria-label="Aumentar zoom"
            className={secondaryButton}
            disabled={zoom >= MAX_ZOOM}
            onClick={() => setZoom(Math.min(MAX_ZOOM, zoom * ZOOM_STEP))}
          >
            +
          </button>
        </div>
        </div>
        <button
          type="button"
          className={primaryButton}
          disabled={(edits.length === 0 && !hasDraftText) || exporting}
          onClick={save}
        >
          Baixar
        </button>
      </header>

      <div className="flex min-h-0 flex-1">
        <aside
          {...scrollerProps}
          aria-label="Páginas"
          className="hidden w-36 shrink-0 flex-col items-center gap-4 overflow-y-auto border-r border-line bg-surface py-4 md:flex"
        >
          {pages.map((size, page) => (
            <Thumbnail key={page} docId={docId} page={page} size={size} />
          ))}
        </aside>
        <main
          ref={scroller}
          {...scrollerProps}
          className={`relative min-w-0 flex-1 overflow-auto ${dropping ? "outline-2 -outline-offset-4 outline-dashed outline-action" : ""}`}
        >
          <div className="flex w-max min-w-full flex-col gap-6 p-6 pb-20">
            {pages.map((size, page) => {
              const focused = focus?.page === page ? focus : undefined;
              const typingHere = draft?.page === page ? draft : undefined;
              const quads = focused?.kind === "text" ? focused.selection.quads : focusedEdit?.quads;
              return (
                <PageView
                  key={page}
                  docId={docId}
                  page={page}
                  size={size}
                  scale={scale}
                  edits={edits.filter((edit) => edit.page === page && edit.id !== draft?.id)}
                  selection={focused?.kind === "text" ? focused.selection : undefined}
                  areaTool={exporting || tool === "write" ? undefined : tool}
                  writing={tool === "write" && !exporting}
                  typing={draft !== undefined}
                  textInput={
                    typingHere && (
                      <TextInput
                        draft={typingHere}
                        scale={scale}
                        onChange={(text) => updateDraft({ ...typingHere, text })}
                        onFinish={finishWriting}
                      />
                    )
                  }
                  toolbar={toolbar}
                  toolbarAnchor={
                    typingHere
                      ? textQuad(typingHere)
                      : focused && !exporting
                        ? quads?.at(-1)
                        : undefined
                  }
                  onSelect={(selection) => setFocus(selection && { page, kind: "text", selection })}
                  onDrawArea={(quad) => {
                    if (!tool || tool === "write") return;
                    const edit = { id: crypto.randomUUID(), kind: tool, page, quads: [quad] };
                    change((current) => [...current, edit]);
                  }}
                  onPickEdit={(id) =>
                    tool === "write" ? rewrite(id) : setFocus({ page, kind: "edit", id })
                  }
                  onWrite={(point) => startWriting(page, point)}
                  onMoveText={moveText}
                  onNoText={() =>
                    setNotice({
                      text: `A página ${page + 1} não tem texto selecionável. Se for uma imagem digitalizada, use Apagar área ou Borrar área.`,
                      error: true,
                    })
                  }
                />
              );
            })}
          </div>
        </main>
      </div>

      <footer className="shrink-0 border-t border-line bg-surface px-3 py-2 sm:px-6">
        <p role="status" className={`text-sm ${isError ? "text-danger" : "text-muted"}`}>
          {status}
        </p>
      </footer>
    </div>
  );
}
