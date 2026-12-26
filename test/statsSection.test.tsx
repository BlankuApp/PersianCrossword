// @vitest-environment jsdom

import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildStats, type AdminStats } from "../functions/src/stats";

const now = Date.now();
const response = vi.hoisted(() => ({ data: null as unknown }));
vi.mock("../app/firebase", () => ({ functions: {} }));
vi.mock("firebase/functions", () => ({ httpsCallable: () => async () => ({ data: response.data }) }));
vi.mock("../app/puzzleLibrary", () => ({ usePuzzleLibrary: () => ({ puzzles: [], ready: true, sync: "ok" }) }));
vi.mock("../app/admin/adminApi", () => ({ renamePlayer: vi.fn() }));

import { renamePlayer } from "../app/admin/adminApi";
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

afterEach(() => vi.restoreAllMocks());

describe("StatsSection members", () => {
  it("replaces an unsuitable name after asking", async () => {
    response.data = stats;
    const confirm = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
    vi.mocked(renamePlayer).mockReset().mockResolvedValueOnce("سیب خندان").mockRejectedValueOnce(new Error("offline"));
    render(<StatsSection />);
    const guest = (await memberRows())[1]!;
    const button = within(guest).getByRole("button", { name: "نام تازه برای پنگوئن خوش‌تیپ ۴۱" });
    await userEvent.click(button);
    expect(confirm).toHaveBeenCalledWith(expect.stringContaining("«پنگوئن خوش‌تیپ ۴۱»"));
    expect(renamePlayer).not.toHaveBeenCalled();
    await userEvent.click(button);
    expect(renamePlayer).toHaveBeenCalledExactlyOnceWith("b");
    expect(guest).toHaveTextContent("سیب خندان");
    expect(guest).not.toHaveTextContent("پنگوئن");
    // The new name can be found and replaced again; a failure says so.
    await userEvent.click(within(guest).getByRole("button", { name: "نام تازه برای سیب خندان" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("عوض‌کردن نام انجام نشد.");
    expect(guest).toHaveTextContent("سیب خندان");
    await userEvent.type(screen.getByRole("searchbox", { name: "جستجوی اعضا" }), "سیب");
    expect(await memberRows()).toHaveLength(1);
  });

  it("shows the hundred most recent members but finds the others", async () => {
    const users = Array.from({ length: 130 }, (_, i) => ({ ...stats.users[1]!, uid: `u${i}`, nickname: `بازیکن شماره ${i}` }));
    response.data = { ...stats, totalUsers: 130, users };
    render(<StatsSection />);
    expect(await memberRows()).toHaveLength(100);
    expect(screen.getByRole("heading", { name: /اعضای اخیراً فعال/ })).toHaveTextContent("(۱۰۰ از ۱۳۰)");
    await userEvent.type(screen.getByRole("searchbox", { name: "جستجوی اعضا" }), "شماره 129");
    expect(await memberRows()).toHaveLength(1);
  });

  it("offers no new name to a member without one, or with an older function", async () => {
    response.data = { ...stats, users: [stats.users[2], { ...stats.users[0], uid: undefined }] };
    render(<StatsSection />);
    await memberRows();
    expect(screen.queryByRole("button", { name: /نام تازه/ })).not.toBeInTheDocument();
  });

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
