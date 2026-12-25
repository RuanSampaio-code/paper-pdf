import { expect, test } from "@playwright/test";

// Sistema no escuro: o app deve abrir claro mesmo assim.
test.use({ colorScheme: "dark" });

test("abre no claro e guarda a escolha do tema", async ({ page }) => {
  const isDark = () =>
    page.evaluate(() => {
      const [red] = getComputedStyle(document.body).backgroundColor.match(/\d+/g)!;
      return Number(red) < 128;
    });
  await page.goto("/");
  expect(await isDark()).toBe(false);
  await page.getByRole("button", { name: "Escuro" }).click();
  expect(await isDark()).toBe(true);
  await page.reload();
  expect(await isDark()).toBe(true);
  await page.getByRole("button", { name: "Claro" }).click();
  expect(await isDark()).toBe(false);
});
