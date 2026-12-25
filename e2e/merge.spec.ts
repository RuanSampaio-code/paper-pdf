import { readFile } from "node:fs/promises";
import { expect, type Page, test } from "@playwright/test";
import { createPdf, lines, protectWithPassword } from "../tests/fixtures.ts";
import { readWithPdfjs } from "../tests/readers.ts";

const asFile = (name: string, bytes: Uint8Array) => ({
  name,
  mimeType: "application/pdf",
  buffer: Buffer.from(bytes),
});
const a = asFile("a.pdf", createPdf(lines("A1"), lines("A2")));
const b = asFile("b.pdf", createPdf(lines("B1")));

async function addFiles(page: Page, files: ReturnType<typeof asFile>[]) {
  const choosing = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Escolher arquivos" }).click();
  await (await choosing).setFiles(files);
}

const cards = (page: Page) => page.getByRole("list", { name: "Páginas" }).getByRole("listitem");
const card = (page: Page, label: string) =>
  page.getByRole("button", { name: new RegExp(`^Posição \\d+: ${label}$`) });

async function dragTo(page: Page, from: string, to: string) {
  const start = (await card(page, from).boundingBox())!;
  const end = (await card(page, to).boundingBox())!;
  await page.mouse.move(start.x + 50, start.y + 80);
  await page.mouse.down();
  await page.mouse.move(end.x + 50, end.y + 80, { steps: 10 });
  await page.mouse.up();
  await humanPause(page);
}
const mergeButton = (page: Page) => page.getByRole("button", { name: "Mesclar e baixar" });

// O dnd-kit ignora cliques por 50 ms após soltar e precisa medir os cartões ao
// pegar um deles. Uma pessoa não percebe; o robô é rápido o bastante para esbarrar.
const humanPause = (page: Page) => page.waitForTimeout(150);

async function mergedTexts(page: Page) {
  const downloading = page.waitForEvent("download");
  await mergeButton(page).click();
  const file = await downloading;
  expect(file.suggestedFilename()).toBe("mesclado.pdf");
  const pages = await readWithPdfjs(new Uint8Array(await readFile(await file.path())));
  return pages.map((p) => p.text.trim());
}

test.beforeEach(async ({ page }) => {
  await page.goto("/#/mesclar");
});

test("mescla na ordem mostrada, sem enviar nada pela rede", async ({ page, context }) => {
  const external: string[] = [];
  context.on("request", (request) => {
    const url = new URL(request.url());
    // edge: é o painel de downloads do próprio navegador, não tráfego de rede.
    const local = ["blob:", "data:", "edge:"].includes(url.protocol);
    if (!local && (url.hostname !== "localhost" || request.method() !== "GET")) {
      external.push(request.url());
    }
  });
  await addFiles(page, [a, b]);
  await expect(page.getByText("2 arquivos, 3 páginas")).toBeVisible();
  expect(await mergedTexts(page)).toEqual(["A1", "A2", "B1"]);
  await expect(page.getByRole("contentinfo").getByRole("status")).toContainText("Pronto");
  expect(external).toEqual([]);
});

test("mostra todas as páginas e move uma para dentro de outro arquivo", async ({ page }) => {
  await addFiles(page, [a, b]);
  await expect(cards(page)).toHaveCount(3);
  await expect(cards(page).locator("canvas")).toHaveCount(3);
  await dragTo(page, "página 1 de b.pdf", "página 2 de a.pdf");
  await expect(cards(page).nth(1)).toContainText("b.pdf");
  expect(await mergedTexts(page)).toEqual(["A1", "B1", "A2"]);
});

test("move o arquivo inteiro pela seleção", async ({ page }) => {
  await addFiles(page, [a, b]);
  await page.getByRole("button", { name: "Selecionar todas as páginas de a.pdf" }).click();
  await expect(page.getByText(/^2 páginas selecionadas/)).toBeVisible();
  await dragTo(page, "página 1 de a.pdf", "página 1 de b.pdf");
  expect(await mergedTexts(page)).toEqual(["B1", "A1", "A2"]);
});

test("remove páginas avulsas e selecionadas, e desfaz", async ({ page }) => {
  await addFiles(page, [a, b]);
  await page.getByRole("button", { name: "Remover página 1 de a.pdf" }).click();
  await expect(page.getByText("1 de 2 páginas")).toBeVisible();
  await card(page, "página 1 de b.pdf").click();
  await page.keyboard.press("Delete");
  await expect(cards(page)).toHaveCount(1);
  await page.keyboard.press("Control+z");
  await expect(cards(page)).toHaveCount(2);
  expect(await mergedTexts(page)).toEqual(["A2", "B1"]);
});

test("reordena pelo teclado", async ({ page }) => {
  await addFiles(page, [a, b]);
  await expect(mergeButton(page)).toBeEnabled();
  await card(page, "página 1 de b.pdf").focus();
  await page.keyboard.press("Space");
  await expect(page.getByText("Página 1 de b.pdf na posição 3.")).toBeAttached();
  await humanPause(page);
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByText("Página 1 de b.pdf na posição 2.")).toBeAttached();
  await page.keyboard.press("Space");
  await expect(cards(page).nth(1)).toContainText("b.pdf");
});

test("aceita arquivos soltos na página", async ({ page }) => {
  const transfer = await page.evaluateHandle((bytes) => {
    const data = new DataTransfer();
    data.items.add(new File([new Uint8Array(bytes)], "solto.pdf", { type: "application/pdf" }));
    return data;
  }, [...b.buffer]);
  await page.getByText("Arraste os PDFs para cá").dispatchEvent("drop", { dataTransfer: transfer });
  await expect(cards(page).first()).toContainText("solto.pdf");
});

test("bloqueia a mesclagem até remover arquivos com erro", async ({ page }) => {
  const locked = asFile("senha.pdf", protectWithPassword(createPdf(lines("X"))));
  const broken = asFile("ruim.pdf", new TextEncoder().encode("isto não é um PDF"));
  await addFiles(page, [a, locked, broken, b]);
  await expect(page.getByText(/Este PDF tem senha/)).toBeVisible();
  await expect(page.getByText(/corrompido/)).toBeVisible();
  await expect(mergeButton(page)).toBeDisabled();
  await page.getByRole("button", { name: "Descartar senha.pdf" }).click();
  await page.getByRole("button", { name: "Descartar ruim.pdf" }).click();
  expect(await mergedTexts(page)).toEqual(["A1", "A2", "B1"]);
});
