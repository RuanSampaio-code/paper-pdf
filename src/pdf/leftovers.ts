import type * as mupdf from "mupdf";
import { openPdf } from "./engine.ts";
import { boundsOf, overlaps } from "./geometry.ts";
import type { Edit, ExportResult } from "./types.ts";

const normalize = (text: string) => text.replace(/\s+/g, " ").trim().toLocaleLowerCase();

function visitStrings(value: mupdf.PDFObject, visit: (text: string) => void): void {
  if (value.isString()) visit(value.asString());
  else if (value.isArray() || value.isDictionary()) {
    // Objetos indiretos são visitados pela numeração, não por aqui.
    value.forEach((child) => {
      if (!child.isIndirect()) visitStrings(child, visit);
    });
  }
}

/** Há desenho não branco dentro de uma área apagada ou borrada, por baixo da cobertura? */
function hasDrawingsUnder(doc: mupdf.PDFDocument, edit: Edit): boolean {
  if (edit.kind !== "erase" && edit.kind !== "blur") return false;
  const areas = edit.quads.map(boundsOf);
  let found = false;
  doc.loadPage(edit.page).toStructuredText("vectors").walk({
    onVector: ([left, top, right, bottom], _flags, color) => {
      const white = color.every((channel) => channel > 0.99);
      const touches = areas.some((area) => overlaps({ left, top, right, bottom }, area));
      if (!white && touches) found = true;
    },
  });
  return found;
}

/**
 * Procura o texto removido no que a redaction não alcança. Percorre todos os
 * objetos porque o texto pode estar em título, índice, comentário ou descrição.
 */
export function findLeftovers(
  file: Uint8Array,
  /** Um trecho por linha. */
  removed: string[],
  edits: Edit[],
): Omit<ExportResult, "file" | "missingCharacters"> {
  // Trechos de 1 ou 2 letras apareceriam em qualquer lugar.
  const needles = removed.map(normalize).filter((text) => text.length > 2);
  const result = { leftoverText: false, uncheckedAttachments: false, coveredDrawings: false };
  if (edits.every((edit) => edit.kind === "highlight" || edit.kind === "write")) return result;

  const doc = openPdf(file);
  try {
    result.coveredDrawings = edits.some((edit) => hasDrawingsUnder(doc, edit));
    const visit = (text: string) => {
      const haystack = normalize(text);
      if (needles.some((needle) => haystack.includes(needle))) result.leftoverText = true;
    };
    for (let i = 1; i < doc.countObjects(); i++) {
      const object = doc.newIndirect(i).resolve();
      visitStrings(object, visit);
      if (!object.isDictionary()) continue;
      if (!object.get("EF").isNull()) result.uncheckedAttachments = true;
      if (object.get("Type").asName() === "Metadata") {
        visit(doc.newIndirect(i).readStream().asString());
      }
    }
    return result;
  } finally {
    doc.destroy();
  }
}
