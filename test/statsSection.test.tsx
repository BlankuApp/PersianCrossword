// @vitest-environment jsdom

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { buildStats, type AdminStats } from "../functions/src/stats";

const now = Date.now();
const response = vi.hoisted(() => ({ data: null as unknown }));
vi.mock("../app/firebase", () => ({ functions: {} }));
vi.mock("firebase/functions", () => ({ httpsCallable: () => async () => ({ data: response.data }) }));
vi.mock("../app/puzzleLibrary", () => ({ usePuzzleLibrary: () => ({ puzzles: [], ready: true, sync: "ok" }) }));

import { StatsSection } from "../app/admin/StatsSection";

const stats = buildStats(
  [
    { uid: "a", email: "a@x.com", name: "نام گوگل", nickname: "لاک‌پشت عجول ۶۳", provider: "google.com", createdAt: now, lastActiveAt: now },
    { uid: "b", nickname: "پنگوئن خوش‌تیپ ۴۱", provider: "anonymous", createdAt: now, lastActiveAt: now },
    { uid: "c", provider: "anonymous", createdAt: now, lastActiveAt: now },
  ],
  new Map(), new Map(), now,
);

// The members' table is the last one; its first row is the header.
async function memberRows() {
  await screen.findByRole("searchbox", { name: "جستجوی اعضا" });
  return within(screen.getAllByRole("table").at(-1)!).getAllByRole("row").slice(1);
}

describe("StatsSection members", () => {
  it("lists members by player name, keeping the Google name next to it, and finds them by it", async () => {
    response.data = stats;
    render(<StatsSection />);
    const [google, guest, unnamed] = await memberRows();
    expect(google).toHaveTextContent("لاک‌پشت عجول ۶۳");
    expect(google).toHaveTextContent("نام گوگل");
    expect(google).toHaveTextContent("a@x.com");
    expect(guest).toHaveTextContent("پنگوئن خوش‌تیپ ۴۱");
    expect(unnamed!.querySelector(".stats-user")).toHaveTextContent("مهمان");

    await userEvent.type(screen.getByRole("searchbox", { name: "جستجوی اعضا" }), "پنگوئن");
    expect(await memberRows()).toEqual([guest]);
  });

  it("still works with a function deployed before player names", async () => {
    const users = stats.users.map(({ nickname: _nickname, ...user }) => user);
    response.data = { ...stats, users } as unknown as AdminStats;
    render(<StatsSection />);
    const [google, guest] = await memberRows();
    expect(google!.querySelector(".stats-user > span")).toHaveTextContent("نام گوگل");
    expect(guest!.querySelector(".stats-user")).toHaveTextContent("مهمان");
    await userEvent.type(screen.getByRole("searchbox", { name: "جستجوی اعضا" }), "گوگل");
    expect(await memberRows()).toHaveLength(1);
  });
});
