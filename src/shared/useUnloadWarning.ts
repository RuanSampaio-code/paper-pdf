import { useEffect } from "react";

/** Pede confirmação antes de fechar ou recarregar a aba com trabalho não baixado. */
export function useUnloadWarning(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    addEventListener("beforeunload", warn);
    return () => removeEventListener("beforeunload", warn);
  }, [enabled]);
}
