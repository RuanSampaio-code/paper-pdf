import { expect, it } from "vitest";
import { movePages } from "../src/merge/pages.ts";

const pages = [..."abcdef"].map((id, page) => ({ id, docId: 1, page }));
const move = (moving: string, active: string, over: string) =>
  movePages(pages, new Set(moving), active, over).map(({ id }) => id).join("");

it.each([
  ["b", "b", "e", "acdebf"],
  ["e", "e", "b", "aebcdf"],
  ["a", "a", "f", "bcdefa"],
  ["bd", "b", "e", "acebdf"],
  ["bd", "d", "a", "bdacef"],
  ["ace", "c", "f", "bdface"],
  ["bcd", "b", "d", "abcdef"],
])("move %s, arrastando %s até %s", (moving, active, over, expected) => {
  expect(move(moving, active, over)).toBe(expected);
});
