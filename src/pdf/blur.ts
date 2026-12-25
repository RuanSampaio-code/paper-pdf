import type { Bounds } from "./geometry.ts";
import type { RenderedPage } from "./types.ts";

/** Média de cada célula, com ruído: não sobra detalhe para reconstruir. */
function averageCells({ width, height, pixels }: RenderedPage, cell: number) {
  const columns = Math.max(1, Math.ceil(width / cell));
  const rows = Math.max(1, Math.ceil(height / cell));
  const colors = new Float32Array(columns * rows * 3);
  for (let row = 0; row < rows; row++) {
    for (let column = 0; column < columns; column++) {
      const sum = [0, 0, 0];
      let count = 0;
      for (let y = Math.floor(row * cell); y < Math.min(height, (row + 1) * cell); y++) {
        for (let x = Math.floor(column * cell); x < Math.min(width, (column + 1) * cell); x++) {
          for (let c = 0; c < 3; c++) sum[c]! += pixels[(y * width + x) * 4 + c]!;
          count++;
        }
      }
      const noise = (Math.random() - 0.5) * 12;
      for (let c = 0; c < 3; c++) {
        colors[(row * columns + column) * 3 + c] = sum[c]! / Math.max(1, count) + noise;
      }
    }
  }
  return { columns, rows, colors };
}

/** Desfoque simples em uma direção; "step" é a distância entre vizinhos. */
function boxBlur(mask: Float32Array, lines: number, length: number, lineStep: number, step: number, radius: number) {
  const output = new Float32Array(mask.length);
  for (let line = 0; line < lines; line++) {
    const at = (i: number) => line * lineStep + i * step;
    let sum = 0;
    for (let i = 0; i < Math.min(radius, length); i++) sum += mask[at(i)]!;
    for (let i = 0; i < length; i++) {
      if (i + radius < length) sum += mask[at(i + radius)]!;
      if (i - radius - 1 >= 0) sum -= mask[at(i - radius - 1)]!;
      output[at(i)] = sum / (radius * 2 + 1);
    }
  }
  return output;
}

/** Manchas aleatórias com jeito de palavras. Do texto real só usa onde a linha fica. */
function fakeInk(width: number, height: number, lines: Bounds[]): Float32Array {
  let mask = new Float32Array(width * height);
  if (lines.length === 0) return mask;
  for (const { left, top, right, bottom } of lines) {
    const size = bottom - top;
    let lettersLeft = 4;
    for (let x = left; x < right; ) {
      const letter = size * (0.2 + Math.random() * 0.25);
      if (lettersLeft-- > 0) {
        const from = top + size * (0.25 + Math.random() * 0.2);
        for (let y = Math.max(0, Math.round(from)); y < Math.min(height, top + size * 0.78); y++) {
          const end = Math.min(width, right, x + letter * 0.75);
          for (let i = Math.max(0, Math.round(x)); i < end; i++) mask[y * width + i] = 1;
        }
      } else {
        lettersLeft = 2 + Math.floor(Math.random() * 8);
      }
      x += Math.max(1, letter);
    }
  }
  const tallest = Math.max(...lines.map((line) => line.bottom - line.top));
  const radius = Math.max(1, Math.round(tallest * 0.12));
  for (let pass = 0; pass < 2; pass++) {
    mask = boxBlur(mask, height, width, width, 1, radius);
    mask = boxBlur(mask, width, height, 1, width, radius);
  }
  return mask;
}

/**
 * Borrão em RGB para pôr no lugar do conteúdo. Um desfoque do texto real
 * poderia ser revertido; por isso o texto deve chegar aqui já removido de
 * "region", e as manchas são inventadas a partir da posição das linhas.
 */
export function createBlur(region: RenderedPage, lines: Bounds[], minimumCell: number): Uint8Array {
  const { width, height } = region;
  // Células grandes: em páginas escaneadas o texto faz parte da imagem.
  const cell = Math.max(minimumCell, Math.min(width, height) / 2);
  const { columns, rows, colors } = averageCells(region, cell);
  const ink = fakeInk(width, height, lines);
  const output = new Uint8Array(width * height * 3);
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const locate = (position: number, count: number) => {
    const at = Math.max(0, Math.min(count - 1, position / cell - 0.5));
    const first = Math.floor(at);
    return { first, second: Math.min(count - 1, first + 1), t: at - first };
  };
  for (let y = 0; y < height; y++) {
    const row = locate(y, rows);
    for (let x = 0; x < width; x++) {
      const column = locate(x, columns);
      const color = (c: number) => {
        const at = (r: number, k: number) => colors[(r * columns + k) * 3 + c]!;
        const upper = mix(at(row.first, column.first), at(row.first, column.second), column.t);
        const lower = mix(at(row.second, column.first), at(row.second, column.second), column.t);
        // Cinza leve: a área continua visível mesmo sobre papel em branco.
        return mix(mix(upper, lower, row.t), 128, 0.14);
      };
      const background = [color(0), color(1), color(2)];
      const inkColor = background[1]! > 110 ? 40 : 230;
      for (let c = 0; c < 3; c++) {
        const value = mix(background[c]!, inkColor, ink[y * width + x]! * 0.85);
        output[(y * width + x) * 3 + c] = Math.max(0, Math.min(255, Math.round(value)));
      }
    }
  }
  return output;
}
