import { describe, expect, it } from "vitest";
import { buildStats, STATS_DAYS } from "./stats.js";

const now = Date.parse("2026-10-15T12:00:00Z");
const hour = 3_600_000;

describe("buildStats", () => {
  it("aggregates users, activity, puzzles and today's AI use", () => {
    const stats = buildStats(
      [
        { uid: "a", email: "a@x.com", name: "A", provider: "google.com", createdAt: now - 2 * hour, lastActiveAt: now - hour },
        { uid: "b", nickname: "پنگوئن خوش‌تیپ ۴۱", provider: "anonymous", createdAt: now - 40 * 24 * hour, lastActiveAt: now - 10 * 24 * hour },
      ],
      new Map([
        ["a", { p1: { status: "done", percent: 100, playedAt: now - hour, solvedAt: now - hour }, p2: { status: "new" } }],
        ["b", { p1: { status: "progress", percent: 40, playedAt: now - 10 * 24 * hour } }],
      ]),
      new Map([["a", { day: "2026-10-15", count: 3 }], ["b", { day: "2026-10-14", count: 9 }]]),
      now,
    );
    expect(stats.totalUsers).toBe(2);
    expect(stats.byProvider).toEqual({ "google.com": 1, anonymous: 1 });
    expect(stats.active).toEqual({ day: 1, week: 1, month: 2 });
    expect(stats).toMatchObject({ playersEver: 2, totalPlays: 2, totalSolves: 1, aiToday: { users: 1, requests: 3 } });
    expect(stats.puzzles).toEqual([{ id: "p1", players: 2, solved: 1, avgPercent: 70, lastPlayedAt: now - hour }]);
    expect(stats.daily).toHaveLength(STATS_DAYS);
    expect(stats.daily.at(-1)).toEqual({ day: "2026-10-15", signups: 1, players: 1, solves: 1 });
    expect(stats.daily.find((d) => d.day === "2026-10-05")).toMatchObject({ players: 1 });
    expect(stats.users.map((u) => [u.email, u.played, u.solved, u.aiToday])).toEqual([["a@x.com", 1, 1, 3], ["", 1, 0, 0]]);
    expect(stats.users.map((u) => u.uid)).toEqual(["a", "b"]);
    expect(stats.users.map((u) => u.nickname)).toEqual(["", "پنگوئن خوش‌تیپ ۴۱"]);
  });

  const members = (count: number) => Array.from({ length: count }, (_, i) => ({ uid: `u${i}`, provider: "anonymous", createdAt: now, lastActiveAt: now - i }));

  it("survives a damaged scoreboard", () => {
    const board = {
      p1: { status: "done", percent: 100, playedAt: "x", solvedAt: 1e99 }, p2: { status: "progress", percent: "x", playedAt: 1e99 },
      p3: { status: "progress", percent: 40, playedAt: now },
    } as never;
    const stats = buildStats(members(1), new Map([["u0", board]]), new Map(), now);
    expect(stats.puzzles.map((p) => [p.id, p.avgPercent, p.lastPlayedAt])).toEqual([["p1", 100, 0], ["p2", 0, 0], ["p3", 40, now]]);
    expect(stats.daily.at(-1)).toMatchObject({ players: 1, solves: 0 });
  });

  it("lists quiet members too, whose names can still be public", () => {
    expect(buildStats(members(1500), new Map(), new Map(), now).users).toHaveLength(1500);
  });
});
