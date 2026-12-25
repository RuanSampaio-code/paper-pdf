import * as mupdf from "mupdf";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

export function readWithMupdf(file: Uint8Array): string[] {
  const doc = mupdf.Document.openDocument(file, "application/pdf");
  return Array.from({ length: doc.countPages() }, (_, i) =>
    doc.loadPage(i).toStructuredText("").asText(),
  );
}

/** Leitor independente, para não validar o MuPDF só com o próprio MuPDF. */
export async function readWithPdfjs(file: Uint8Array) {
  const task = getDocument({ data: file.slice(), verbosity: 0 });
  const doc = await task.promise;
  const pages: { text: string; annotations: string[] }[] = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const { items } = await page.getTextContent();
    const annotations = await page.getAnnotations();
    pages.push({
      text: items.map((item) => ("str" in item ? item.str : "")).join(" "),
      annotations: annotations.map((a) => String(a.subtype)),
    });
  }
  await task.destroy();
  return pages;
}
