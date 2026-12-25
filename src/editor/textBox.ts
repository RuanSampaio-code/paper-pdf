import { quadOf } from "../pdf/geometry.ts";
import { LINE_HEIGHT } from "../pdf/textLayout.ts";
import type { Quad, Rgb } from "../pdf/types.ts";

/** Texto sendo digitado; vira edição ao concluir. */
export interface TextDraft {
  /** Presente ao alterar um texto já colocado na página. */
  id?: string;
  page: number;
  x: number;
  y: number;
  text: string;
  size: number;
  color: Rgb;
}

/** A Arial tem as mesmas larguras da Helvetica gravada no PDF. */
export const TEXT_FONT = "Arial, Helvetica, 'Liberation Sans', sans-serif";
export const TEXT_SIZES = [6, 8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 40, 48, 64, 72];

export const textColors: { name: string; color: Rgb }[] = [
  { name: "preto", color: [0, 0, 0] },
  { name: "azul", color: [0.1, 0.3, 0.75] },
  { name: "vermelho", color: [0.78, 0.13, 0.13] },
];

let context: CanvasRenderingContext2D | null | undefined;

function widthOf(line: string, size: number): number {
  context ??= document.createElement("canvas").getContext("2d");
  if (!context) return line.length * size * 0.5;
  // Mede em tamanho grande para o arredondamento não pesar.
  context.font = `100px ${TEXT_FONT}`;
  return (context.measureText(line).width * size) / 100;
}

/** Caixa ocupada pelo texto, em pontos do PDF. */
export function textQuad({ x, y, text, size }: Pick<TextDraft, "x" | "y" | "text" | "size">): Quad {
  const lines = text.split("\n");
  return quadOf({
    left: x,
    top: y,
    // Largura mínima, para o cursor caber em uma caixa vazia.
    right: x + Math.max(size * 0.6, ...lines.map((line) => widthOf(line, size))),
    bottom: y + lines.length * size * LINE_HEIGHT,
  });
}
