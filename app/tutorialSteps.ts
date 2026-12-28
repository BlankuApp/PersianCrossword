// The راهنما practice puzzle and its steps: pure data and completion rules (UI: HelpTutorial).
import { cellKey, compilePuzzle, createState } from "../src/index";
import type { CellKey, Coord, CrosswordJson, CrosswordState, SlotId } from "../src/index";
import { slotCellKeys, type Selection } from "./crosswordUi";
import { normalizeGridDirection } from "./progress";

// Four words in a ring, so finishing one always gives letters to the next. Rows are RTL.
export const PRACTICE_JSON: CrosswordJson = {
  version: 3,
  grid: [
    ["م", "ر", "ز"],
    ["ا", "", "ن"],
    ["د", "", "د"],
    ["ر", "ا", "ه"],
  ],
  clues: {
    horizontal: { "1": ["سرحد"], "4": ["جاده"] },
    vertical: { "1": ["والده"], "3": ["جاندار"] },
  },
};

const boardJson = normalizeGridDirection(PRACTICE_JSON);

export const PRACTICE_PUZZLE = compilePuzzle(boardJson);

export const PRACTICE_SOLUTION = createState(PRACTICE_PUZZLE, {
  cells: Object.fromEntries(
    boardJson.grid.flatMap((row, r) =>
      row.flatMap((letter, c) => (letter ? [[cellKey({ row: r, col: c }), letter] as const] : [])),
    ),
  ),
});

const MARZ: SlotId = "R1-1";
const MADAR: SlotId = "C1-1";
const ZENDEH: SlotId = "C3-1";

export interface PracticeProgress {
  readonly state: CrosswordState;
  readonly selection: Selection | undefined;
  readonly hintUsed: boolean;
}

export interface PracticeStep {
  readonly id: "select" | "write" | "fix" | "hint" | "finish";
  readonly message: string;
  readonly praise: string;
  /** The board square (LTR, col 0 = leftmost) this step is about; the last step has none of its own. */
  readonly cell?: Coord;
  /** Letters the step sets (or clears) when it starts, whatever the player did before. */
  readonly start?: Readonly<Record<CellKey, string | null>>;
  readonly isDone: (progress: PracticeProgress) => boolean;
}

const isSolved = (state: CrosswordState, slotId: SlotId) => state.checkSlot(slotId) === "correct";

export const PRACTICE_STEPS: readonly PracticeStep[] = [
  {
    id: "select",
    message: "روی خانهٔ پررنگ بزنید تا پرسش‌های افقی و عمودی آن را ببینید.",
    praise: "آفرین! این هم پرسش‌های افقی و عمودی همان خانه.",
    cell: { row: 0, col: 2 },
    isDone: ({ selection }) => !!selection && cellKey(selection.coord) === "0,2",
  },
  {
    id: "write",
    message: "پاسخ «سرحد» را بنویسید: روی حرف‌ها به‌ترتیب بزنید.",
    praise: "آفرین! حرف‌ها در جدول هم نوشته شدند.",
    cell: { row: 0, col: 2 },
    isDone: ({ state }) => isSolved(state, MARZ),
  },
  {
    id: "fix",
    message: "حرف قرمز اشتباه است. در ردیف پاسخ روی آن بزنید تا پاک شود، بعد «والده» را کامل کنید.",
    praise: "آفرین! تا وقتی «بررسی خودکار» روشن باشد، حرف اشتباه قرمز می‌شود.",
    // Not the wrong letter's own square: a selected square shows white letters, never red.
    cell: { row: 2, col: 2 },
    start: { "1,2": "خ" },
    isDone: ({ state }) => isSolved(state, MADAR),
  },
  {
    id: "hint",
    message: "گیر کردید؟ لامپ هر بار یک حرف اضافه را کنار می‌گذارد. یک بار آن را بزنید.",
    praise: "آفرین! وقتی حرف اضافه‌ای نماند، لامپ خودِ حرف درست را می‌نویسد.",
    cell: { row: 1, col: 0 },
    // An answered word has no lamp to press.
    start: { "1,0": null, "2,0": null },
    isDone: ({ state, hintUsed }) => hintUsed || isSolved(state, ZENDEH),
  },
  {
    id: "finish",
    message: "حالا خودتان بقیهٔ جدول را کامل کنید.",
    praise: "آفرین! جدول کامل شد.",
    isDone: ({ state }) => !firstUnsolvedCell(state),
  },
];

/** The first square that is empty or wrong, in reading order of the words. */
export function firstUnsolvedCell(state: CrosswordState): Coord | undefined {
  return PRACTICE_PUZZLE.slots
    .find((slot) => !isSolved(state, slot.id))
    ?.cells.find((coord) => state.getCell(coord) !== PRACTICE_SOLUTION.getCell(coord));
}

/** The square to point at: the step's own, unless one of its words is already on screen. */
export function guideCell(step: PracticeStep, { state, selection }: PracticeProgress): Coord | undefined {
  const target = step.cell ?? firstUnsolvedCell(state);
  // The first step wants this very square, not just its word on screen.
  if (!target || !selection || step.id === "select") return target;
  const shown = PRACTICE_PUZZLE.getSlotsForCell(selection.coord);
  const key = cellKey(target);
  return slotCellKeys(shown.across).has(key) || slotCellKeys(shown.down).has(key) ? undefined : target;
}
