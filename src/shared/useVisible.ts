import { type RefObject, useEffect, useState } from "react";

/** Marca no contêiner de rolagem das páginas e das miniaturas. */
export const scrollerProps = { "data-scroller": "" };

/** Verdadeiro enquanto o elemento está na área visível ou perto dela. */
export function useVisible(ref: RefObject<HTMLElement | null>) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    const observer = new IntersectionObserver(
      (entries) => setVisible(entries.at(-1)?.isIntersecting ?? false),
      { root: element.closest("[data-scroller]"), rootMargin: "600px" },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [ref]);
  return visible;
}
