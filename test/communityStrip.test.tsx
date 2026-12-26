// @vitest-environment jsdom
import { act, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const state = vi.hoisted(() => ({
  auth: { user: { uid: "me" } as { uid: string } | null, loading: false, syncVersion: 0 },
  puzzles: [] as { id: string; title: string; difficulty: string; error?: string }[],
}));
vi.mock("../app/AuthContext", () => ({ useAuth: () => state.auth }));
vi.mock("../app/puzzleLibrary", () => ({ usePuzzleLibrary: () => ({ puzzles: state.puzzles, ready: true, sync: "ok" }) }));
vi.mock("../app/cloudCommunity", () => ({ refreshCommunity: vi.fn(async () => {}) }));

import { refreshCommunity } from "../app/cloudCommunity";
import { saveCommunity } from "../app/community";
import { CommunityStrip } from "../app/components/CommunityStrip";
import { community, names, people, seedPlayer } from "./communityFixtures";

const DAY = 86_400_000;
const region = (name: string) => screen.queryByRole("region", { name });
const week = () => region("برترین‌های این هفته");

beforeEach(() => {
  localStorage.clear();
  state.auth = { user: { uid: "me" }, loading: false, syncVersion: 0 };
  state.puzzles = [{ id: "p1", title: "ایران ۸۹۴۲", difficulty: "ویژه" }];
  vi.mocked(refreshCommunity).mockReset().mockResolvedValue();
  seedPlayer();
});

describe("CommunityStrip", () => {
  it("shows this week's top three and the player's rank", () => {
    saveCommunity(community());
    render(<CommunityStrip />);
    const rows = within(week()!).getAllByRole("listitem");
    expect(rows).toHaveLength(3);
    expect(rows[0]).toHaveTextContent(/۱.*لاک‌پشت سحرخیز.*۸۵۰ امتیاز/);
    expect(week()).not.toHaveTextContent(names[3]!);
    expect(screen.getByText("شما").parentElement).toHaveTextContent(/۱۲.*شما.*۱۶۰ امتیاز/);
    expect(within(week()!).getByRole("link", { name: "همه" })).toHaveAttribute("href", "#/garden");
  });

  it("highlights the player among the top three without repeating them", () => {
    saveCommunity(community({}, { week: { points: 840, rank: 2 } }));
    render(<CommunityStrip />);
    const rows = within(week()!).getAllByRole("listitem");
    expect(rows.map((row) => row.getAttribute("aria-current"))).toEqual([null, "true", null]);
    expect(rows[1]).toHaveTextContent("(شما)");
    expect(screen.queryByText("شما")).not.toBeInTheDocument();
  });

  it("shows the all-time list in a quiet week", () => {
    saveCommunity(community({ week: people(2, 100) }));
    render(<CommunityStrip />);
    expect(week()).not.toBeInTheDocument();
    expect(region("برترین‌های همیشه")).toHaveTextContent("۹٬۰۰۰ امتیاز");
    expect(region("برترین‌های همیشه")).toHaveTextContent("۷۰۰ امتیاز");
  });

  it("explains a missing score", () => {
    saveCommunity(community({}, null));
    const { unmount } = render(<CommunityStrip />);
    expect(week()).toHaveTextContent("یک جدول را شروع کنید تا نامتان اینجا بیاید.");
    unmount();

    seedPlayer({ playedAt: Date.now() });
    const second = render(<CommunityStrip />);
    expect(week()).toHaveTextContent("امتیاز شما در به‌روزرسانی بعدی حساب می‌شود.");
    second.unmount();

    seedPlayer({ hidden: true });
    saveCommunity(community({}, { week: { points: 90, rank: null } }));
    render(<CommunityStrip />);
    expect(week()).toHaveTextContent("در فهرست پنهان هستید");
    expect(week()).toHaveTextContent("۹۰ امتیاز");
  });

  it("opens the popular puzzle", () => {
    saveCommunity(community({ popular: [{ id: "p1", players: 5 }] }));
    render(<CommunityStrip />);
    const card = region("محبوب‌ترین جدول هفته")!;
    expect(card).toHaveTextContent("ایران ۸۹۴۲");
    expect(card).toHaveTextContent("ویژه");
    expect(within(card).getByRole("link", { name: /باز کردن/ })).toHaveAttribute("href", "#/puzzle/p1");
  });

  it("skips a popular puzzle this device doesn't have", () => {
    saveCommunity(community({ popular: [{ id: "gone", players: 9 }, { id: "p1", players: 5 }] }));
    const { unmount } = render(<CommunityStrip />);
    expect(region("محبوب‌ترین جدول هفته")).toHaveTextContent("ایران ۸۹۴۲");
    unmount();
    state.puzzles = [];
    render(<CommunityStrip />);
    expect(region("محبوب‌ترین جدول هفته")).not.toBeInTheDocument();
  });

  it("drops last week's numbers", () => {
    saveCommunity(community({ weekStart: Date.now() - 8 * DAY, popular: [{ id: "p1", players: 5 }] }));
    render(<CommunityStrip />);
    expect(region("برترین‌های همیشه")).toBeInTheDocument();
    expect(region("محبوب‌ترین جدول هفته")).not.toBeInTheDocument();
  });

  it("renders nothing without data, and asks for some once the account is known", () => {
    state.auth = { user: null, loading: true, syncVersion: 0 };
    const { container, rerender } = render(<CommunityStrip />);
    expect(container).toBeEmptyDOMElement();
    expect(refreshCommunity).not.toHaveBeenCalled();
    state.auth = { user: { uid: "me" }, loading: false, syncVersion: 0 };
    rerender(<CommunityStrip />);
    expect(refreshCommunity).toHaveBeenCalledExactlyOnceWith("me");
  });

  it("doesn't push the list down when the first data arrives", () => {
    const { container, unmount } = render(<CommunityStrip />);
    act(() => saveCommunity(community()));
    expect(container).toBeEmptyDOMElement();
    unmount();
    render(<CommunityStrip />);
    expect(week()).toBeInTheDocument();
  });

  it("updates in place when already visible", () => {
    saveCommunity(community());
    render(<CommunityStrip />);
    act(() => saveCommunity(community({ week: people(3, 990) })));
    expect(week()).toHaveTextContent("۹۹۰ امتیاز");
  });
});
