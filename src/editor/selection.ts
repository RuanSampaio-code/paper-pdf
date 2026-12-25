import { boundsOf } from "../pdf/geometry.ts";
import type { PageText, Quad, TextChar } from "../pdf/types.ts";

export interface TextPosition {
  line: number;
  char: number;
}

export interface TextSelection {
  quads: Quad[];
  text: string;
}

interface Point {
  x: number;
  y: number;
}

function offsetTo(quad: Quad, { x, y }: Point) {
  const { left, top, right, bottom } = boundsOf(quad);
  return { dx: Math.max(left - x, 0, x - right), dy: Math.max(top - y, 0, y - bottom) };
}

export function contains(quad: Quad, point: Point): boolean {
  const { dx, dy } = offsetTo(quad, point);
  return dx === 0 && dy === 0;
}

// Prefere a linha na altura do cursor: passar do fim de uma linha curta não
// deve pular para a linha comprida de cima.
const VERTICAL_WEIGHT = 20;

/** Letra mais próxima do ponto. */
export function positionAt(text: PageText, point: Point): TextPosition | undefined {
  let best: TextPosition | undefined;
  let bestDistance = Infinity;
  text.forEach((chars, line) => {
    chars.forEach(({ quad }, char) => {
      const { dx, dy } = offsetTo(quad, point);
      const distance = dx + dy * VERTICAL_WEIGHT;
      if (distance < bestDistance) {
        bestDistance = distance;
        best = { line, char };
      }
    });
  });
  return best;
}

function lineQuad(chars: TextChar[]): Quad {
  const first = chars[0]!.quad;
  const last = chars.at(-1)!.quad;
  return [first[0], first[1], last[2], last[3], first[4], first[5], last[6], last[7]];
}

/** Trecho entre duas letras, incluindo as duas, em qualquer ordem. */
export function selectRange(
  text: PageText,
  a: TextPosition,
  b: TextPosition,
): TextSelection | undefined {
  const backwards = b.line < a.line || (b.line === a.line && b.char < a.char);
  const [start, end] = backwards ? [b, a] : [a, b];
  const quads: Quad[] = [];
  const lines: string[] = [];
  for (let line = start.line; line <= end.line; line++) {
    const chars = (text[line] ?? []).slice(
      line === start.line ? start.char : 0,
      line === end.line ? end.char + 1 : undefined,
    );
    const content = chars.map(({ c }) => c).join("");
    if (!content.trim()) continue;
    quads.push(lineQuad(chars));
    lines.push(content);
  }
  return quads.length > 0 ? { quads, text: lines.join("\n").trim() } : undefined;
}

/** Palavra na posição, sem a pontuação em volta: "(12.345-6)," vira "12.345-6". */
export function selectWord(text: PageText, at: TextPosition): TextSelection | undefined {
  const chars = text[at.line] ?? [];
  const matches = (index: number, pattern: RegExp) => pattern.test(chars[index]?.c ?? " ");
  if (!matches(at.char, /\S/)) return undefined;
  let start = at.char;
  let end = at.char;
  while (matches(start - 1, /\S/)) start--;
  while (matches(end + 1, /\S/)) end++;
  while (start < at.char && !matches(start, /[\p{L}\p{N}]/u)) start++;
  while (end > at.char && !matches(end, /[\p{L}\p{N}]/u)) end--;
  return selectRange(text, { line: at.line, char: start }, { line: at.line, char: end });
}
