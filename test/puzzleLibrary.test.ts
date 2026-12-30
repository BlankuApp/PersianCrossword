import { describe, expect, it } from "vitest";
import { getPuzzleById, listPuzzles, setPuzzleSources, setStoredCatalog } from "../app/puzzleLibrary";
import sample10 from "../samples/sample-10x10-garden.json";
import type { CrosswordJson } from "../src/index";

const json = sample10 as CrosswordJson;
const { id: _id, ...metaWithoutId } = json.meta!;

describe("puzzle library", () => {
  it("lists downloaded puzzles by id with their images", () => {
    setStoredCatalog({
      packs: {
        p001: {
          hash: "pack",
          puzzles: { "7": { hash: "h7", json: { ...json, meta: { ...json.meta, id: "7" } }, sourceImageUrl: "https://img/7.webp" } },
        },
      },
    });
    expect(listPuzzles().map((p) => p.id)).toEqual(["7"]);
    const puzzle = getPuzzleById("7");
    expect(puzzle?.title).toBe(json.meta?.title);
    expect(puzzle?.sourceImageUrl).toBe("https://img/7.webp");
    expect(puzzle?.error).toBeUndefined();
  });

  it("falls back to the slug without meta.id", () => {
    setPuzzleSources([{ slug: "no-id", hash: "h", json: { ...json, meta: metaWithoutId } }]);
    expect(getPuzzleById("no-id")?.title).toBe(json.meta?.title);
    expect(getPuzzleById("7")).toBeUndefined();
  });

  it("turns metadata numbers into text", () => {
    const meta = { ...json.meta, id: "8", title: 9080, newspaper: 1, difficulty: 3, author: 4, publishedAt: 2026 };
    setPuzzleSources([{ slug: "8", hash: "h", json: { ...json, meta } as unknown as CrosswordJson }]);
    expect(getPuzzleById("8")).toMatchObject({ title: "9080", newspaper: "1", difficulty: "3", author: "4", publishedAt: "2026" });
  });

  it("marks a puzzle it can't read instead of dropping it", () => {
    setPuzzleSources([{ slug: "broken", hash: "h", json: { version: 3 } as unknown as CrosswordJson }]);
    expect(getPuzzleById("broken")?.error).toBeTruthy();
  });
});
