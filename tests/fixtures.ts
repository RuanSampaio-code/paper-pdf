import * as mupdf from "mupdf";
import { mergePages } from "../src/pdf/engine.ts";

/** Conteúdo com uma linha por item, com entrelinha apertada (12 pt para fonte 12). */
export function lines(...texts: string[]): string {
  return `BT /F1 12 Tf 12 TL 50 250 Td ${texts.map((t) => `(${t}) Tj T*`).join(" ")} ET`;
}

export function createPdf(...pageContents: string[]): Uint8Array;
export function createPdf(pageContents: string[], options: { rotate: 0 | 90 }): Uint8Array;
export function createPdf(...args: string[] | [string[], { rotate: 0 | 90 }]): Uint8Array {
  const [contents, rotate] = Array.isArray(args[0])
    ? [args[0], (args[1] as { rotate: 0 | 90 }).rotate]
    : [args as string[], 0 as const];
  const doc = new mupdf.PDFDocument();
  const font = doc.addSimpleFont(new mupdf.Font("Helvetica"));
  const resources = { Font: { F1: font } };
  for (const content of contents) {
    doc.insertPage(-1, doc.addPage([0, 0, 400, 300], rotate, resources, content));
  }
  return doc.saveToBuffer("compress").asUint8Array().slice();
}

export function createPdfWithMetadata(title: string, content: string): Uint8Array {
  const doc = mupdf.Document.openDocument(createPdf(content), "application/pdf") as mupdf.PDFDocument;
  doc.setMetaData("info:Title", title);
  return doc.saveToBuffer("compress").asUint8Array().slice();
}

export function addHighlight(file: Uint8Array, text: string): Uint8Array {
  const doc = mupdf.Document.openDocument(file, "application/pdf") as mupdf.PDFDocument;
  const page = doc.loadPage(0);
  const annot = page.createAnnotation("Highlight");
  annot.setColor([1, 0.9, 0]);
  annot.setQuadPoints(page.search(text, "").flat());
  annot.update();
  return doc.saveToBuffer("compress").asUint8Array().slice();
}

/** Todo o arquivo descomprimido, sem descartar nada: acha até objetos órfãos. */
export function rawContents(file: Uint8Array): string {
  const doc = mupdf.Document.openDocument(file, "application/pdf") as mupdf.PDFDocument;
  return Buffer.from(doc.saveToBuffer("decompress").asUint8Array()).toString("latin1");
}

/** Página escaneada com OCR: imagem preta no fundo e texto invisível por cima. */
export function createScannedPdf(text: string): Uint8Array {
  const pixmap = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, 400, 300], false);
  pixmap.clear(0);
  const doc = new mupdf.PDFDocument();
  const resources = {
    Font: { F1: doc.addSimpleFont(new mupdf.Font("Helvetica")) },
    XObject: { Im1: doc.addImage(new mupdf.Image(pixmap)) },
  };
  const content = `q 400 0 0 300 0 0 cm /Im1 Do Q 3 Tr ${lines(text)}`;
  doc.insertPage(-1, doc.addPage([0, 0, 400, 300], 0, resources, content));
  return doc.saveToBuffer("compress").asUint8Array().slice();
}

/** Valor de vermelho (0 a 255) do ponto renderizado. */
export function redAt(file: Uint8Array, x: number, y: number): number {
  const page = mupdf.Document.openDocument(file, "application/pdf").loadPage(0);
  const pixmap = page.toPixmap(mupdf.Matrix.identity, mupdf.ColorSpace.DeviceRGB);
  const offset = Math.floor(y) * pixmap.getStride() + Math.floor(x) * 3;
  return pixmap.getPixels()[offset] ?? -1;
}

export function protectWithPassword(file: Uint8Array): Uint8Array {
  const doc = mupdf.Document.openDocument(file, "application/pdf") as mupdf.PDFDocument;
  const options = "encrypt=aes-256,user-password=teste,owner-password=teste";
  return doc.saveToBuffer(options).asUint8Array().slice();
}

/** Comentário, link e campo preenchido em x de 200 a 300; outro comentário embaixo. */
export function createPdfWithAnnotations(): Uint8Array {
  const doc = mupdf.Document.openDocument(createPdf(""), "application/pdf") as mupdf.PDFDocument;
  const page = doc.loadPage(0);
  for (const [text, top] of [["COMENTARIO", 30], ["OUTRO", 250]] as const) {
    const annot = page.createAnnotation("FreeText");
    annot.setRect([200, top, 300, top + 30]);
    annot.setContents(text);
    annot.update();
  }
  page.createLink([200, 80, 300, 100], "https://segredo.example/");
  const field = doc.addObject({
    Type: doc.newName("Annot"),
    Subtype: doc.newName("Widget"),
    FT: doc.newName("Tx"),
    T: doc.newString("campo"),
    V: doc.newString("VALORFORM"),
    Rect: [200, 150, 300, 170],
    F: 4,
  });
  page.getObject().get("Annots").push(field);
  doc.getTrailer().get("Root").put("AcroForm", { Fields: [field] });
  return doc.saveToBuffer("compress").asUint8Array().slice();
}

export function pixelsOf(file: Uint8Array): Buffer {
  const page = mupdf.Document.openDocument(file, "application/pdf").loadPage(0);
  const pixmap = page.toPixmap(mupdf.Matrix.scale(2, 2), mupdf.ColorSpace.DeviceRGB);
  return Buffer.from(pixmap.getPixels());
}

/** Arquivos inteiros, um depois do outro. */
export function mergePdfs(files: Uint8Array[]): Uint8Array {
  const pages = files.flatMap((bytes, file) => {
    const count = mupdf.Document.openDocument(bytes, "application/pdf").countPages();
    return Array.from({ length: count }, (_, page) => ({ file, page }));
  });
  return mergePages(files, pages);
}
