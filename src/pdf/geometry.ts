import type { Quad } from "./types.ts";

export interface Bounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export function boundsOf([ax, ay, bx, by, cx, cy, dx, dy]: Quad): Bounds {
  return {
    left: Math.min(ax, bx, cx, dx),
    top: Math.min(ay, by, cy, dy),
    right: Math.max(ax, bx, cx, dx),
    bottom: Math.max(ay, by, cy, dy),
  };
}

export const quadOf = ({ left, top, right, bottom }: Bounds): Quad => [
  left, top, right, top, left, bottom, right, bottom,
];

export const overlaps = (a: Bounds, b: Bounds) =>
  a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;

/** Faixa horizontal do quad, com alturas de 0 (topo) a 1 (base). */
export function strip(quad: Quad, from: number, to: number, side = 0): Quad {
  const [ulx, uly, urx, ury, llx, lly, lrx, lry] = quad;
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const point = (x: number, y: number): [number, number] => [
    mix(mix(ulx, urx, x), mix(llx, lrx, x), y),
    mix(mix(uly, ury, x), mix(lly, lry, x), y),
  ];
  return [...point(side, from), ...point(1 - side, from), ...point(side, to), ...point(1 - side, to)];
}
