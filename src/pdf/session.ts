import type * as mupdf from "mupdf";
import {
  applyEdits,
  charsInArea,
  mergePages,
  missingCharacters,
  openPdf,
  readPageText,
  renderPage as render,
} from "./engine.ts";
import { PdfError } from "./errors.ts";
import { boundsOf } from "./geometry.ts";
import { findLeftovers } from "./leftovers.ts";
import type { Edit, ExportResult, PageSize, PageText, RenderedPage } from "./types.ts";

/** Documentos abertos no editor, para não reabrir o arquivo a cada página. */
const open = new Map<number, { bytes: Uint8Array; doc: mupdf.PDFDocument }>();
let nextId = 1;

function get(docId: number) {
  const entry = open.get(docId);
  if (!entry) throw new PdfError("unknown");
  return entry;
}

export function openDocument(bytes: Uint8Array): { docId: number; pages: PageSize[] } {
  const doc = openPdf(bytes);
  const pages = Array.from({ length: doc.countPages() }, (_, i) => {
    const page = doc.loadPage(i);
    const [x0, y0, x1, y1] = page.getBounds();
    page.destroy();
    return { width: x1 - x0, height: y1 - y0 };
  });
  const docId = nextId++;
  open.set(docId, { bytes, doc });
  return { docId, pages };
}

export const renderPage = (docId: number, page: number, scale: number): RenderedPage =>
  render(get(docId).doc, page, scale);

export const getPageText = (docId: number, page: number): PageText =>
  readPageText(get(docId).doc, page);

/** Parte sempre do arquivo original: a visualização não é alterada. */
export function exportDocument(docId: number, edits: Edit[]): ExportResult {
  const { bytes, doc } = get(docId);
  const file = applyEdits(bytes, edits);
  const removed = edits.flatMap((edit) => {
    if (edit.kind === "remove") return edit.text.split("\n");
    if (edit.kind === "highlight" || edit.kind === "write") return [];
    const text = readPageText(doc, edit.page);
    return edit.quads
      .flatMap((quad) => charsInArea(text, boundsOf(quad)))
      .map((line) => line.map(({ c }) => c).join(""));
  });
  const written = edits.map((edit) => (edit.kind === "write" ? edit.text : "")).join("");
  return {
    file,
    missingCharacters: missingCharacters(written),
    ...findLeftovers(file, removed, edits),
  };
}

export function mergeDocuments(pages: { docId: number; page: number }[]): Uint8Array<ArrayBuffer> {
  const docIds = [...new Set(pages.map(({ docId }) => docId))];
  // Reabre a partir dos bytes: a mesclagem mexe nas anotações da origem.
  return mergePages(
    docIds.map((docId) => get(docId).bytes),
    pages.map(({ docId, page }) => ({ file: docIds.indexOf(docId), page })),
  );
}

export function closeDocument(docId: number): void {
  open.get(docId)?.doc.destroy();
  open.delete(docId);
}
