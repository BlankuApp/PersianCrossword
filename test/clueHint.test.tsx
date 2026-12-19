// @vitest-environment jsdom

import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ActiveClue } from "../app/components/CluePanel";
import { buildLetterTray } from "../app/crosswordUi";
import { SolverPage } from "../app/pages/SolverPage";
import { loadProgress, normalizeGridDirection, saveProgress, saveSeenTutorial } from "../app/progress";
import { compilePuzzle, type CrosswordJson } from "../src/index";

vi.mock("../app/AuthContext", () => {
  const auth = { user: null, syncVersion: 0, pushChanges: () => {} };
  return { useAuth: () => auth };
});

const puzzle: CrosswordJson = {
  version: 3,
  grid: [
    ["ب", "ا", "ب", "ا"],
    ["ا", "ب", "ا", "ب"],
    ["د", "ا", "د", "ا"],
  ],
  clues: {
    horizontal: { "1": ["پدر"], "2": ["پرسش افقی دوم"], "3": ["پرسش افقی سوم"] },
    vertical: {
      "1": ["پرسش عمودی اول"], "2": ["پرسش عمودی دوم"],
      "3": ["پرسش عمودی سوم"], "4": ["پرسش عمودی چهارم"],
    },
  },
};

function clue(text: string) {
  const panel = within(screen.getByRole("region", { name: "پرسش فعال" }));
  return within(panel.getByText(text).closest<HTMLElement>(".active-clue-block")!);
}

function hint(text = "پدر") {
  return clue(text).getByRole("button", { name: "راهنمای این پاسخ" });
}

function tray(text = "پدر") {
  return within(clue(text).getByRole("group", { name: "کاشی‌های حرف" }));
}

function usable(text?: string) {
  return tray(text).getAllByRole<HTMLButtonElement>("button").filter((tile) => !tile.disabled);
}

describe("two-stage clue hints", () => {
  beforeEach(() => {
    localStorage.clear();
    saveSeenTutorial();
  });

  it("disables one decoy per activation and leaves the board and real letters intact", async () => {
    const user = userEvent.setup();
    saveProgress("hints", { cells: { "0,3": "ب" } });
    render(<SolverPage id="hints" json={puzzle} />);
    expect(usable()).toHaveLength(5);
    for (const count of [4, 3, 2]) {
      await user.click(hint());
      expect(usable()).toHaveLength(count);
      expect(tray().getByRole("button", { name: "حرف ب" })).toBeVisible();
      expect(tray().getByRole("button", { name: "حرف ا" })).toBeVisible();
      expect(loadProgress("hints").cells).toEqual({ "0,3": "ب" });
    }
  });

  it("keeps removals per clue across selection changes and restores them on reset", async () => {
    const user = userEvent.setup();
    render(<SolverPage id="hints" json={puzzle} />);
    const vertical = "پرسش عمودی اول";
    const verticalSize = usable(vertical).length;

    await user.click(hint());
    await user.click(screen.getByRole("gridcell", { name: "ردیف 2 ستون 4" }));
    expect(usable(vertical)).toHaveLength(verticalSize);
    await user.click(hint(vertical));
    await user.click(screen.getByRole("gridcell", { name: "ردیف 1 ستون 4" }));
    expect(usable()).toHaveLength(4);
    expect(usable(vertical)).toHaveLength(verticalSize - 1);

    await user.click(screen.getByRole("button", { name: "گزینه‌های بیشتر" }));
    await user.click(screen.getByRole("button", { name: "پاک کردن پاسخ‌ها" }));
    await user.click(within(screen.getByRole("dialog", { name: "تایید عملیات" }))
      .getByRole("button", { name: "تایید" }));
    expect(usable()).toHaveLength(5);
    expect(usable(vertical)).toHaveLength(verticalSize);
  });

  it("fills one cell per activation in right-to-left order and saves each letter", async () => {
    const user = userEvent.setup();
    const cells = { "0,3": "ب" };
    saveProgress("hints", { cells });
    const view = render(<SolverPage id="hints" json={puzzle} />);
    const backspace = clue("پدر").getByRole("button", { name: "پاک کردن آخرین حرف این پاسخ" });
    backspace.focus();
    await user.tab();
    expect(hint()).toHaveFocus();
    await user.keyboard(" ");
    expect(usable()).toHaveLength(4);

    await user.click(hint());
    await user.click(hint());
    expect(loadProgress("hints").cells).toEqual(cells);

    const expected = { ...cells } as Record<string, string>;
    for (const [col, letter] of [[2, "ا"], [1, "ب"], [0, "ا"]] as const) {
      await user.click(hint());
      expected[`0,${col}`] = letter;
      expect(loadProgress("hints").cells).toEqual(expected);
      expect(screen.getByRole("gridcell", { name: `ردیف 1 ستون ${col + 1}` })).toHaveTextContent(letter);
    }
    expect(hint()).toBeDisabled();

    view.unmount();
    render(<SolverPage id="hints" json={puzzle} />);
    expect(hint()).toBeDisabled();
    expect(screen.getByRole("gridcell", { name: "ردیف 1 ستون 1" })).toHaveTextContent("ا");
  });

  it("skips a filled crossing cell in a vertical answer and preserves its value", async () => {
    const user = userEvent.setup();
    saveProgress("hints", { cells: { "1,3": "ا" } });
    render(<SolverPage id="hints" json={puzzle} />);
    const vertical = "پرسش عمودی اول";
    for (let count = 0; count < 3; count += 1) await user.click(hint(vertical));

    await user.click(hint(vertical));
    expect(loadProgress("hints").cells).toEqual({ "0,3": "ب", "1,3": "ا" });
    await user.click(hint(vertical));
    expect(loadProgress("hints").cells).toEqual({ "0,3": "ب", "1,3": "ا", "2,3": "د" });
    expect(hint(vertical)).toBeDisabled();
  });

  it("leaves a full, incorrect answer available to edit after all decoys are gone", async () => {
    const user = userEvent.setup();
    const cells = { "0,3": "گ", "0,2": "ا", "0,1": "ب", "0,0": "ا" };
    saveProgress("hints", { cells });
    render(<SolverPage id="hints" json={puzzle} />);
    for (let count = 0; count < 3; count += 1) await user.click(hint());
    expect(hint()).toBeDisabled();
    expect(loadProgress("hints").cells).toEqual(cells);
    expect(clue("پدر").getByRole("button", { name: "پاک کردن آخرین حرف این پاسخ" })).toBeEnabled();
  });

  it("disables letter hints when the first empty cell has no known solution", () => {
    const across = compilePuzzle(normalizeGridDirection(puzzle)).getSlot("R1-1")!;
    const removed = buildLetterTray(across).filter((tile) => tile.isDecoy).map((tile) => tile.id);
    const onCellChange = vi.fn();
    render(
      <ActiveClue
        slots={{ across }}
        showTray
        getRemovedHintTileIds={() => removed}
        getSolutionValue={(coord) => coord.col === 3 ? undefined : "ا"}
        onCellChange={onCellChange}
      />,
    );
    expect(hint()).toBeDisabled();
    expect(onCellChange).not.toHaveBeenCalled();
  });

  it("disables a real letter tile once every box needing it holds it, whoever filled them", async () => {
    const user = userEvent.setup();
    saveProgress("hints", { cells: { "0,3": "ب" } });
    render(<SolverPage id="hints" json={puzzle} />);
    for (let count = 0; count < 3; count += 1) await user.click(hint());
    expect(tray().getByRole("button", { name: "حرف ب" })).toBeEnabled();
    await user.click(hint()); // fills 0,2 = ا, the first of two
    expect(tray().getByRole("button", { name: "حرف ا" })).toBeEnabled();
    await user.click(hint()); // fills 0,1 = ب, the second and last
    expect(tray().getAllByRole("button")).toHaveLength(5); // crossed out, never removed
    const used = tray().getByRole("button", { name: "حرف ب" });
    expect(used).toBeDisabled();
    const before = loadProgress("hints").cells;
    fireEvent.pointerDown(used);
    fireEvent.pointerUp(document);
    expect(loadProgress("hints").cells).toEqual(before);
    expect(tray().getByRole("button", { name: "حرف ا" })).toBeEnabled();
  });

  it("starts with a full tray in a different puzzle even when slot IDs match", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<SolverPage id="hints" json={puzzle} />);
    await user.click(hint());
    expect(usable()).toHaveLength(4);
    rerender(<SolverPage id="another-puzzle" json={puzzle} />);
    expect(usable()).toHaveLength(5);
  });
});
