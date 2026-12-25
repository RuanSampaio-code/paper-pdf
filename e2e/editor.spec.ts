import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { findText } from "../src/pdf/engine.ts";
import {
  createPdf,
  createPdfWithMetadata,
  lines,
  protectWithPassword,
} from "../tests/fixtures.ts";
import { readWithPdfjs } from "../tests/readers.ts";

const contract = createPdf(
  lines("linha de cima intacta", "valor SEGREDO aprovado", "linha de baixo intacta"),
  lines("segunda pagina"),
);

async function open(page: Page, bytes: Uint8Array, button = "Escolher arquivo") {
  const choosing = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: button, exact: true }).click();
  await (await choosing).setFiles({
    name: "contrato.pdf",
    mimeType: "application/pdf",
    buffer: Buffer.from(bytes),
  });
}

const firstPage = (page: Page) => page.getByRole("group", { name: "Página 1", exact: true });
const removals = (page: Page) => page.locator("[data-edit=remove]");
const erased = (page: Page) => page.locator("[data-edit=erase]");
const blurred = (page: Page) => page.locator("[data-edit=blur]");
const highlights = (page: Page) => page.locator("[data-edit=highlight]");

/** Posição na tela do início e do fim de um texto da primeira página. */
async function locate(page: Page, bytes: Uint8Array, text: string) {
  const view = firstPage(page);
  await expect(view).toHaveAttribute("data-text-ready", "true");
  const box = (await view.boundingBox())!;
  const scale = box.width / 400;
  const [left, top, right, , , bottom] = findText(bytes, 0, text)[0]![0]!;
  const y = box.y + ((top + bottom) / 2) * scale;
  return { start: box.x + (left + 2) * scale, end: box.x + (right - 2) * scale, y };
}

async function selectByDragging(page: Page, bytes: Uint8Array, text: string, height = 0) {
  const { start, end, y } = await locate(page, bytes, text);
  await page.mouse.move(start, y - height / 2);
  await page.mouse.down();
  await page.mouse.move(end, y + height / 2, { steps: 8 });
  await page.mouse.up();
}

async function save(page: Page) {
  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Baixar" }).click();
  const file = await downloading;
  expect(file.suggestedFilename()).toBe("contrato-editado.pdf");
  return readWithPdfjs(new Uint8Array(await readFile(await file.path())));
}

test.beforeEach(async ({ page }) => {
  await page.goto("/#/editar");
});

test("remove o texto selecionado e baixa o arquivo", async ({ page }) => {
  await open(page, contract);
  await selectByDragging(page, contract, "SEGREDO");
  await page.getByRole("button", { name: "Remover" }).click();
  await expect(removals(page)).toHaveCount(1);
  const pages = await save(page);
  expect(pages).toHaveLength(2);
  expect(pages[0]?.text).not.toContain("SEGREDO");
  for (const kept of ["linha de cima intacta", "valor", "aprovado", "linha de baixo intacta"]) {
    expect(pages[0]?.text).toContain(kept);
  }
  await expect(page.getByRole("status")).toContainText("Pronto");
});

test("marca com cor e grava como anotação", async ({ page }) => {
  await open(page, contract);
  await selectByDragging(page, contract, "aprovado");
  await page.getByRole("button", { name: "Marcar de verde" }).click();
  await expect(highlights(page)).toHaveCount(1);
  const [first] = await save(page);
  expect(first?.annotations).toEqual(["Highlight"]);
  expect(first?.text).toContain("SEGREDO");
});

test("clique duplo seleciona a palavra; atalhos removem, desfazem e refazem", async ({ page }) => {
  await open(page, contract);
  const { start, y } = await locate(page, contract, "SEGREDO");
  await page.mouse.dblclick(start + 10, y);
  await page.keyboard.press("Delete");
  await expect(removals(page)).toHaveCount(1);
  await page.keyboard.press("Control+z");
  await expect(removals(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Baixar" })).toBeDisabled();
  await page.keyboard.press("Control+Shift+z");
  await expect(removals(page)).toHaveCount(1);
  const [first] = await save(page);
  expect(first?.text).not.toContain("SEGREDO");
  expect(first?.text).toContain("valor");
});

test("clicar em uma remoção permite manter o texto", async ({ page }) => {
  await open(page, contract);
  await selectByDragging(page, contract, "SEGREDO");
  await page.keyboard.press("Delete");
  const { start, y } = await locate(page, contract, "SEGREDO");
  await page.mouse.click(start + 10, y);
  await page.getByRole("button", { name: "Manter este texto" }).click();
  await expect(removals(page)).toHaveCount(0);
});

test("seleciona a palavra certa depois de mudar o zoom", async ({ page }) => {
  await open(page, contract);
  await page.getByRole("button", { name: "Aumentar zoom" }).click();
  await selectByDragging(page, contract, "SEGREDO");
  await page.getByRole("button", { name: "Remover" }).click();
  const [first] = await save(page);
  expect(first?.text).not.toContain("SEGREDO");
  expect(first?.text).toContain("aprovado");
});

test("avisa quando o texto removido continua nos metadados", async ({ page }) => {
  const file = createPdfWithMetadata("Contrato Segredo", lines("valor SEGREDO aprovado"));
  await open(page, file);
  await selectByDragging(page, file, "SEGREDO");
  await page.getByRole("button", { name: "Remover" }).click();
  await save(page);
  await expect(page.getByRole("status")).toContainText("ainda aparece fora das páginas");
});

test("mostra o motivo quando não abre e avisa quando não há texto", async ({ page }) => {
  await open(page, protectWithPassword(contract));
  await expect(page.getByText(/Este PDF tem senha/)).toBeVisible();
  await open(page, createPdf("0 0 100 100 re f"));
  await expect(firstPage(page)).toHaveAttribute("data-text-ready", "true");
  await firstPage(page).click();
  await expect(page.getByRole("status")).toContainText("não tem texto selecionável");
});

test("pede confirmação antes de descartar e mantém o trabalho ao trocar de aba", async ({ page }) => {
  await open(page, contract);
  await selectByDragging(page, contract, "SEGREDO");
  await page.keyboard.press("Delete");
  await page.getByRole("link", { name: "Mesclar PDF" }).click();
  await page.getByRole("link", { name: "Editar PDF" }).click();
  await expect(removals(page)).toHaveCount(1);
  page.once("dialog", (dialog) => dialog.dismiss());
  await open(page, contract, "Abrir outro");
  await expect(removals(page)).toHaveCount(1);
});

test("apaga uma área desenhada e desfaz", async ({ page }) => {
  await open(page, contract);
  await page.getByRole("button", { name: "Apagar área" }).click();
  await selectByDragging(page, contract, "SEGREDO", 6);
  await expect(erased(page)).toHaveCount(1);
  await page.keyboard.press("Control+z");
  await expect(erased(page)).toHaveCount(0);
  await page.keyboard.press("Control+y");
  const [first] = await save(page);
  expect(first?.text).not.toContain("SEGREDO");
  for (const kept of ["linha de cima intacta", "valor", "aprovado", "linha de baixo intacta"]) {
    expect(first?.text).toContain(kept);
  }
});

test("apaga área em página sem texto, avisa do desenho coberto e Esc sai da ferramenta", async ({
  page,
}) => {
  await open(page, createPdf("0 g 0 0 400 300 re f"));
  const tool = page.getByRole("button", { name: "Apagar área" });
  await tool.click();
  const box = (await firstPage(page).boundingBox())!;
  await page.mouse.move(box.x + 50, box.y + 50);
  await page.mouse.down();
  await page.mouse.move(box.x + 150, box.y + 120, { steps: 5 });
  await page.mouse.up();
  await save(page);
  await expect(page.getByRole("status")).toContainText("continua no arquivo");
  await page.keyboard.press("Escape");
  await expect(tool).toHaveAttribute("aria-pressed", "false");
});

test("borra o texto selecionado e uma área desenhada", async ({ page }) => {
  await open(page, contract);
  await selectByDragging(page, contract, "SEGREDO");
  await page.getByRole("button", { name: "Borrar", exact: true }).click();
  await expect(blurred(page)).toHaveCount(1);
  await page.getByRole("button", { name: "Borrar área" }).click();
  await selectByDragging(page, contract, "aprovado", 6);
  await expect(blurred(page)).toHaveCount(2);
  const [first] = await save(page);
  expect(first?.text).not.toMatch(/SEGREDO|aprovado/);
  for (const kept of ["linha de cima intacta", "valor", "linha de baixo intacta"]) {
    expect(first?.text).toContain(kept);
  }
});

/** Ponto vazio da primeira página, abaixo do texto. */
async function clickEmpty(page: Page, x = 100, y = 180) {
  await expect(firstPage(page)).toHaveAttribute("data-text-ready", "true");
  const box = (await firstPage(page).boundingBox())!;
  const scale = box.width / 400;
  await page.mouse.click(box.x + x * scale, box.y + y * scale);
}

const written = (page: Page) => page.locator("[data-edit=write]");
const input = (page: Page) => page.getByRole("textbox", { name: "Texto a escrever" });

test("escreve, muda tamanho e cor, e grava no arquivo", async ({ page }) => {
  await open(page, contract);
  await page.getByRole("button", { name: "Escrever", exact: true }).click();
  await clickEmpty(page);
  await page.keyboard.type("Aprovação");
  await page.getByRole("button", { name: "Aumentar letra" }).click();
  await page.getByRole("button", { name: "Escrever em azul" }).click();
  await expect(input(page)).toBeFocused();
  await page.keyboard.press("Enter");
  await page.keyboard.type("em 25/12");
  await page.keyboard.press("Escape");
  await expect(input(page)).toHaveCount(0);
  await expect(written(page)).toHaveText("Aprovação\nem 25/12");
  await expect(written(page)).toHaveCSS("color", "rgb(26, 77, 191)");
  const [first] = await save(page);
  for (const expected of ["Aprovação", "em 25/12", "valor SEGREDO aprovado"]) {
    expect(first?.text).toContain(expected);
  }
});

test("baixa o texto mesmo sem concluir a digitação", async ({ page }) => {
  await open(page, contract);
  await page.getByRole("button", { name: "Escrever", exact: true }).click();
  await clickEmpty(page);
  await page.keyboard.type("sem concluir");
  const [first] = await save(page);
  expect(first?.text).toContain("sem concluir");
});

test("clique fora conclui; campo vazio some; texto pode ser alterado, movido e excluído", async ({
  page,
}) => {
  await open(page, contract);
  await page.getByRole("button", { name: "Escrever", exact: true }).click();
  await clickEmpty(page);
  await page.keyboard.type("rascunho");
  await clickEmpty(page, 300, 250);
  await expect(input(page)).toHaveCount(0);
  await expect(written(page)).toHaveCount(1);
  await clickEmpty(page, 300, 250);
  await expect(input(page)).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(written(page)).toHaveCount(1);

  await written(page).click();
  await page.keyboard.type(" final");
  await page.keyboard.press("Escape");
  await expect(written(page)).toHaveText("rascunho final");

  await page.keyboard.press("Escape");
  const before = (await written(page).boundingBox())!;
  await page.mouse.move(before.x + 10, before.y + 8);
  await page.mouse.down();
  await page.mouse.move(before.x + 70, before.y + 48, { steps: 5 });
  await page.mouse.up();
  const after = (await written(page).boundingBox())!;
  expect(after.x - before.x).toBeCloseTo(60, 0);
  expect(after.y - before.y).toBeCloseTo(40, 0);

  await written(page).click();
  await page.getByRole("button", { name: "Excluir texto" }).click();
  await expect(written(page)).toHaveCount(0);
  await page.keyboard.press("Control+z");
  await expect(written(page)).toHaveText("rascunho final");
});

test("no celular, um toque abre o campo e mantém o foco", async ({ browser }) => {
  const context = await browser.newContext({
    baseURL: "http://localhost:4173",
    viewport: { width: 375, height: 740 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await page.goto("/#/editar");
  await open(page, contract);
  await expect(firstPage(page)).toHaveAttribute("data-text-ready", "true");
  await page.getByRole("button", { name: "Escrever", exact: true }).tap();
  const box = (await firstPage(page).boundingBox())!;
  await page.touchscreen.tap(box.x + 60, box.y + 160);
  await expect(input(page)).toBeFocused();
  await page.waitForTimeout(400);
  await expect(input(page)).toBeFocused();
  await page.keyboard.type("toque");
  await page.getByRole("button", { name: "Concluir" }).tap();
  await expect(written(page)).toHaveText("toque");
  await context.close();
});
