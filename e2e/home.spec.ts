import { expect, type Page, test } from "@playwright/test";
import { createPdf, lines } from "../tests/fixtures.ts";

const longPdf = {
  name: "Um nome de arquivo bem comprido para testar o corte.pdf",
  mimeType: "application/pdf",
  buffer: Buffer.from(createPdf(lines("pagina um"), lines("pagina dois"), lines("pagina tres"))),
};

async function choose(page: Page, button: string) {
  const choosing = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: button, exact: true }).click();
  await (await choosing).setFiles(longPdf);
}

test("abre cada ferramenta pelos cards e volta para o início", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1, name: "PaperPDF" })).toBeVisible();
  const cards = page.getByRole("main");
  await cards.getByRole("link", { name: "Editar PDF" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Editar PDF" })).toBeVisible();
  await page.getByRole("link", { name: "PaperPDF, página inicial" }).click();
  await cards.getByRole("link", { name: "Mesclar PDF" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "Mesclar PDF" })).toBeVisible();
  await expect(page).toHaveTitle("Mesclar PDF | PaperPDF");
  await page.getByRole("link", { name: "Início" }).click();
  await expect(page.getByRole("heading", { level: 1, name: "PaperPDF" })).toBeVisible();
});

test("voltar ao início não perde o arquivo aberto", async ({ page }) => {
  await page.goto("/#/editar");
  await choose(page, "Escolher arquivo");
  await expect(page.getByRole("group", { name: "Página 1", exact: true })).toBeVisible();
  await page.getByRole("link", { name: "Início" }).click();
  await page.getByRole("main").getByRole("link", { name: "Editar PDF" }).click();
  await expect(page.getByRole("group", { name: "Página 1", exact: true })).toBeVisible();
});

test.describe("celular", () => {
  test.use({ viewport: { width: 360, height: 740 }, hasTouch: true, isMobile: true });

  const expectNoSideScroll = async (page: Page) =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360);

  test("nenhuma tela passa da largura", async ({ page }) => {
    await page.goto("/");
    await expectNoSideScroll(page);
    await page.goto("/#/editar");
    await choose(page, "Escolher arquivo");
    await expect(page.getByRole("group", { name: "Página 1", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Baixar" })).toBeInViewport({ ratio: 1 });
    await expectNoSideScroll(page);
    await page.goto("/#/mesclar");
    await choose(page, "Escolher arquivos");
    await expect(page.getByRole("list", { name: "Páginas" }).getByRole("listitem")).toHaveCount(3);
    await expectNoSideScroll(page);
  });

  test("segurar e arrastar com o dedo muda a ordem das páginas", async ({ page }) => {
    await page.goto("/#/mesclar");
    await choose(page, "Escolher arquivos");
    const cards = page.getByRole("list", { name: "Páginas" }).getByRole("listitem");
    await expect(cards).toHaveCount(3);
    const from = (await cards.nth(0).boundingBox())!;
    const to = (await cards.nth(1).boundingBox())!;
    const touch = await page.context().newCDPSession(page);
    const send = (type: "touchStart" | "touchMove" | "touchEnd", x = 0, y = 0) =>
      touch.send("Input.dispatchTouchEvent", {
        type,
        touchPoints: type === "touchEnd" ? [] : [{ x, y }],
      });
    const [x, y] = [from.x + 60, from.y + 80];
    await send("touchStart", x, y);
    await page.waitForTimeout(400);
    for (let i = 1; i <= 8; i++) await send("touchMove", x + ((to.x - from.x) * i) / 8, y);
    await page.waitForTimeout(150);
    await send("touchEnd");
    await expect(cards.nth(1)).toContainText("página 1");
  });
});
