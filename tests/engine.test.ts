import { afterEach, describe, expect, it, vi } from "vitest";
import { applyEdits, findText, mergePages, missingCharacters } from "../src/pdf/engine.ts";
import { boundsOf, quadOf, strip } from "../src/pdf/geometry.ts";
import { findLeftovers } from "../src/pdf/leftovers.ts";
import { closeDocument, exportDocument, mergeDocuments, openDocument, renderPage } from "../src/pdf/session.ts";
import type { Edit } from "../src/pdf/types.ts";
import {
  addHighlight,
  createPdf,
  createScannedPdf,
  createPdfWithAnnotations,
  createPdfWithMetadata,
  lines,
  mergePdfs,
  pixelsOf,
  protectWithPassword,
  rawContents,
  redAt,
} from "./fixtures.ts";
import { readWithMupdf, readWithPdfjs } from "./readers.ts";

const removal = (file: Uint8Array, page: number, text: string): Edit => ({
  kind: "remove",
  page,
  text,
  quads: findText(file, page, text).flat(),
});

describe("openDocument", () => {
  it("lista as páginas com tamanho e desenha uma delas", () => {
    const { docId, pages } = openDocument(createPdf(lines("A1"), lines("A2")));
    expect(pages).toEqual([{ width: 400, height: 300 }, { width: 400, height: 300 }]);
    expect(renderPage(docId, 1, 0.5)).toMatchObject({ width: 200, height: 150 });
    closeDocument(docId);
  });

  it("avisa quando o PDF tem senha", () => {
    const file = protectWithPassword(createPdf(lines("A1")));
    expect(() => openDocument(file)).toThrow(expect.objectContaining({ code: "password" }));
  });

  it.each(["", "isto não é um PDF", "%PDF-1.7 cortado"])("recusa arquivo inválido: %j", (text) => {
    const file = new TextEncoder().encode(text);
    expect(() => openDocument(file)).toThrow(expect.objectContaining({ code: "invalid" }));
  });
});

describe("mergePages", () => {
  it("intercala páginas de arquivos diferentes e deixa de fora as não pedidas", async () => {
    const a = openDocument(createPdf(lines("A1"), lines("A2"), lines("A3"))).docId;
    const b = openDocument(createPdf(lines("B1"), lines("B2"))).docId;
    const order = [[a, 2], [b, 0], [a, 0], [b, 1]] as const;
    const result = mergeDocuments(order.map(([docId, page]) => ({ docId, page })));
    const pages = await readWithPdfjs(result);
    expect(pages.map((p) => p.text.trim())).toEqual(["A3", "B1", "A1", "B2"]);
    // O conteúdo da página que ficou de fora não pode ir junto.
    expect(rawContents(result)).not.toContain("A2");
  });

  it("leva as marcações para a página certa ao trocar a ordem", async () => {
    const marked = addHighlight(createPdf(lines("marcado"), lines("outra")), "marcado");
    const result = mergePages([marked], [{ file: 0, page: 1 }, { file: 0, page: 0 }]);
    const pages = await readWithPdfjs(result);
    expect(pages.map((p) => p.annotations)).toEqual([[], ["Highlight"]]);
  });

  it("mantém todas as páginas na ordem escolhida", async () => {
    const a = createPdf(lines("A1"), lines("A2"));
    const b = createPdf(lines("B1"));
    const pages = await readWithPdfjs(mergePdfs([b, a]));
    expect(pages.map((p) => p.text.trim())).toEqual(["B1", "A1", "A2"]);
  });

  it("preserva as marcações", async () => {
    const marked = addHighlight(createPdf(lines("texto marcado")), "marcado");
    const pages = await readWithPdfjs(mergePdfs([createPdf(lines("capa")), marked]));
    expect(pages.map((p) => p.annotations)).toEqual([[], ["Highlight"]]);
  });

  it("não altera os arquivos de entrada", () => {
    const a = createPdf(lines("A1"));
    const before = a.slice();
    mergePdfs([a, a]);
    expect(a).toEqual(before);
  });
});

describe("applyEdits: remover", () => {
  const original = createPdf(
    lines("linha de cima intacta", "valor SEGREDO aprovado", "linha de baixo intacta"),
    lines("outra SEGREDO pagina"),
  );
  const remove = () =>
    applyEdits(original, [removal(original, 0, "SEGREDO")]);

  it("remove a palavra e mantém os vizinhos", async () => {
    const result = remove();
    const pdfjs = (await readWithPdfjs(result)).map((p) => p.text);
    for (const [first, second] of [readWithMupdf(result), pdfjs]) {
      expect(first).not.toContain("SEGREDO");
      for (const kept of ["linha de cima intacta", "valor", "aprovado", "linha de baixo intacta"]) {
        expect(first).toContain(kept);
      }
      expect(second).toContain("SEGREDO");
    }
  });

  it("mantém o texto vizinho na mesma posição", () => {
    expect(findText(remove(), 0, "aprovado")).toEqual(findText(original, 0, "aprovado"));
  });

  it("não deixa a palavra escondida no arquivo", () => {
    const single = createPdf(lines("valor SEGREDO aprovado"));
    expect(rawContents(single)).toContain("SEGREDO");
    const result = applyEdits(single, [removal(single, 0, "SEGREDO")]);
    expect(rawContents(result)).not.toContain("SEGREDO");
    expect(rawContents(result)).toContain("aprovado");
  });

  it("remove texto com kerning, dividido em pedaços", async () => {
    const kerned = createPdf("BT /F1 12 Tf 50 250 Td [(valor SEG) 40 (RE) -30 (DO aprovado)] TJ ET");
    const result = applyEdits(kerned, [removal(kerned, 0, "SEGREDO")]);
    const [page] = await readWithPdfjs(result);
    expect(page?.text.replace(/\s+/g, " ").trim()).toBe("valor aprovado");
  });

  it("remove só parte de uma palavra, sem levar as letras ao lado", async () => {
    const file = createPdf(lines("SEGREDO"));
    const result = applyEdits(file, [removal(file, 0, "GRE")]);
    const [page] = await readWithPdfjs(result);
    expect(page?.text.replace(/\s+/g, "")).toBe("SEDO");
  });

  it("em página escaneada, apaga também a imagem na altura toda da palavra", async () => {
    const scan = createScannedPdf("valor SEGREDO aprovado");
    const quads = findText(scan, 0, "SEGREDO").flat();
    const [left, top, right, , , bottom] = quads[0]!;
    const result = applyEdits(scan, [removal(scan, 0, "SEGREDO")]);
    const middle = (left + right) / 2;
    for (const y of [top + 2, (top + bottom) / 2, bottom - 2]) {
      expect(redAt(scan, middle, y)).toBe(0);
      expect(redAt(result, middle, y)).toBe(255);
    }
    expect(redAt(result, left - 10, (top + bottom) / 2)).toBe(0);
    const [page] = await readWithPdfjs(result);
    expect(page?.text).not.toContain("SEGREDO");
    expect(page?.text).toContain("aprovado");
  });

  it("funciona em página girada", async () => {
    const file = createPdf([lines("valor SEGREDO aprovado")], { rotate: 90 });
    const [page] = await readWithPdfjs(applyEdits(file, [removal(file, 0, "SEGREDO")]));
    expect(page?.text).not.toContain("SEGREDO");
    expect(page?.text).toContain("aprovado");
  });

  it("remove também o texto alternativo que leitores usam ao copiar", () => {
    const file = createPdf(
      "BT /F1 12 Tf 50 250 Td /Span <</ActualText (SEGREDO)>> BDC (SEGREDO) Tj EMC ( fim) Tj ET",
    );
    expect(rawContents(applyEdits(file, [removal(file, 0, "SEGREDO")]))).not.toContain("SEGREDO");
  });

  it("controle: cobrir com retângulo branco não remove o texto", async () => {
    const covered = createPdf(`${lines("valor SEGREDO aprovado")} 1 g 0 200 400 100 re f`);
    const [page] = await readWithPdfjs(covered);
    expect(page?.text).toContain("SEGREDO");
  });
});

it("mescla e depois remove no arquivo resultante", async () => {
  const merged = mergePdfs([createPdf(lines("capa")), createPdf(lines("valor SEGREDO aprovado"))]);
  const result = applyEdits(merged, [removal(merged, 1, "SEGREDO")]);
  const pages = await readWithPdfjs(result);
  expect(pages).toHaveLength(2);
  expect(pages[1]?.text).not.toContain("SEGREDO");
  expect(pages[1]?.text).toContain("aprovado");
});

describe("applyEdits: marcar", () => {
  it("grava a marcação padrão do PDF e aceita remoção na mesma página", async () => {
    const file = createPdf(lines("valor SEGREDO aprovado"));
    const quads = findText(file, 0, "aprovado").flat();
    const [page] = await readWithPdfjs(
      applyEdits(file, [
        { kind: "highlight", page: 0, text: "aprovado", quads, color: [1, 0.9, 0] },
        removal(file, 0, "SEGREDO"),
      ]),
    );
    expect(page?.annotations).toEqual(["Highlight"]);
    expect(page?.text).not.toContain("SEGREDO");
    expect(page?.text).toContain("aprovado");
  });
});

describe("applyEdits: apagar área", () => {
  const erase = (left: number, top: number, right: number, bottom: number): Edit => ({
    kind: "erase",
    page: 0,
    quads: [quadOf({ left, top, right, bottom })],
  });
  const areaOf = (file: Uint8Array, text: string) => {
    const { left, top, right, bottom } = boundsOf(findText(file, 0, text).flat()[0]!);
    return erase(left, top, right, bottom);
  };

  it("remove o texto da área sem levar as linhas vizinhas", async () => {
    const file = createPdf(lines("linha de cima intacta", "valor SEGREDO aprovado", "linha de baixo"));
    const result = applyEdits(file, [areaOf(file, "SEGREDO")]);
    const [page] = await readWithPdfjs(result);
    expect(page?.text).not.toContain("SEGREDO");
    for (const kept of ["linha de cima intacta", "valor", "aprovado", "linha de baixo"]) {
      expect(page?.text).toContain(kept);
    }
    expect(rawContents(result)).not.toContain("SEGREDO");
  });

  it.each([0, 90] as const)("deixa em branco só a área desenhada, com rotação %i", (rotate) => {
    // Fundo preto maior que a área: não dá para recortar, então é coberto.
    const file = createPdf(["0 g 0 0 400 300 re f"], { rotate });
    const edits = [erase(50, 60, 150, 90)];
    const result = applyEdits(file, edits);
    expect([redAt(result, 52, 62), redAt(result, 148, 88)]).toEqual([255, 255]);
    expect([redAt(result, 47, 75), redAt(result, 153, 75), redAt(result, 100, 93)]).toEqual([0, 0, 0]);
    expect(findLeftovers(result, [], edits).coveredDrawings).toBe(true);
  });

  it("remove o desenho que está inteiro na área", () => {
    const file = createPdf("1 0 0 rg 60 200 20 20 re f");
    const edits = [erase(50, 70, 90, 110)];
    const result = applyEdits(file, edits);
    expect(findLeftovers(result, [], edits).coveredDrawings).toBe(false);
    expect(rawContents(result)).not.toContain("60 200 20 20 re");
  });

  it("apaga a imagem de página escaneada", () => {
    const scan = createScannedPdf("");
    const result = applyEdits(scan, [erase(50, 60, 150, 90)]);
    expect(redAt(scan, 100, 75)).toBe(0);
    expect(redAt(result, 100, 75)).toBe(255);
    expect(redAt(result, 100, 100)).toBe(0);
  });

  it("apaga comentário, link e valor de formulário na área, e mantém os de fora", async () => {
    const file = createPdfWithAnnotations();
    for (const secret of ["COMENTARIO", "VALORFORM", "segredo.example"]) {
      expect(rawContents(file)).toContain(secret);
    }
    const result = applyEdits(file, [erase(190, 20, 310, 200)]);
    for (const secret of ["COMENTARIO", "VALORFORM", "segredo.example"]) {
      expect(rawContents(result)).not.toContain(secret);
    }
    expect(rawContents(result)).toContain("OUTRO");
    const [page] = await readWithPdfjs(result);
    expect(page?.annotations).toEqual(["FreeText"]);
  });

  it("leva a marcação feita antes, mas não a feita depois", async () => {
    const file = createPdf(lines("valor aprovado"));
    const quads = findText(file, 0, "aprovado").flat();
    const mark: Edit = { kind: "highlight", page: 0, text: "aprovado", quads, color: [1, 1, 0] };
    const area = areaOf(file, "aprovado");
    const annotations = async (edits: Edit[]) =>
      (await readWithPdfjs(applyEdits(file, edits)))[0]?.annotations;
    expect(await annotations([mark, area])).toEqual([]);
    expect(await annotations([area, mark])).toEqual(["Highlight"]);
  });
});

describe("applyEdits: borrar", () => {
  afterEach(() => vi.restoreAllMocks());

  const blur = (file: Uint8Array, text: string): Edit => {
    const [quad] = findText(file, 0, text).flat();
    return { kind: "blur", page: 0, quads: [strip(quad!, 0.08, 0.95)] };
  };

  it("remove o texto de verdade e mantém os vizinhos", async () => {
    const file = createPdf(lines("linha de cima intacta", "valor SEGREDO aprovado", "linha de baixo"));
    const result = applyEdits(file, [blur(file, "SEGREDO")]);
    const [page] = await readWithPdfjs(result);
    expect(page?.text).not.toContain("SEGREDO");
    for (const kept of ["linha de cima intacta", "valor", "aprovado", "linha de baixo"]) {
      expect(page?.text).toContain(kept);
    }
    expect(rawContents(result)).not.toContain("SEGREDO");
  });

  it("não guarda no borrão nenhum traço das letras originais", () => {
    // Mesmas letras em outra ordem: ocupam o mesmo espaço. Com o sorteio fixo,
    // qualquer diferença entre as imagens viria do texto.
    vi.spyOn(Math, "random").mockReturnValue(0.4);
    const [a, b] = ["SEGREDO", "ODERGES"].map((word) => {
      const file = createPdf(lines(`valor ${word} aprovado`));
      return pixelsOf(applyEdits(file, [blur(file, word)]));
    });
    expect(a!.equals(b!)).toBe(true);
  });

  it.each([0, 90] as const)("mostra o borrão só na área, com rotação %i", (rotate) => {
    const file = createPdf([""], { rotate });
    const quads = [quadOf({ left: 50, top: 60, right: 150, bottom: 90 })];
    const result = applyEdits(file, [{ kind: "blur", page: 0, quads }]);
    for (const [x, y] of [[52, 62], [148, 88]] as const) {
      expect(redAt(result, x, y)).toBeLessThan(250);
      expect(redAt(result, x, y)).toBeGreaterThan(150);
    }
    expect([redAt(result, 47, 75), redAt(result, 153, 75), redAt(result, 100, 93)]).toEqual([255, 255, 255]);
  });
});

describe("applyEdits: escrever", () => {
  const write = (text: string, left: number, top: number, size = 12): Edit => ({
    kind: "write",
    page: 0,
    text,
    size,
    color: [1, 0, 0],
    quads: [quadOf({ left, top, right: left + 100, bottom: top + size * 1.2 })],
  });

  it("grava texto selecionável, com acentos e várias linhas, sem mexer no que existe", async () => {
    const file = createPdf(lines("texto original"));
    const result = applyEdits(file, [write("Ação nº 5 – “ok” €\nsegunda linha", 60, 120)]);
    const [page] = await readWithPdfjs(result);
    for (const expected of ["texto original", "Ação nº 5 – “ok” €", "segunda linha"]) {
      expect(page?.text).toContain(expected);
    }
    expect(page?.annotations).toEqual([]);
    expect(findText(result, 0, "texto original")).toEqual(findText(file, 0, "texto original"));
  });

  it.each([0, 90] as const)("fica em pé e no lugar pedido, com rotação %i", (rotate) => {
    const file = createPdf([""], { rotate });
    const result = applyEdits(file, [write("Linha um\nLinha dois", 60, 120, 20)]);
    const first = boundsOf(findText(result, 0, "Linha um")[0]![0]!);
    const second = boundsOf(findText(result, 0, "Linha dois")[0]![0]!);
    expect(first.left).toBeCloseTo(60, 0);
    expect(first.right - first.left).toBeGreaterThan(first.bottom - first.top);
    expect(second.left).toBeCloseTo(60, 0);
    expect(second.top - first.top).toBeCloseTo(24, 0);
    // A letra fica dentro da caixa que a tela mostra: 120 a 144.
    expect((first.top + first.bottom) / 2).toBeGreaterThan(125);
    expect((first.top + first.bottom) / 2).toBeLessThan(139);
  });

  it("escreve por cima de uma área apagada antes, e some se ela for apagada depois", async () => {
    const file = createPdf(lines("valor antigo"));
    const area: Edit = {
      kind: "erase",
      page: 0,
      quads: [quadOf({ left: 40, top: 30, right: 200, bottom: 70 })],
    };
    const text = async (edits: Edit[]) => (await readWithPdfjs(applyEdits(file, edits)))[0]?.text;
    expect((await text([area, write("novo", 50, 40)]))?.trim()).toBe("novo");
    expect((await text([write("novo", 50, 40), area]))?.trim()).toBe("");
  });

  it("informa os caracteres que a fonte não tem", () => {
    expect(missingCharacters("ação € →\n")).toBe("");
    expect(missingCharacters("oi 😀中😀")).toBe("😀中");
    const { docId } = openDocument(createPdf(""));
    expect(exportDocument(docId, [write("oi 😀", 10, 10)]).missingCharacters).toBe("😀");
    closeDocument(docId);
  });
});

describe("findLeftovers", () => {
  it("avisa quando o texto removido continua nos metadados", () => {
    const file = createPdfWithMetadata("Contrato Segredo", lines("valor SEGREDO aprovado"));
    const edits = [removal(file, 0, "SEGREDO")];
    const result = applyEdits(file, edits);
    expect(findLeftovers(result, ["SEGREDO"], edits).leftoverText).toBe(true);
    expect(findLeftovers(result, ["outra coisa"], edits).leftoverText).toBe(false);
  });

  it("não avisa quando o arquivo está limpo", () => {
    const file = createPdf(lines("valor SEGREDO aprovado"));
    const edits = [removal(file, 0, "SEGREDO")];
    const result = applyEdits(file, edits);
    expect(findLeftovers(result, ["SEGREDO"], edits)).toEqual({
      leftoverText: false,
      uncheckedAttachments: false,
      coveredDrawings: false,
    });
  });
});
