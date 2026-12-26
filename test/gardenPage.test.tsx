// @vitest-environment jsdom
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const library = vi.hoisted(() => ({ puzzles: [] as { id: string; title: string; difficulty: string }[] }));
vi.mock("../app/AuthContext", () => ({ useAuth: () => ({ user: { uid: "me" }, loading: false, syncVersion: 0 }) }));
vi.mock("../app/puzzleLibrary", () => ({ usePuzzleLibrary: () => ({ puzzles: library.puzzles, ready: true, sync: "ok" }) }));
vi.mock("../app/cloudCommunity", () => ({ refreshCommunity: vi.fn(async () => {}) }));

import { refreshCommunity } from "../app/cloudCommunity";
import { saveCommunity } from "../app/community";
import { GardenPage } from "../app/pages/GardenPage";
import { community, people, seedPlayer } from "./communityFixtures";

const DAY = 86_400_000;
const region = (name: string) => screen.queryByRole("region", { name });
const leaders = () => region("برترین بازیکنان")!;
const tab = (name: string) => screen.getByRole("button", { name });

beforeEach(() => {
  localStorage.clear();
  vi.spyOn(window, "scrollTo").mockReset().mockImplementation(() => {});
  library.puzzles = [{ id: "p1", title: "ایران ۸۹۴۲", difficulty: "ویژه" }, { id: "p2", title: "جام جم ۷۱۰۵", difficulty: "عادی" }];
  seedPlayer();
});

describe("GardenPage", () => {
  it("opens at the top, wherever the home page was scrolled to", () => {
    render(<GardenPage />);
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
  });

  it("opens on this week and switches to all time", async () => {
    saveCommunity(community());
    render(<GardenPage />);
    expect(refreshCommunity).toHaveBeenCalledWith("me");
    expect(tab("این هفته")).toHaveAttribute("aria-pressed", "true");
    expect(leaders()).toHaveTextContent("۸۵۰ امتیاز");
    expect(leaders()).toHaveTextContent("۱۶۰ امتیاز");
    await userEvent.click(tab("همیشه"));
    expect(tab("همیشه")).toHaveAttribute("aria-pressed", "true");
    expect(leaders()).toHaveTextContent("۹٬۰۰۰ امتیاز");
    expect(leaders()).toHaveTextContent("۷۰۰ امتیاز");
    expect(leaders()).not.toHaveTextContent("۸۵۰ امتیاز");
  });

  it("lists twenty players and the player's own row below them", () => {
    saveCommunity(community({ week: people(20, 900) }, { week: { points: 160, rank: 33 } }));
    render(<GardenPage />);
    expect(within(leaders()).getAllByRole("listitem")).toHaveLength(20);
    expect(screen.getByText("شما").parentElement).toHaveTextContent(/۳۳.*شما.*۱۶۰ امتیاز/);
  });

  it.each([
    ["nobody has scored", { week: [] }],
    ["the week is over", { weekStart: Date.now() - 8 * DAY }],
  ])("says so when %s this week", async (_name, summary) => {
    saveCommunity(community(summary));
    render(<GardenPage />);
    expect(leaders()).toHaveTextContent("این هفته هنوز کسی امتیاز نگرفته است.");
    await userEvent.click(tab("همیشه"));
    expect(leaders()).toHaveTextContent("۹٬۰۰۰ امتیاز");
  });

  it("explains the points", () => {
    saveCommunity(community());
    render(<GardenPage />);
    expect(leaders()).toHaveTextContent("هر ۱٪ حروف درست ۱ امتیاز، کامل‌کردن جدول ۵۰ امتیاز دیگر، و جدول ویژه دو برابر.");
  });

  it("links popular puzzles and skips ones this device doesn't have", () => {
    saveCommunity(community({ popular: [{ id: "gone", players: 9 }, { id: "p1", players: 5 }, { id: "p2", players: 3 }] }));
    render(<GardenPage />);
    const links = within(region("جدول‌های محبوب این هفته")!).getAllByRole("link");
    expect(links.map((a) => a.getAttribute("href"))).toEqual(["#/puzzle/p1", "#/puzzle/p2"]);
    expect(links[0]).toHaveTextContent(/ایران ۸۹۴۲.*۵ نفر/);
  });

  it("drops popular puzzles of a week that is over", () => {
    saveCommunity(community({ weekStart: Date.now() - 8 * DAY, popular: [{ id: "p1", players: 5 }] }));
    render(<GardenPage />);
    expect(region("جدول‌های محبوب این هفته")).not.toBeInTheDocument();
  });

  it("describes the hardest puzzle", () => {
    saveCommunity(community({ hardest: { id: "p1", players: 20, solved: 3 } }));
    const { unmount } = render(<GardenPage />);
    expect(region("سخت‌ترین جدول")).toHaveTextContent("از ۲۰ نفر، ۳ نفر حل کردند");
    expect(within(region("سخت‌ترین جدول")!).getByRole("link")).toHaveAttribute("href", "#/puzzle/p1");
    unmount();
    saveCommunity(community({ hardest: { id: "p1", players: 12, solved: 0 } }));
    render(<GardenPage />);
    expect(region("سخت‌ترین جدول")).toHaveTextContent("از ۱۲ نفر، هنوز کسی حل نکرده است");
  });

  it("welcomes newcomers", () => {
    saveCommunity(community({ newcomers: [{ name: "هندوانهٔ خندان", emoji: "🍉" }] }));
    render(<GardenPage />);
    expect(region("تازه‌واردها")).toHaveTextContent("هندوانهٔ خندان");
  });

  it("hides sections without data", () => {
    saveCommunity(community({ week: [], all: [], hardest: { id: "gone", players: 12, solved: 1 } }));
    render(<GardenPage />);
    expect(screen.queryAllByRole("region")).toHaveLength(0);
    expect(screen.getByText("هنوز آماری آماده نیست.")).toBeInTheDocument();
  });

  it("opens before anything was downloaded", () => {
    render(<GardenPage />);
    expect(screen.getByRole("heading", { name: "باغ انار" })).toBeInTheDocument();
    expect(screen.getByText("هنوز آماری آماده نیست.")).toBeInTheDocument();
  });

  it("shows when the numbers were made", () => {
    saveCommunity(community({ generatedAt: Date.parse("2026-12-26T09:00:00Z") }));
    render(<GardenPage />);
    expect(screen.getByText(/به‌روزشده: .*۱۴۰۵/)).toBeInTheDocument();
  });
});
