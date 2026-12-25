import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  // Caminhos relativos: o mesmo build serve em /paper-pdf/ e em um domínio próprio.
  base: "./",
  plugins: [react(), tailwindcss()],
  // O pacote carrega o próprio .wasm por URL relativa; o pré-bundle quebraria isso.
  optimizeDeps: { exclude: ["mupdf"] },
  worker: { format: "es" },
  build: { target: "esnext" },
  test: { include: ["tests/**/*.test.ts"] },
});
