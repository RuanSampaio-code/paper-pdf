import { defineConfig } from "@playwright/test";

const url = "http://localhost:4173";

// Testa o build de produção, no Edge que já vem com o Windows.
export default defineConfig({
  testDir: "e2e",
  outputDir: "saida/e2e",
  fullyParallel: true,
  workers: 4,
  timeout: 15_000,
  use: { baseURL: url, channel: "msedge", locale: "pt-BR" },
  webServer: { command: "npm run build && npm run preview", url, reuseExistingServer: false },
});
