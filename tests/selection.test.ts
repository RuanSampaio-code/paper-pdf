import { describe, expect, it } from "vitest";
import { historyReducer } from "../src/shared/history.ts";
import { positionAt, selectRange, selectWord } from "../src/editor/selection.ts";
import type { PageText } from "../src/pdf/types.ts";

/** Texto de largura fixa: cada letra ocupa 10 x 10. */
const page = (...lines: string[]): PageText =>
  lines.map((line, row) =>
    [...line].map((c, i) => {
      const [x, y] = [i * 10, row * 10];
      return { c, quad: [x, y, x + 10, y, x, y + 10, x + 10, y + 10] };
    }),
  );

describe("seleção de texto", () => {
  const text = page("abc def", "ghi");

  it("acha a letra mais próxima, mesmo fora do texto", () => {
    expect(positionAt(text, { x: 15, y: 5 })).toEqual({ line: 0, char: 1 });
    expect(positionAt(text, { x: 500, y: 15 })).toEqual({ line: 1, char: 2 });
    expect(positionAt([], { x: 0, y: 0 })).toBeUndefined();
  });

  it("seleciona várias linhas, em qualquer direção", () => {
    const [a, b] = [{ line: 0, char: 4 }, { line: 1, char: 1 }];
    const expected = {
      text: "def\ngh",
      quads: [
        [40, 0, 70, 0, 40, 10, 70, 10],
        [0, 10, 20, 10, 0, 20, 20, 20],
      ],
    };
    expect(selectRange(text, a, b)).toEqual(expected);
    expect(selectRange(text, b, a)).toEqual(expected);
  });

  it("seleciona a palavra sem a pontuação em volta", () => {
    const word = (line: string, char: number) => selectWord(page(line), { line: 0, char })?.text;
    expect(word("cpf (123.456-78), ok", 7)).toBe("123.456-78");
    expect(word("a ação b", 3)).toBe("ação");
    expect(word("a b", 1)).toBeUndefined();
  });
});

it("desfaz, refaz e descarta o refazer após nova mudança", () => {
  const add = (n: number) => ({ type: "change" as const, update: (list: number[]) => [...list, n] });
  let state = historyReducer({ past: [], present: [] as number[], future: [] }, add(1));
  state = historyReducer(state, add(2));
  state = historyReducer(state, { type: "undo" });
  expect(state.present).toEqual([1]);
  expect(historyReducer(state, { type: "redo" }).present).toEqual([1, 2]);
  state = historyReducer(state, add(3));
  expect(historyReducer(state, { type: "redo" }).present).toEqual([1, 3]);
});
