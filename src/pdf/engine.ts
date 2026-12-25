import * as mupdf from "mupdf";
import { createBlur } from "./blur.ts";
import { PdfError } from "./errors.ts";
import { type Bounds, boundsOf, overlaps, strip } from "./geometry.ts";
import { BASELINE, LINE_HEIGHT } from "./textLayout.ts";
import type { Edit, PageText, Quad, RenderedPage, TextChar } from "./types.ts";

export function openPdf(bytes: Uint8Array): mupdf.PDFDocument {
  let doc: mupdf.Document;
  try {
    doc = mupdf.Document.openDocument(bytes, "application/pdf");
  } catch {
    throw new PdfError("invalid");
  }
  try {
    if (doc.needsPassword()) throw new PdfError("password");
    // O MuPDF tenta consertar arquivos ruins e pode "abrir" um PDF sem páginas.
    if (!(doc instanceof mupdf.PDFDocument) || doc.countPages() === 0) {
      throw new PdfError("invalid");
    }
    return doc;
  } catch (error) {
    doc.destroy();
    throw error instanceof PdfError ? error : new PdfError("invalid");
  }
}

/**
 * Salvamento completo, nunca incremental: "garbage" descarta os objetos sem
 * uso, senão o conteúdo removido continuaria dentro do arquivo.
 */
function save(doc: mupdf.PDFDocument): Uint8Array<ArrayBuffer> {
  // Cópia: asUint8Array aponta para a memória do WASM, que pode ser realocada.
  return doc.saveToBuffer("garbage=deduplicate,compress").asUint8Array().slice();
}

/**
 * graftPage não leva as anotações. Copia marcações, comentários e links
 * externos; campos de formulário e links internos ficam fora da V1.
 */
function copyAnnotations(
  map: mupdf.PDFGraftMap,
  source: mupdf.PDFDocument,
  sourcePage: number,
  target: mupdf.PDFDocument,
  targetPage: number,
): void {
  const annots = source.findPage(sourcePage).get("Annots");
  if (!annots.isArray()) return;

  const kept: mupdf.PDFObject[] = [];
  for (let i = 0; i < annots.length; i++) {
    const annot = annots.get(i);
    // Estas chaves apontam para a página de origem e arrastariam o PDF inteiro.
    for (const key of ["P", "Popup", "Parent", "StructParent"]) annot.delete(key);

    const subtype = annot.get("Subtype").asName();
    if (subtype === "Widget" || subtype === "Popup") continue;
    if (subtype === "Link" && annot.get("A", "URI").isNull()) continue;
    kept.push(annot);
  }
  if (kept.length === 0) return;

  const copied = target.newArray();
  for (const annot of kept) copied.push(target.addObject(map.graftObject(annot)));
  target.findPage(targetPage).put("Annots", copied);
}

/** Monta um PDF com as páginas pedidas, na ordem. Os arquivos não são alterados. */
export function mergePages(
  files: Uint8Array[],
  pages: { file: number; page: number }[],
): Uint8Array<ArrayBuffer> {
  const target = new mupdf.PDFDocument();
  const sources: mupdf.PDFDocument[] = [];
  try {
    for (const file of files) sources.push(openPdf(file));
    // Um mapa por arquivo: fontes e imagens repetidas entram uma vez só.
    const maps = sources.map(() => target.newGraftMap());
    pages.forEach(({ file, page }, index) => {
      const [source, map] = [sources[file]!, maps[file]!];
      map.graftPage(-1, source, page);
      copyAnnotations(map, source, page, target, index);
    });
    return save(target);
  } finally {
    for (const source of sources) source.destroy();
    target.destroy();
  }
}

// Evita estourar a memória com zoom alto em páginas enormes, como plantas.
const MAX_PIXELS = 16_000_000;

export function renderPage(doc: mupdf.PDFDocument, index: number, scale: number): RenderedPage {
  const page = doc.loadPage(index);
  const [left, top, right, bottom] = page.getBounds();
  const rendered = renderRegion(page, { left, top, right, bottom }, scale);
  page.destroy();
  return rendered;
}

function renderRegion(page: mupdf.PDFPage, region: Bounds, scale: number): RenderedPage {
  const { left, top, right, bottom } = region;
  const safeScale = Math.min(scale, Math.sqrt(MAX_PIXELS / ((right - left) * (bottom - top))));
  const width = Math.max(1, Math.round((right - left) * safeScale));
  const height = Math.max(1, Math.round((bottom - top) * safeScale));
  // Com canal alfa, os pixels já saem em RGBA, como o canvas espera.
  const pixmap = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, width, height], true);
  pixmap.clear(255);
  const device = new mupdf.DrawDevice(mupdf.Matrix.identity, pixmap);
  page.run(device, [safeScale, 0, 0, safeScale, -left * safeScale, -top * safeScale]);
  device.close();
  const pixels = pixmap.getPixels().slice();
  device.destroy();
  pixmap.destroy();
  return { width, height, pixels };
}

export function readPageText(doc: mupdf.PDFDocument, index: number): PageText {
  const page = doc.loadPage(index);
  const structured = page.toStructuredText("");
  const lines: PageText = [];
  let line: TextChar[] = [];
  structured.walk({
    beginLine: () => {
      line = [];
    },
    onChar: (c, _origin, font, _size, quad) => {
      font.destroy(); // O walk cria um objeto por letra.
      line.push({ c, quad });
    },
    endLine: () => {
      if (line.length > 0) lines.push(line);
    },
  });
  structured.destroy();
  page.destroy();
  return lines;
}

/** Localiza um texto; cada ocorrência vira uma lista de quads (um por linha). */
export function findText(file: Uint8Array, page: number, text: string): Quad[][] {
  const doc = openPdf(file);
  try {
    return doc.loadPage(page).search(text, "");
  } finally {
    doc.destroy();
  }
}

/**
 * Reduz o quad à faixa central. A caixa de seleção é mais alta que a letra e,
 * com entrelinha apertada, encosta nas linhas vizinhas, que perderiam texto.
 */
function centerStrip(quad: Quad): Quad {
  const width = Math.hypot(quad[2] - quad[0], quad[3] - quad[1]);
  // Folga lateral mínima, para não encostar na letra ao lado.
  return strip(quad, 0.4, 0.6, Math.min(0.1, 0.5 / (width || 1)));
}

const {
  REDACT_IMAGE_NONE,
  REDACT_IMAGE_PIXELS,
  REDACT_LINE_ART_NONE,
  REDACT_LINE_ART_REMOVE_IF_COVERED,
  REDACT_TEXT_NONE,
  REDACT_TEXT_REMOVE,
} = mupdf.PDFPage;

function redact(
  page: mupdf.PDFPage,
  quads: Quad[],
  { image = REDACT_IMAGE_NONE, lineArt = REDACT_LINE_ART_NONE, text = REDACT_TEXT_NONE },
): void {
  page.createAnnotation("Redact").setQuadPoints(quads);
  page.applyRedactions(false, image, lineArt, text);
}

/** Remove do arquivo os caracteres dentro dos quads (redaction real). */
function removeQuads(page: mupdf.PDFPage, quads: Quad[]): void {
  redact(page, quads.map(centerStrip), { text: REDACT_TEXT_REMOVE });
  // Em PDF escaneado com OCR a palavra visível é imagem: usa o quad inteiro.
  redact(page, quads, { image: REDACT_IMAGE_PIXELS });
}

/**
 * Letras cujo miolo a área atinge, por linha. As bordas da caixa da letra são
 * quase vazias e invadem as linhas vizinhas: um esbarrão não deve apagá-las.
 */
export function charsInArea(text: PageText, area: Bounds): PageText {
  return text
    .map((line) => line.filter(({ quad }) => overlaps(boundsOf(strip(quad, 0.3, 0.7)), area)))
    .filter((line) => line.length > 0);
}

/** Apaga comentários, carimbos e campos de formulário que tocam a área. */
function removeAnnotations(page: mupdf.PDFPage, area: Bounds): void {
  for (const annot of [...page.getAnnotations(), ...page.getWidgets()]) {
    const [left, top, right, bottom] = annot.getBounds();
    if (!overlaps({ left, top, right, bottom }, area)) continue;
    // O formulário e a estrutura de acessibilidade ainda apontam para o objeto,
    // e o valor de um campo pode estar no objeto pai.
    let object = annot.getObject();
    for (let depth = 0; depth < 32 && object.isDictionary(); depth++) {
      for (const key of ["Contents", "RC", "AP", "V", "DV", "RV", "A"]) object.delete(key);
      object = object.get("Parent");
    }
    page.deleteAnnotation(annot);
  }
}

/** Acrescenta um desenho por cima da página, com as coordenadas do PDF. */
function drawOnTop(doc: mupdf.PDFDocument, page: mupdf.PDFPage, operators: string): void {
  const object = page.getObject();
  const previous = object.get("Contents");
  const contents = doc.newArray();
  // q/Q isolam a página, para o estado gráfico dela não afetar o desenho.
  contents.push(doc.addStream("q\n", {}));
  if (previous.isArray()) previous.forEach((stream) => contents.push(stream));
  else if (!previous.isNull()) contents.push(previous);
  contents.push(doc.addStream(`\nQ\nq ${operators} Q\n`, {}));
  object.put("Contents", contents);
}

/** Cantos do quad nas coordenadas do PDF: superiores e depois inferiores. */
function toPdfPoints(page: mupdf.PDFPage, quad: Quad) {
  const [a, b, c, d, e, f] = mupdf.Matrix.invert(page.getTransform());
  const point = (x: number, y: number) => [a * x + c * y + e, b * x + d * y + f] as const;
  return [
    point(quad[0], quad[1]),
    point(quad[2], quad[3]),
    point(quad[4], quad[5]),
    point(quad[6], quad[7]),
  ] as const;
}

const operands = (...numbers: number[]) => numbers.map((n) => n.toFixed(3)).join(" ");

/** Pinta de branco: esconde o que não dá para recortar, como um traço longo. */
function coverWithWhite(doc: mupdf.PDFDocument, page: mupdf.PDFPage, quad: Quad): void {
  const [ul, ur, ll, lr] = toPdfPoints(page, quad).map((point) => operands(...point));
  drawOnTop(doc, page, `1 g ${ul} m ${ur} l ${lr} l ${ll} l h f`);
}

/** Cópia rasa: Resources pode ser compartilhado com outras páginas. */
function copyDictionary(doc: mupdf.PDFDocument, source: mupdf.PDFObject): mupdf.PDFObject {
  const copy = doc.newDictionary();
  if (source.isDictionary()) source.forEach((value, key) => copy.put(key, value));
  return copy;
}

/** Registra um recurso na página e devolve o nome para usar nos comandos. */
function addResource(
  doc: mupdf.PDFDocument,
  page: mupdf.PDFPage,
  category: "XObject" | "Font",
  prefix: string,
  value: mupdf.PDFObject,
): string {
  const resources = copyDictionary(doc, page.getObject().getInheritable("Resources"));
  const entries = copyDictionary(doc, resources.get(category));
  let name = `${prefix}0`;
  for (let i = 1; !entries.get(name).isNull(); i++) name = `${prefix}${i}`;
  entries.put(name, value);
  resources.put(category, entries);
  page.getObject().put("Resources", resources);
  return name;
}

function coverWithImage(
  doc: mupdf.PDFDocument,
  page: mupdf.PDFPage,
  quad: Quad,
  image: { width: number; height: number; rgb: Uint8Array },
): void {
  const { width, height, rgb } = image;
  const pixmap = new mupdf.Pixmap(mupdf.ColorSpace.DeviceRGB, [0, 0, width, height], false);
  pixmap.getPixels().set(rgb);
  const name = addResource(doc, page, "XObject", "Borrado", doc.addImage(new mupdf.Image(pixmap)));
  pixmap.destroy();

  const [ul, , ll, lr] = toPdfPoints(page, quad);
  const matrix = operands(lr[0] - ll[0], lr[1] - ll[1], ul[0] - ll[0], ul[1] - ll[1], ...ll);
  drawOnTop(doc, page, `${matrix} cm /${name} Do`);
}

const BLUR_PIXELS_PER_POINT = 2;
const BLUR_MINIMUM_CELL_POINTS = 12;

/** Remove o conteúdo da área e põe no lugar um fundo branco ou um borrão. */
function removeArea(
  doc: mupdf.PDFDocument,
  index: number,
  quad: Quad,
  kind: "erase" | "blur",
): void {
  const area = boundsOf(quad);
  const lines = charsInArea(readPageText(doc, index), area);
  const page = doc.loadPage(index);
  if (lines.length > 0) {
    const quads = lines.flat().map((char) => centerStrip(char.quad));
    redact(page, quads, { text: REDACT_TEXT_REMOVE });
  }
  // Só depois de tirar o texto: ele não pode influenciar o borrão.
  const region = kind === "blur" ? renderRegion(page, area, BLUR_PIXELS_PER_POINT) : undefined;
  removeAnnotations(page, area);
  redact(page, [quad], { image: REDACT_IMAGE_PIXELS, lineArt: REDACT_LINE_ART_REMOVE_IF_COVERED });
  if (!region) return coverWithWhite(doc, page, quad);

  const scale = region.width / (area.right - area.left);
  const inkLines = lines.map((line) => {
    const boxes = line.map((char) => boundsOf(char.quad));
    return {
      left: (Math.min(...boxes.map((box) => box.left)) - area.left) * scale,
      top: (Math.min(...boxes.map((box) => box.top)) - area.top) * scale,
      right: (Math.max(...boxes.map((box) => box.right)) - area.left) * scale,
      bottom: (Math.max(...boxes.map((box) => box.bottom)) - area.top) * scale,
    };
  });
  const rgb = createBlur(region, inkLines, BLUR_MINIMUM_CELL_POINTS * scale);
  coverWithImage(doc, page, quad, { width: region.width, height: region.height, rgb });
}

const createFont = () => new mupdf.Font("Helvetica");

const toCharacters = (text: string) => [...text.normalize("NFC")];

export function missingCharacters(text: string): string {
  const font = createFont();
  const missing = toCharacters(text).filter(
    (c) => c !== "\n" && font.encodeCharacter(c.codePointAt(0)!) === 0,
  );
  font.destroy();
  return [...new Set(missing)].join("");
}

/** Escreve no conteúdo da página, não como comentário: aparece igual em todo leitor. */
function writeText(
  doc: mupdf.PDFDocument,
  page: mupdf.PDFPage,
  edit: Extract<Edit, { kind: "write" }>,
  font: { font: mupdf.Font; object: mupdf.PDFObject },
): void {
  const { text, size, color } = edit;
  const { left, top } = boundsOf(edit.quads[0]!);
  const name = addResource(doc, page, "Font", "Escrito", font.object);
  const [a, b, c, d, e, f] = mupdf.Matrix.invert(page.getTransform());
  const lines = text.split("\n").map((line, index) => {
    const glyphs = toCharacters(line)
      .map((character) => font.font.encodeCharacter(character.codePointAt(0)!))
      .filter((glyph) => glyph !== 0)
      .map((glyph) => glyph.toString(16).padStart(4, "0"));
    const y = top + (index * LINE_HEIGHT + BASELINE) * size;
    // Segue os eixos da página como ela aparece, mesmo girada.
    const matrix = operands(a, b, -c, -d, a * left + c * y + e, b * left + d * y + f);
    return `${matrix} Tm <${glyphs.join("")}> Tj`;
  });
  drawOnTop(
    doc,
    page,
    `BT /${name} ${operands(size)} Tf ${operands(...color)} rg ${lines.join(" ")} ET`,
  );
}

/** Aplica as edições e devolve um arquivo novo. */
export function applyEdits(file: Uint8Array, edits: Edit[]): Uint8Array<ArrayBuffer> {
  const doc = openPdf(file);
  let font: { font: mupdf.Font; object: mupdf.PDFObject } | undefined;
  try {
    for (const [index, pageEdits] of Map.groupBy(edits, (edit) => edit.page)) {
      const page = doc.loadPage(index);
      const removed = pageEdits.flatMap((edit) => (edit.kind === "remove" ? edit.quads : []));
      if (removed.length > 0) removeQuads(page, removed);
      // Na ordem feita: apagar ou borrar uma área leva junto as marcações e os
      // textos escritos antes, e um texto novo pode ir por cima dela.
      for (const edit of pageEdits) {
        if (edit.kind === "erase" || edit.kind === "blur") {
          for (const quad of edit.quads) removeArea(doc, index, quad, edit.kind);
        }
        if (edit.kind === "write") {
          if (!font) {
            const helvetica = createFont();
            font = { font: helvetica, object: doc.addFont(helvetica) };
          }
          writeText(doc, page, edit, font);
        }
        if (edit.kind !== "highlight") continue;
        const annot = page.createAnnotation("Highlight");
        annot.setColor(edit.color);
        annot.setQuadPoints(edit.quads);
        annot.update();
      }
    }
    return save(doc);
  } finally {
    doc.destroy();
  }
}
