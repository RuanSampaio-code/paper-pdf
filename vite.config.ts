import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // O pacote carrega o próprio .wasm por URL relativa; o pré-bundle quebraria isso.
  optimizeDeps: { exclude: ["mupdf"] },
  worker: { format: "es" },
  build: { target: "esnext" },
  test: { include: ["tests/**/*.test.ts"] },
});
