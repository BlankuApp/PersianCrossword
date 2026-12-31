// @vitest-environment jsdom

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { KEYBOARD_ROWS } from "../app/crosswordUi";
import { SolverPage } from "../app/pages/SolverPage";
import { loadKeyboardMode, loadProgress, saveCheckMode, saveKeyboardMode, saveProgress, saveSeenTutorial } from "../app/progress";
import type { CrosswordJson } from "../src/index";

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
    horizontal: { "1": ["پدر"], "2": ["افقی دوم"], "3": ["افقی سوم"] },
    vertical: { "1": ["عمودی اول"], "2": ["عمودی دوم"], "3": ["عمودی سوم"], "4": ["عمودی چهارم"] },
  },
};

const keyboard = () => within(screen.getByRole("group", { name: "صفحه‌کلید" }));
const press = (letter: string) => userEvent.click(keyboard().getByRole("button", { name: `حرف ${letter}` }));
const cells = () => loadProgress("kb").cells;

describe("full keyboard", () => {
  beforeEach(() => {
    localStorage.clear();
    saveSeenTutorial();
    saveKeyboardMode("full");
  });

  it("is off until chosen", () => {
    localStorage.removeItem("persian-crossword-keyboard");
    expect(loadKeyboardMode()).toBe("tray");
    render(<SolverPage id="kb" json={puzzle} />);
    expect(screen.queryByRole("group", { name: "صفحه‌کلید" })).toBeNull();
    expect(screen.getAllByRole("group", { name: "کاشی‌های حرف" })).toHaveLength(2);
  });

  it("offers each of the 32 letters once and hides the letter trays", () => {
    render(<SolverPage id="kb" json={puzzle} />);
    expect(new Set(KEYBOARD_ROWS.flat()).size).toBe(32);
    expect(keyboard().getAllByRole("button", { name: /^حرف / })).toHaveLength(32);
    expect(screen.queryByRole("group", { name: "کاشی‌های حرف" })).toBeNull();
  });

  it("types over the gaps only, and backspace leaves crossing letters alone", async () => {
    saveProgress("kb", { cells: { "0,2": "ا" } });
    render(<SolverPage id="kb" json={puzzle} />);
    await press("ب");
    await press("ژ");
    expect(cells()).toEqual({ "0,3": "ب", "0,2": "ا", "0,1": "ژ" });
    const backspace = keyboard().getByRole("button", { name: "پاک کردن حرف" });
    await userEvent.click(backspace);
    expect(cells()).toEqual({ "0,3": "ب", "0,2": "ا" });
    await userEvent.click(backspace);
    expect(cells()).toEqual({ "0,2": "ا" });
  });

  it("undoes the letter typed in this word even after typing in another one", async () => {
    saveProgress("kb", { cells: { "0,0": "ا" } });
    render(<SolverPage id="kb" json={puzzle} />);
    await press("ب");
    await userEvent.click(screen.getByRole("button", { name: /عمودی اول/ }));
    await press("ا");
    await userEvent.click(screen.getByRole("button", { name: /پدر/ }));
    await userEvent.click(keyboard().getByRole("button", { name: "پاک کردن حرف" }));
    expect(cells()).toEqual({ "0,0": "ا", "1,3": "ا" });
  });

  it("fills the word whose clue was tapped and keeps that direction on the next square", async () => {
    render(<SolverPage id="kb" json={puzzle} />);
    await userEvent.click(screen.getByRole("button", { name: /عمودی اول/ }));
    await press("ب");
    await press("ا");
    expect(cells()).toEqual({ "0,3": "ب", "1,3": "ا" });
    await userEvent.click(screen.getByRole("gridcell", { name: "ردیف 1 ستون 3" }));
    await press("ا");
    await press("ب");
    expect(cells()).toEqual({ "0,3": "ب", "1,3": "ا", "0,2": "ا", "1,2": "ب" });
  });

  it("gives one right letter per hint until the word is full", async () => {
    const crossing = { "1,3": "ا", "2,3": "د" }; // full, so the typing stays in this word
    saveProgress("kb", { cells: crossing });
    render(<SolverPage id="kb" json={puzzle} />);
    const hint = keyboard().getByRole("button", { name: "راهنمای این پاسخ" });
    await userEvent.click(hint);
    expect(cells()).toEqual({ ...crossing, "0,3": "ب" });
    for (let i = 0; i < 3; i += 1) await userEvent.click(hint);
    expect(cells()).toEqual({ ...crossing, "0,3": "ب", "0,2": "ا", "0,1": "ب", "0,0": "ا" });
    expect(hint).toBeDisabled();
  });

  it("shows each answer's boxes, and tapping one aims the keyboard at it", async () => {
    saveProgress("kb", { cells: { "0,3": "ب" } });
    render(<SolverPage id="kb" json={puzzle} />);
    const [across, down] = screen.getAllByRole("group", { name: "خانه‌های کلمه انتخاب شده" });
    expect(across!.querySelectorAll(".word-cell")).toHaveLength(4);
    expect(down!.querySelectorAll(".word-cell")).toHaveLength(3);
    expect(across!.querySelector(".word-cell-filled")).toHaveTextContent("ب");
    await userEvent.click(down!.querySelectorAll(".word-cell")[2]!);
    await press("د");
    expect(cells()).toEqual({ "0,3": "ب", "2,3": "د" });
    // Tapping a letter erases it, and the next one goes there.
    await userEvent.click(document.querySelector(".active-clue-block-active-down .word-cell-filled")!);
    expect(cells()).toEqual({ "2,3": "د" });
    await press("پ");
    expect(cells()).toEqual({ "0,3": "پ", "2,3": "د" });
  });

  it.each(["tray", "full"] as const)("marks the word being written on the board and in the clues (%s)", async (mode) => {
    saveKeyboardMode(mode);
    render(<SolverPage id="kb" json={puzzle} />);
    const below = () => screen.getByRole("gridcell", { name: "ردیف 2 ستون 4" });
    const active = () => document.querySelector(".active-clue-block-active");
    expect(below()).toHaveClass("cell-cross-word");
    await userEvent.click(screen.getByRole("button", { name: /عمودی اول/ }));
    expect(active()).toHaveTextContent("عمودی اول");
    expect(below()).toHaveClass("cell-active-word");
    await userEvent.click(screen.getByRole("button", { name: /پدر/ }));
    expect(active()).toHaveTextContent("پدر");
    expect(below()).toHaveClass("cell-cross-word");
  });

  it.each(["tray", "full"] as const)("chooses a clue by a tap anywhere on it, but not by its menu (%s)", async (mode) => {
    saveKeyboardMode(mode);
    render(<SolverPage id="kb" json={puzzle} />);
    const active = () => document.querySelector(".active-clue-block-active")?.getAttribute("data-direction");
    const down = document.querySelector('[data-direction="down"]')!;
    expect(active()).toBe("across");
    await userEvent.click(within(down as HTMLElement).getByRole("button", { name: "گزینه‌های پرسش" }));
    expect(active()).toBe("across");
    await userEvent.click(down.querySelector(".word-cells-row")!);
    expect(active()).toBe("down");
    await userEvent.click(document.querySelector('[data-direction="across"]')!);
    expect(active()).toBe("across");
  });

  const direction = () => document.querySelector(".active-clue-block-active")?.getAttribute("data-direction");

  it("goes on to the crossing word when a word is finished, and back with the erase key", async () => {
    saveProgress("kb", { cells: { "0,3": "ب", "0,2": "ا", "0,1": "ب" } });
    render(<SolverPage id="kb" json={puzzle} />);
    await press("ا");
    expect(direction()).toBe("down");
    await userEvent.click(keyboard().getByRole("button", { name: "پاک کردن حرف" }));
    expect(direction()).toBe("across");
    expect(cells()).toEqual({ "0,3": "ب", "0,2": "ا", "0,1": "ب" });
    await press("ا");
    await press("ا");
    await press("د");
    expect(cells()).toEqual({ "0,3": "ب", "0,2": "ا", "0,1": "ب", "0,0": "ا", "1,3": "ا", "2,3": "د" });
    expect(direction()).toBe("down"); // the crossing word is already full
  });

  it("goes on to the crossing word with the letter tray too", async () => {
    saveKeyboardMode("tray");
    saveProgress("kb", { cells: { "0,3": "ب", "0,2": "ا", "0,1": "ب" } });
    render(<SolverPage id="kb" json={puzzle} />);
    expect(direction()).toBe("across");
    const tray = within(document.querySelector('[data-direction="across"]') as HTMLElement);
    await userEvent.click(tray.getAllByRole("button", { name: "حرف ا" }).find((tile) => !(tile as HTMLButtonElement).disabled)!);
    expect(cells()["0,0"]).toBe("ا");
    expect(direction()).toBe("down");
  });

  it("goes on to an empty square of the crossing word when typing on a real keyboard with the letter tray", async () => {
    saveKeyboardMode("tray");
    saveProgress("kb", { cells: { "0,3": "ب", "0,2": "ا", "0,1": "ب", "1,0": "ب" } });
    render(<SolverPage id="kb" json={puzzle} />);
    await userEvent.click(screen.getByRole("gridcell", { name: "ردیف 1 ستون 1" }));
    if (direction() === "down") await userEvent.keyboard(" ");
    await userEvent.keyboard("اد");
    expect(cells()).toEqual({ "0,3": "ب", "0,2": "ا", "0,1": "ب", "1,0": "ب", "0,0": "ا", "2,0": "د" });
  });

  it("stays on a full word with a wrong letter while letters are checked, until it is right", async () => {
    saveCheckMode(true);
    saveProgress("kb", { cells: { "0,3": "ب", "0,2": "ا", "0,1": "ب" } });
    render(<SolverPage id="kb" json={puzzle} />);
    await press("ژ");
    expect(cells()["0,0"]).toBe("ژ");
    expect(direction()).toBe("across");
    await userEvent.click(keyboard().getByRole("button", { name: "پاک کردن حرف" }));
    await press("ا");
    expect(direction()).toBe("down");
  });

  it("switches from the puzzle's menu, and remembers it", async () => {
    render(<SolverPage id="kb" json={puzzle} />);
    await userEvent.click(screen.getByRole("button", { name: "گزینه‌های بیشتر" }));
    await userEvent.click(screen.getByRole("button", { name: "صفحه‌کلید: حرف‌های پاسخ" }));
    expect(screen.queryByRole("group", { name: "صفحه‌کلید" })).toBeNull();
    expect(loadKeyboardMode()).toBe("tray");
    await userEvent.click(screen.getByRole("button", { name: "صفحه‌کلید کامل" }));
    expect(keyboard().getByRole("button", { name: "حرف ژ" })).toBeInTheDocument();
    expect(loadKeyboardMode()).toBe("full");
  });

  const redBox = () => {
    const boxes = [...document.querySelectorAll(".active-clue-block-active .word-cell")];
    return boxes.findIndex((box) => box.classList.contains("word-cell-target"));
  };

  it("puts the red box on the word's first empty square, wherever the word was tapped", async () => {
    saveProgress("kb", { cells: { "0,3": "ب", "0,1": "ب", "1,0": "ب", "2,0": "ا" } });
    render(<SolverPage id="kb" json={puzzle} />);
    expect(redBox()).toBe(1);
    await userEvent.click(screen.getByRole("gridcell", { name: "ردیف 1 ستون 1" }));
    expect(redBox()).toBe(1);
    expect(screen.getByRole("gridcell", { name: "ردیف 1 ستون 3" })).toHaveClass("cell-typing");
    await press("ا");
    expect(redBox()).toBe(3);
    expect(screen.getByText("عمودی چهارم", { selector: ".active-clue *" })).toBeInTheDocument(); // the crossing clue stayed
    await press("ا");
    expect(redBox()).toBe(-1);
    const full = cells();
    await press("ژ"); // nowhere left to type
    expect(cells()).toEqual(full);
  });

  it("goes back to a gap before the tapped box once the word's end is reached", async () => {
    render(<SolverPage id="kb" json={puzzle} />);
    const [across] = screen.getAllByRole("group", { name: "خانه‌های کلمه انتخاب شده" });
    await userEvent.click(across!.querySelectorAll(".word-cell")[2]!);
    await press("ب");
    await press("ا");
    expect(redBox()).toBe(0);
  });

  it("sends a physical keyboard's letters to the same red box", async () => {
    saveProgress("kb", { cells: { "0,3": "ب" } });
    render(<SolverPage id="kb" json={puzzle} />);
    await userEvent.click(screen.getByRole("gridcell", { name: "ردیف 1 ستون 1" }));
    await userEvent.keyboard("ا");
    expect(cells()).toEqual({ "0,3": "ب", "0,2": "ا" });
    await userEvent.keyboard("{Backspace}");
    expect(cells()).toEqual({ "0,3": "ب" });
  });
});
