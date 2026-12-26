// @vitest-environment jsdom

import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { HelpTutorial } from "../app/components/HelpTutorial";

vi.mock("../app/AuthContext", () => ({ useAuth: () => ({ user: null }) }));

const cell = (row: number, col: number) => screen.getByRole("gridcell", { name: `ردیف ${row} ستون ${col}` });
const block = (clue: string) => within(screen.getByText(clue).closest<HTMLElement>(".active-clue-block")!);
const next = () => screen.queryByRole("button", { name: "ادامه" });

async function write(clue: string, letters: string): Promise<void> {
  for (const letter of letters) await userEvent.click(block(clue).getByRole("button", { name: `حرف ${letter}` }));
}

async function goOn(): Promise<void> {
  await userEvent.click(next()!);
}

describe("practice tutorial", () => {
  beforeEach(() => localStorage.clear());

  it("can be completed by tapping, step by step, without saving anything", async () => {
    const onClose = vi.fn();
    render(<HelpTutorial onClose={onClose} />);

    expect(screen.getByText("مرحلهٔ ۱ از ۵")).toBeInTheDocument();
    expect(cell(1, 3)).toHaveClass("cell-guide");
    expect(next()).toBeNull();
    await userEvent.click(cell(1, 3));
    expect(document.querySelector(".cell-guide")).toBeNull();
    await goOn();

    await write("سرحد", "مرز");
    await goOn();

    expect(cell(2, 3)).toHaveClass("cell-incorrect");
    const wrong = [...document.querySelectorAll(".word-cell")].find((el) => el.classList.contains("word-cell-incorrect"))!;
    await userEvent.click(wrong);
    await write("والده", "ادر");
    expect(cell(2, 3)).toHaveClass("cell-correct");
    await goOn();

    await userEvent.click(block("جاندار").getByRole("button", { name: "راهنمای این پاسخ" }));
    await goOn();

    await write("جاندار", "نده");
    // «راه» is not on screen yet: its missing square is pointed at.
    expect(cell(4, 2)).toHaveClass("cell-guide");
    await userEvent.click(cell(4, 2));
    await write("جاده", "ا");
    await goOn();

    expect(screen.getByRole("heading", { name: "ابزارهای دیگر" })).toBeInTheDocument();
    expect(localStorage).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: "شروع حل جدول" }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it("accepts typing and keeps a finished step finished", async () => {
    render(<HelpTutorial onClose={() => {}} />);
    await userEvent.click(cell(1, 3));
    await goOn();
    await userEvent.click(cell(1, 2));
    await userEvent.click(cell(1, 3));
    await userEvent.keyboard("مرز");
    expect(next()).toBeInTheDocument();
    await userEvent.keyboard("{Backspace}");
    expect(cell(1, 1)).toHaveTextContent("");
    expect(next()).toBeInTheDocument();
  });

  it("skips to the tools page and can start the practice over", async () => {
    render(<HelpTutorial onClose={() => {}} />);
    await userEvent.click(cell(1, 3));
    await goOn();
    await userEvent.click(screen.getByRole("button", { name: "رد کردن تمرین" }));
    expect(screen.getByText("سه‌نقطهٔ کنار پرسش")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "تمرین دوباره" }));
    expect(screen.getByText("مرحلهٔ ۱ از ۵")).toBeInTheDocument();
  });

  it("closes with Escape but not with a click outside", async () => {
    const onClose = vi.fn();
    render(<HelpTutorial onClose={onClose} />);
    await userEvent.click(screen.getByRole("dialog"));
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledOnce();
  });
});
