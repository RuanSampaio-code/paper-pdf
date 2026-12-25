import {
  type Announcements,
  closestCenter,
  DndContext,
  type DragEndEvent,
  KeyboardSensor,
  MouseSensor,
  TouchSensor,
  type UniqueIdentifier,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  rectSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { type MouseEvent, useEffect, useReducer, useRef, useState } from "react";
import { pdf } from "../pdf/client.ts";
import { errorMessage } from "../pdf/errors.ts";
import { download } from "../shared/download.ts";
import { FilePicker, primaryButton, secondaryButton } from "../shared/FilePicker.tsx";
import { type History, type HistoryAction, historyReducer } from "../shared/history.ts";
import { plural } from "../shared/plural.ts";
import { useFileDrop } from "../shared/useFileDrop.ts";
import { useUnloadWarning } from "../shared/useUnloadWarning.ts";
import { PageCard } from "./PageCard.tsx";
import { type MergePage, movePages, pagesOf, type SourceFile } from "./pages.ts";

type Result = { status: "idle" | "merging" | "done" } | { status: "error"; message: string };

const linkButton =
  "text-sm text-muted underline underline-offset-2 hover:text-danger disabled:opacity-50";

export function MergeScreen({ active }: { active: boolean }) {
  // Só cresce: desfazer pode trazer de volta páginas de um arquivo removido.
  const [files, setFiles] = useState<SourceFile[]>([]);
  const [history, dispatch] = useReducer(
    historyReducer as (
      state: History<MergePage[]>,
      action: HistoryAction<MergePage[]>,
    ) => History<MergePage[]>,
    { past: [], present: [], future: [] },
  );
  const pages = history.present;
  const [selected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [dragged, setDragged] = useState<string>();
  const [opening, setOpening] = useState(0);
  const [failures, setFailures] = useState<{ id: string; name: string; message: string }[]>([]);
  const [result, setResult] = useState<Result>({ status: "idle" });
  const lastClicked = useRef<string>(undefined);
  const { dropping, dropProps } = useFileDrop(addFiles);
  const sensors = useSensors(
    // Um clique seleciona; só vira arraste depois de mover um pouco.
    useSensor(MouseSensor, { activationConstraint: { distance: 6 } }),
    // No toque, deslizar rola a tela; segurar um instante pega a página.
    useSensor(TouchSensor, { activationConstraint: { delay: 250, tolerance: 8 } }),
    useSensor(KeyboardSensor, {
      coordinateGetter: sortableKeyboardCoordinates,
      // Enter fica livre para selecionar.
      keyboardCodes: { start: ["Space"], cancel: ["Escape"], end: ["Space", "Enter"] },
    }),
  );

  const merging = result.status === "merging";
  const fileOf = new Map(files.map((file) => [file.docId, file]));
  const usedFiles = files
    .map((file) => ({ file, used: pages.filter((page) => page.docId === file.docId) }))
    .filter(({ used }) => used.length > 0);
  const untouched = usedFiles.flatMap(({ file }) => pagesOf(file));
  const arranged = pages.map(({ id }) => id).join() !== untouched.map(({ id }) => id).join();
  useUnloadWarning(arranged && result.status !== "done");

  const isEmpty = pages.length === 0 && failures.length === 0 && opening === 0;
  const moving = (id: string) => (selected.has(id) ? selected : new Set([id]));

  function change(update: (current: MergePage[]) => MergePage[]) {
    dispatch({ type: "change", update });
    setResult({ status: "idle" });
  }

  function step(type: "undo" | "redo") {
    dispatch({ type });
    setSelected(new Set());
    setResult({ status: "idle" });
  }

  async function addFiles(added: File[]) {
    if (added.length === 0 || merging) return;
    setResult({ status: "idle" });
    setOpening((count) => count + added.length);
    const outcomes = await Promise.allSettled(added.map((file) => pdf.openDocument(file)));
    setOpening((count) => count - added.length);
    // Junta tudo de uma vez, para manter a ordem em que foram escolhidos.
    const opened: SourceFile[] = [];
    outcomes.forEach((outcome, index) => {
      const { name } = added[index]!;
      if (outcome.status === "fulfilled") return opened.push({ ...outcome.value, name });
      const failure = { id: crypto.randomUUID(), name, message: errorMessage(outcome.reason) };
      setFailures((current) => [...current, failure]);
    });
    if (opened.length === 0) return;
    setFiles((current) => [...current, ...opened]);
    change((current) => [...current, ...opened.flatMap(pagesOf)]);
  }

  function removePages(ids: ReadonlySet<string>) {
    change((current) => current.filter((page) => !ids.has(page.id)));
    setSelected((current) => new Set([...current].filter((id) => !ids.has(id))));
  }

  function select(id: string, event: MouseEvent) {
    const next = new Set(selected);
    const from = pages.findIndex((page) => page.id === lastClicked.current);
    const to = pages.findIndex((page) => page.id === id);
    if (event.shiftKey && from >= 0) {
      const range = pages.slice(Math.min(from, to), Math.max(from, to) + 1);
      for (const page of range) next.add(page.id);
    } else if (!next.delete(id)) {
      next.add(id);
    }
    lastClicked.current = id;
    setSelected(next);
  }

  function drop({ active: { id }, over }: DragEndEvent) {
    setDragged(undefined);
    if (!over || over.id === id) return;
    const activeId = String(id);
    change((current) => movePages(current, moving(activeId), activeId, String(over.id)));
    if (!selected.has(activeId)) setSelected(new Set());
  }

  async function merge() {
    setResult({ status: "merging" });
    try {
      download(await pdf.mergeDocuments(pages), "mesclado.pdf");
      setResult({ status: "done" });
    } catch (error) {
      setResult({ status: "error", message: errorMessage(error) });
    }
  }

  // Sem lista de dependências: o atalho sempre usa o estado atual.
  useEffect(() => {
    if (!active || merging || dragged) return;
    const onKey = (event: KeyboardEvent) => {
      const key = event.key.toLowerCase();
      const command = event.ctrlKey || event.metaKey;
      if (command && key === "z") step(event.shiftKey ? "redo" : "undo");
      else if (command && key === "y") step("redo");
      else if (key === "delete" && selected.size > 0) removePages(selected);
      else if (key === "escape" && selected.size > 0) setSelected(new Set());
      else return;
      event.preventDefault();
    };
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  });

  const describe = (id: UniqueIdentifier) => {
    const page = pages.find((candidate) => candidate.id === id);
    return page ? `Página ${page.page + 1} de ${fileOf.get(page.docId)?.name}` : "";
  };
  const position = (id: UniqueIdentifier) => pages.findIndex((page) => page.id === id) + 1;
  const announcements: Announcements = {
    onDragStart: ({ active: { id } }) => `${describe(id)} em movimento.`,
    onDragOver: ({ active: { id }, over }) =>
      over ? `${describe(id)} na posição ${position(over.id)}.` : undefined,
    onDragEnd: ({ active: { id }, over }) =>
      over ? `${describe(id)} solta na posição ${position(over.id)}.` : undefined,
    onDragCancel: ({ active: { id } }) => `Movimento cancelado: ${describe(id)}.`,
  };

  let message = "Arraste para mudar a ordem. Clique para selecionar várias e mover juntas.";
  if (merging) message = "Mesclando…";
  else if (result.status === "done") message = "Pronto. O arquivo mesclado.pdf foi baixado.";
  else if (result.status === "error") message = result.message;
  else if (opening > 0) message = `Abrindo ${plural(opening, "arquivo", "arquivos")}…`;
  else if (failures.length > 0) message = "Descarte os arquivos com erro para continuar.";
  else if (selected.size > 0) {
    message = `${plural(selected.size, "página selecionada", "páginas selecionadas")}. Arraste uma delas para mover todas.`;
  }
  const isError = result.status === "error" || (result.status === "idle" && failures.length > 0);

  return (
    <div className="flex flex-1 flex-col" {...dropProps}>
      <main className="mx-auto flex w-full max-w-7xl flex-1 flex-col px-5 py-8 sm:px-6">
        <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Mesclar PDF</h1>
            <p className="mt-1 text-muted">Seus arquivos não saem do seu aparelho.</p>
          </div>
          {!isEmpty && (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className={secondaryButton}
                disabled={history.past.length === 0 || merging}
                onClick={() => step("undo")}
              >
                Desfazer
              </button>
              <button
                type="button"
                className={secondaryButton}
                disabled={history.future.length === 0 || merging}
                onClick={() => step("redo")}
              >
                Refazer
              </button>
              <FilePicker className={secondaryButton} disabled={merging} multiple onFiles={addFiles}>
                Adicionar PDFs
              </FilePicker>
            </div>
          )}
        </header>

        {isEmpty ? (
          <div
            className={`flex flex-1 flex-col items-center justify-center gap-4 rounded-2xl border-2 border-dashed p-6 text-center sm:p-10 ${dropping ? "border-action bg-surface" : "border-line"}`}
          >
            <p className="text-lg">Arraste os PDFs para cá</p>
            <FilePicker className={primaryButton} multiple onFiles={addFiles}>
              Escolher arquivos
            </FilePicker>
          </div>
        ) : (
          <>
            <ul aria-label="Arquivos" className="mb-6 flex flex-wrap gap-2">
              {usedFiles.map(({ file, used }) => (
                <li
                  key={file.docId}
                  className="flex max-w-full items-center gap-3 rounded-md border border-line bg-surface px-3 py-2"
                >
                  <span className="min-w-0 truncate text-sm font-medium" title={file.name}>
                    {file.name}
                  </span>
                  <span className="shrink-0 text-sm text-muted">
                    {used.length < file.pages.length && `${used.length} de `}
                    {plural(file.pages.length, "página", "páginas")}
                  </span>
                  <button
                    type="button"
                    disabled={merging}
                    aria-label={`Selecionar todas as páginas de ${file.name}`}
                    className="shrink-0 text-sm text-action underline underline-offset-2 disabled:opacity-50"
                    onClick={() => setSelected(new Set(used.map(({ id }) => id)))}
                  >
                    Selecionar
                  </button>
                  <button
                    type="button"
                    disabled={merging}
                    aria-label={`Remover ${file.name}`}
                    className={`shrink-0 ${linkButton}`}
                    onClick={() => removePages(new Set(used.map(({ id }) => id)))}
                  >
                    Remover
                  </button>
                </li>
              ))}
              {failures.map(({ id, name, message: reason }) => (
                <li
                  key={id}
                  className="flex max-w-full flex-wrap items-center gap-x-3 rounded-md border border-danger bg-surface px-3 py-2 text-sm"
                >
                  <span className="font-medium">{name}</span>
                  <span className="text-danger">{reason}</span>
                  <button
                    type="button"
                    aria-label={`Descartar ${name}`}
                    className={linkButton}
                    onClick={() =>
                      setFailures((current) => current.filter((failure) => failure.id !== id))
                    }
                  >
                    Descartar
                  </button>
                </li>
              ))}
            </ul>
            <DndContext
              sensors={sensors}
              collisionDetection={closestCenter}
              onDragStart={({ active: { id } }) => setDragged(String(id))}
              onDragCancel={() => setDragged(undefined)}
              onDragEnd={drop}
              accessibility={{
                announcements,
                screenReaderInstructions: {
                  draggable:
                    "Pressione Enter para selecionar. Pressione espaço para pegar a página, use as setas para mover, espaço para soltar e Esc para cancelar.",
                },
              }}
            >
              <SortableContext items={pages} strategy={rectSortingStrategy}>
                <ol
                  aria-label="Páginas"
                  className={`grid grid-cols-[repeat(auto-fill,minmax(154px,1fr))] gap-3 sm:grid-cols-[repeat(auto-fill,minmax(162px,1fr))] sm:gap-4 rounded-lg ${dropping ? "outline-2 outline-offset-8 outline-dashed outline-action" : ""}`}
                >
                  {pages.map((item, index) => {
                    const file = fileOf.get(item.docId)!;
                    return (
                      <PageCard
                        key={item.id}
                        item={item}
                        size={file.pages[item.page]!}
                        fileName={file.name}
                        position={index + 1}
                        selected={selected.has(item.id)}
                        movingCount={moving(item.id).size}
                        following={
                          dragged !== undefined &&
                          dragged !== item.id &&
                          selected.has(dragged) &&
                          selected.has(item.id)
                        }
                        disabled={merging}
                        onSelect={(event) => select(item.id, event)}
                        onRemove={() => removePages(new Set([item.id]))}
                      />
                    );
                  })}
                </ol>
              </SortableContext>
            </DndContext>
          </>
        )}
      </main>

      {!isEmpty && (
        <footer className="sticky bottom-0 z-20 border-t border-line bg-surface">
          <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-3 sm:px-6 sm:py-4">
            <div>
              <p className="font-medium">
                {plural(usedFiles.length, "arquivo", "arquivos")},{" "}
                {plural(pages.length, "página", "páginas")}
              </p>
              <p role="status" className={`text-sm ${isError ? "text-danger" : "text-muted"}`}>
                {message}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {selected.size > 0 && (
                <>
                  <button
                    type="button"
                    className={secondaryButton}
                    disabled={merging}
                    onClick={() => setSelected(new Set())}
                  >
                    Limpar seleção
                  </button>
                  <button
                    type="button"
                    className={secondaryButton}
                    disabled={merging}
                    onClick={() => removePages(selected)}
                  >
                    Remover selecionadas
                  </button>
                </>
              )}
              <button
                type="button"
                onClick={merge}
                disabled={pages.length === 0 || failures.length > 0 || opening > 0 || merging}
                className={primaryButton}
              >
                Mesclar e baixar
              </button>
            </div>
          </div>
        </footer>
      )}
    </div>
  );
}
