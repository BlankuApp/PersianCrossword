import { describe, expect, it } from "vitest";
import { createState, parseCellKey, validatePuzzleJson } from "../src/index";
import {
  PRACTICE_JSON,
  PRACTICE_PUZZLE,
  PRACTICE_SOLUTION,
  PRACTICE_STEPS,
  firstUnsolvedCell,
  guideCell,
  type PracticeStep,
} from "../app/tutorialSteps";

const step = (id: PracticeStep["id"]) => PRACTICE_STEPS.find((s) => s.id === id)!;
const at = (row: number, col: number) => ({ coord: { row, col }, direction: "across" as const });

function progress(cells: Record<string, string>, extra: { selection?: ReturnType<typeof at>; hintUsed?: boolean } = {}) {
  return { state: createState(PRACTICE_PUZZLE, { cells }), selection: extra.selection, hintUsed: extra.hintUsed ?? false };
}

const MARZ = { "0,2": "م", "0,1": "ر", "0,0": "ز" };
const SOLVED = PRACTICE_SOLUTION.toJSON().cells;

describe("practice puzzle", () => {
  it("is a valid puzzle of four crossing words", () => {
    expect(validatePuzzleJson(PRACTICE_JSON).issues).toEqual([]);
    expect(PRACTICE_PUZZLE.slots.map((slot) => slot.answer).sort()).toEqual(["راه", "زنده", "مادر", "مرز"]);
  });

  it("points only at open squares and only sets letters in open squares", () => {
    for (const { cell, start } of PRACTICE_STEPS) {
      if (cell) expect(PRACTICE_PUZZLE.isBlock(cell)).toBe(false);
      const state = createState(PRACTICE_PUZZLE);
      for (const [key, letter] of Object.entries(start ?? {})) {
        expect(() => state.setCell(parseCellKey(key)!, letter)).not.toThrow();
      }
    }
  });
});

describe("practice steps", () => {
  it("completes each step only after its own action", () => {
    expect(step("select").isDone(progress({}))).toBe(false);
    expect(step("select").isDone(progress({}, { selection: at(0, 1) }))).toBe(false);
    expect(step("select").isDone(progress({}, { selection: at(0, 2) }))).toBe(true);

    expect(step("write").isDone(progress({ ...MARZ, "0,0": "د" }))).toBe(false);
    expect(step("write").isDone(progress(MARZ))).toBe(true);

    expect(step("fix").isDone(progress({ ...SOLVED, "1,2": "خ" }))).toBe(false);
    expect(step("fix").isDone(progress(SOLVED))).toBe(true);

    expect(step("hint").isDone(progress(MARZ))).toBe(false);
    expect(step("hint").isDone(progress(MARZ, { hintUsed: true }))).toBe(true);
    // Solved by hand, there is no lamp left to press: that must not be a dead end.
    expect(step("hint").isDone(progress(SOLVED))).toBe(true);

    expect(step("finish").isDone(progress({ ...SOLVED, "3,1": "ب" }))).toBe(false);
    expect(step("finish").isDone(progress(SOLVED))).toBe(true);
  });

  it("starts the fix and hint steps unfinished even when everything is already solved", () => {
    for (const id of ["fix", "hint"] as const) {
      const cells = { ...SOLVED, ...step(id).start } as Record<string, string | null>;
      const kept = Object.fromEntries(Object.entries(cells).filter(([, letter]) => letter)) as Record<string, string>;
      expect(step(id).isDone(progress(kept))).toBe(false);
    }
  });

  it("points at the step's square until its word is on screen", () => {
    expect(guideCell(step("select"), progress({}))).toEqual({ row: 0, col: 2 });
    expect(guideCell(step("select"), progress({}, { selection: at(0, 1) }))).toEqual({ row: 0, col: 2 });
    expect(guideCell(step("fix"), progress({}, { selection: at(1, 0) }))).toEqual({ row: 2, col: 2 });
    expect(guideCell(step("fix"), progress({}, { selection: at(3, 2) }))).toBeUndefined();
    // The last step points at whatever is still missing.
    const missing = { ...SOLVED } as Record<string, string>;
    delete missing["3,1"];
    expect(firstUnsolvedCell(progress(missing).state)).toEqual({ row: 3, col: 1 });
    expect(guideCell(step("finish"), progress(missing, { selection: at(1, 0) }))).toEqual({ row: 3, col: 1 });
  });
});
