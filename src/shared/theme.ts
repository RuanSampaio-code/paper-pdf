import { useState } from "react";

export type Theme = "light" | "dark";

const KEY = "tema";

function apply(theme: Theme) {
  document.documentElement.dataset.theme = theme;
}

function stored(): Theme {
  try {
    return localStorage.getItem(KEY) === "dark" ? "dark" : "light";
  } catch {
    return "light"; // Armazenamento bloqueado pelo navegador.
  }
}

/** Aplica antes do primeiro desenho, para não piscar no tema errado. */
export const applyStoredTheme = () => apply(stored());

export function useTheme() {
  const [theme, setTheme] = useState(stored);
  function choose(next: Theme) {
    apply(next);
    setTheme(next);
    try {
      localStorage.setItem(KEY, next);
    } catch {
      // Sem armazenamento, a escolha vale só até recarregar.
    }
  }
  return [theme, choose] as const;
}
