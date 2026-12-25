// Gera em saida/ um exemplo de antes e depois, para conferência visual.
import { mkdirSync, writeFileSync } from "node:fs";
import * as mupdf from "mupdf";
import { applyEdits, findText } from "../src/pdf/engine.ts";
import { addHighlight, createPdf, lines, mergePdfs } from "../tests/fixtures.ts";

const cover = createPdf(lines("Primeiro arquivo"));
const contract = addHighlight(
  createPdf(lines("linha de cima intacta", "valor SEGREDO aprovado", "linha de baixo intacta")),
  "aprovado",
);
const before = mergePdfs([cover, contract]);
const after = applyEdits(before, [
  { kind: "remove", page: 1, text: "SEGREDO", quads: findText(before, 1, "SEGREDO").flat() },
]);

mkdirSync("saida", { recursive: true });
for (const [name, file] of Object.entries({ antes: before, depois: after })) {
  writeFileSync(`saida/${name}.pdf`, file);
  const page = mupdf.Document.openDocument(file, "application/pdf").loadPage(1);
  const png = page.toPixmap(mupdf.Matrix.scale(2, 2), mupdf.ColorSpace.DeviceRGB).asPNG();
  writeFileSync(`saida/${name}.png`, png);
}
