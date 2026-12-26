// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { StoredSolvers } from "../app/puzzleSolvers";

const solvers = vi.hoisted(() => ({
  stored: null as StoredSolvers | null,
  refresh: (() => Promise.resolve(null)) as () => Promise<StoredSolvers | null>,
}));
vi.mock("../app/puzzleSolvers", () => ({ loadSolvers: () => solvers.stored, refreshSolvers: () => solvers.refresh() }));

import { PuzzleInfoDialog } from "../app/components/PuzzleInfoDialog";
import { loadProfile, saveProfile } from "../app/profile";
import { saveMirror } from "../app/progress";
import type { CrosswordJson } from "../src/index";
import { names, seedPlayer } from "./communityFixtures";

const json = {
  version: 3, meta: { title: "جدول ۹۴۳۷", newspaper: "قدس", publishedAt: "2026-12-20", difficulty: "عادی", author: "" },
} as unknown as CrosswordJson;
const named = (count: number) => names.slice(0, count).map((name) => ({ name, emoji: "🐢" }));
const data = (players: number, solved: number, named_: { name: string; emoji: string }[] = []): StoredSolvers => ({
  fetchedAt: Date.now(), generatedAt: 1000, puzzles: { p1: { players, solved, names: named_ } },
});
const onClose = vi.fn(), onHome = vi.fn();
const show = async (value: StoredSolvers | null, solvedNow: boolean) => {
  solvers.refresh = async () => value;
  render(<PuzzleInfoDialog id="p1" json={json} solvedNow={solvedNow} onClose={onClose} onHome={onHome} />);
  await vi.waitFor(() => expect(screen.queryByText("در حال دریافت آمار…")).toBeNull());
  return screen.getByRole("dialog");
};

beforeEach(() => {
  localStorage.clear();
  onClose.mockClear();
  onHome.mockClear();
  solvers.stored = null;
});

describe("the card after solving", () => {
  it("names the players who completed the puzzle before", async () => {
    const dialog = await show(data(6, 5, named(3)), true);
    expect(dialog).toHaveAccessibleName("آفرین، جدول کامل شد!");
    expect(await screen.findByText("پیش از این، ۵ نفر این جدول را کامل کرده‌اند.")).toBeInTheDocument();
    expect(screen.getAllByRole("listitem").map((li) => li.textContent)).toEqual([
      ...named(3).map(({ name, emoji }) => `${emoji}${name}`), "و ۲ نفر دیگر",
    ]);
    expect(dialog).not.toHaveTextContent("قدس");
  });

  it("tells the first solver so, also for a puzzle nobody had started", async () => {
    const text = "تا آخرین به‌روزرسانی، کسی پیش از شما این جدول را کامل نکرده بود.";
    await show(data(4, 0), true);
    expect(await screen.findByText(text)).toBeInTheDocument();
    cleanup();
    await show({ ...data(1, 1), puzzles: {} }, true);
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it("only congratulates when there are no numbers", async () => {
    const dialog = await show(null, true);
    expect(dialog).toHaveTextContent(/^آفرین، جدول کامل شد!دیدن جدولفهرست جدول‌ها$/);
  });

  it("leads back to the puzzle or on to the list", async () => {
    const user = userEvent.setup();
    const dialog = await show(null, true);
    expect(dialog).toHaveFocus();
    await user.click(screen.getByRole("button", { name: "دیدن جدول" }));
    expect(onClose).toHaveBeenCalledTimes(1);
    await user.keyboard("{Escape}");
    expect(onClose).toHaveBeenCalledTimes(2);
    await user.click(screen.getByRole("button", { name: "فهرست جدول‌ها" }));
    expect(onHome).toHaveBeenCalledTimes(1);
  });
});

// The letter tray acts on pointerup, so the browser sends that tap's click to the card that just opened.
it("ignores the click of the tap that opened it", async () => {
  const dialog = await show(null, true);
  fireEvent.click(dialog.parentElement!, { detail: 1 });
  fireEvent.click(screen.getByRole("button", { name: "فهرست جدول‌ها" }), { detail: 1 });
  expect(onClose).not.toHaveBeenCalled();
  expect(onHome).not.toHaveBeenCalled();
  await userEvent.click(dialog.parentElement!);
  expect(onClose).toHaveBeenCalledTimes(1);
});

it("works from the keyboard", async () => {
  await show(null, true);
  screen.getByRole("button", { name: "دیدن جدول" }).focus();
  await userEvent.keyboard("{Enter}");
  expect(onClose).toHaveBeenCalledTimes(1);
});

describe("about this puzzle", () => {
  it("shows the puzzle's details and numbers", async () => {
    const dialog = await show(data(5, 3, named(3)), false);
    expect(dialog).toHaveAccessibleName("دربارهٔ این جدول");
    expect(await screen.findByText("۵ نفر شروع کرده‌اند، ۳ نفر کامل.")).toBeInTheDocument();
    for (const text of ["قدس", "عادی", "روزنامه", "تاریخ", "سطح"]) expect(screen.getByText(text)).toBeInTheDocument();
    expect(screen.queryByText("طراح")).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(3);
  });

  it("words small numbers so that they stay true", async () => {
    await show(data(5, 0), false);
    expect(await screen.findByText("تا آخرین به‌روزرسانی، ۵ نفر شروع کرده بودند و کسی کاملش نکرده بود.")).toBeInTheDocument();
    cleanup();
    await show({ ...data(1, 1), puzzles: {} }, false);
    expect(await screen.findByText("تا آخرین به‌روزرسانی، کسی این جدول را شروع نکرده بود.")).toBeInTheDocument();
  });

  it("shows the device's copy at once and says when there is none", async () => {
    solvers.stored = data(5, 3);
    solvers.refresh = () => new Promise(() => {});
    render(<PuzzleInfoDialog id="p1" json={json} solvedNow={false} onClose={onClose} onHome={onHome} />);
    expect(screen.getByText("۵ نفر شروع کرده‌اند، ۳ نفر کامل.")).toBeInTheDocument();
    cleanup();
    solvers.stored = null;
    await show(null, false);
    expect(await screen.findByText("آمار این جدول الان در دسترس نیست.")).toBeInTheDocument();
  });

  it("marks the player's own name only when their solve was already counted", async () => {
    const own = [{ name: "پنگوئن خوش‌تیپ", emoji: "🐧" }, ...named(1)];
    const solvedAt = (time: number) => saveMirror({
      owner: "me", ownerAnonymous: true, entries: { p1: { status: "done", percent: 100, v: 1, dirty: false, playedAt: time, solvedAt: time } },
    });
    seedPlayer();
    solvedAt(900);
    await show(data(2, 2, own), false);
    expect(await screen.findByText("پنگوئن خوش‌تیپ (شما)")).toBeInTheDocument();
    cleanup();
    solvedAt(1100); // someone else with the same name
    await show(data(2, 2, own), false);
    expect(await screen.findByText("پنگوئن خوش‌تیپ")).toBeInTheDocument();
  });

  it("doesn't mark a name while hidden, just renamed, or with the solve still on the device", async () => {
    const own = [{ name: "پنگوئن خوش‌تیپ", emoji: "🐧" }];
    const entry = { status: "done" as const, percent: 100, v: 1, dirty: false, playedAt: 900, solvedAt: 900 };
    const cases = [
      () => seedPlayer({ hidden: true }),
      () => { seedPlayer(); saveProfile({ ...loadProfile(), editedAt: 1100 }); },
      () => seedPlayer(),
    ];
    for (const [i, seed] of cases.entries()) {
      seed();
      saveMirror({ owner: "me", ownerAnonymous: true, entries: { p1: { ...entry, dirty: i === 2 } } });
      await show(data(1, 1, own), false);
      expect(await screen.findByText("پنگوئن خوش‌تیپ")).toBeInTheDocument();
      cleanup();
    }
  });
});
