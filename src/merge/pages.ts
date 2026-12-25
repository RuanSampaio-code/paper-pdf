import type { PageSize } from "../pdf/types.ts";

export interface SourceFile {
  docId: number;
  name: string;
  pages: PageSize[];
}

export interface MergePage {
  id: string;
  docId: number;
  /** Índice no arquivo de origem, a partir de 0. */
  page: number;
}

export const pagesOf = ({ docId, pages }: SourceFile): MergePage[] =>
  pages.map((_, page) => ({ id: `${docId}-${page}`, docId, page }));

/** Leva as páginas em "moving", juntas e na ordem atual, para o lugar de "overId". */
export function movePages(
  pages: MergePage[],
  moving: ReadonlySet<string>,
  activeId: string,
  overId: string,
): MergePage[] {
  const indexOf = (id: string) => pages.findIndex((page) => page.id === id);
  const over = indexOf(overId);
  const others = pages.filter((page) => !moving.has(page.id));
  // Indo para frente, entra depois da página de destino; para trás, antes dela.
  const end = indexOf(activeId) < over ? over + 1 : over;
  const at = pages.slice(0, end).filter((page) => !moving.has(page.id)).length;
  return [...others.slice(0, at), ...pages.filter((page) => moving.has(page.id)), ...others.slice(at)];
}
