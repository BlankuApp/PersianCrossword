// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest";
import {
  boardFor, COMMUNITY_KEY, homeRange, loadCommunity, parseStanding, saveCommunity,
  type PlayerContext, type StoredCommunity,
} from "../app/community";
import type { CommunitySummary, Standing } from "../functions/src/community";

const DAY = 86_400_000;
const now = 1_800_000_000_000;
const weekStart = now - 2 * DAY;
const rows = (n: number, top = 900) => Array.from({ length: n }, (_, i) => ({ name: `بازیکن ${i + 1}`, emoji: "🐧", points: top - i * 10 }));
const summary = (extra: Partial<CommunitySummary> = {}): CommunitySummary => ({
  schema: 1, generatedAt: now - 3_600_000, weekStart, week: rows(20), all: rows(20, 9000),
  popular: [{ id: "p1", players: 4 }], hardest: { id: "p2", players: 20, solved: 3 }, newcomers: [{ name: "تازه", emoji: "🍉" }], ...extra,
});
const standing = (extra: Partial<Standing> = {}): Standing => ({
  weekStart, week: { points: 160, rank: 12 }, all: { points: 700, rank: 40 }, ...extra,
});
const stored = (extra: Partial<StoredCommunity> = {}): StoredCommunity => ({ fetchedAt: now, uid: "me", summary: summary(), standing: standing(), ...extra });
const me: PlayerContext = { uid: "me", hidden: false, lastPlayedAt: 0 };

beforeEach(() => localStorage.clear());

describe("the copy on the device", () => {
  it("comes back as saved, with a stable identity", () => {
    saveCommunity(stored());
    expect(loadCommunity()).toEqual(stored());
    expect(loadCommunity()).toBe(loadCommunity());
  });

  it("ignores a damaged or partial copy", () => {
    const broken = (change: object) => JSON.stringify({ ...stored(), summary: { ...summary(), ...change } });
    for (const raw of [
      "{", "null", "{}", JSON.stringify({ ...stored(), summary: undefined }), JSON.stringify({ ...stored(), fetchedAt: "x" }),
      broken({ week: "x" }), broken({ all: [{ emoji: "🐧", points: 1 }] }), broken({ week: [null] }), broken({ schema: 2 }),
      broken({ popular: [{ id: 1 }] }), broken({ hardest: {} }), broken({ newcomers: null }), broken({ generatedAt: null }),
    ]) {
      localStorage.setItem(COMMUNITY_KEY, raw);
      expect(loadCommunity(), raw).toBeNull();
    }
  });

  it("drops only a damaged standing", () => {
    localStorage.setItem(COMMUNITY_KEY, JSON.stringify({ ...stored(), standing: { weekStart, week: { points: "x" }, all: null } }));
    expect(loadCommunity()).toEqual(stored({ standing: null }));
    expect(parseStanding({ weekStart, week: null, all: { points: 5, rank: null } })).toEqual({ weekStart, week: null, all: { points: 5, rank: null } });
    expect(parseStanding(undefined)).toBeNull();
  });
});

describe("homeRange", () => {
  it("falls back from a quiet week to all time", () => {
    expect(homeRange(summary({ week: rows(3) }), now)).toBe("week");
    expect(homeRange(summary({ week: rows(2) }), now)).toBe("all");
    expect(homeRange(summary(), weekStart + 7 * DAY)).toBe("all");
    expect(homeRange(summary({ week: [], all: rows(2) }), now)).toBeNull();
  });
});

describe("boardFor", () => {
  const board = (community: StoredCommunity, player = me, range: "week" | "all" = "week", limit = 3, at = now) =>
    boardFor(community, range, limit, player, at);

  it("marks the player inside the list", () => {
    const { points } = rows(2)[1]!;
    expect(board(stored({ standing: standing({ week: { points, rank: 2 } }) }))).toEqual({ range: "week", rows: rows(3), ownIndex: 1, own: null });
  });

  it("adds the player's own row below the list", () => {
    expect(board(stored())).toMatchObject({ ownIndex: null, own: { kind: "rank", rank: 12, points: 160 } });
    expect(board(stored(), me, "all", 20)).toMatchObject({ rows: rows(20, 9000), own: { kind: "rank", rank: 40, points: 700 } });
  });

  it("doesn't mark somebody else's row when the two documents disagree", () => {
    expect(board(stored({ standing: standing({ week: { points: 160, rank: 2 } }) }))).toMatchObject({ ownIndex: null, own: { rank: 2 } });
  });

  it("tells a player who just played to wait", () => {
    const none = stored({ standing: null });
    expect(board(none, { ...me, lastPlayedAt: none.summary.generatedAt + 1 }).own).toEqual({ kind: "pending" });
    expect(board(none, { ...me, lastPlayedAt: none.summary.generatedAt - 1 }).own).toEqual({ kind: "invite" });
  });

  it("shows a hidden player only their points", () => {
    const hidden = { ...me, hidden: true, lastPlayedAt: now };
    expect(board(stored(), hidden)).toMatchObject({ ownIndex: null, own: { kind: "hidden", points: 160 } });
    // Hidden just now: the list still has the row, which must not be pointed out.
    expect(board(stored({ standing: standing({ week: { points: 890, rank: 2 } }) }), hidden)).toMatchObject({ ownIndex: null, own: { kind: "hidden", points: 890 } });
    expect(board(stored({ standing: null }), hidden).own).toBeNull();
  });

  it("shows points without a rank when the server left the player out", () => {
    expect(board(stored({ standing: standing({ week: { points: 160, rank: null } }) })).own).toEqual({ kind: "points", points: 160 });
  });

  it("never shows another account's standing", () => {
    expect(board(stored(), { ...me, uid: "other" }).own).toEqual({ kind: "invite" });
    expect(board(stored({ uid: null }), { ...me, uid: null }).own).toEqual({ kind: "invite" });
  });

  it("ignores last week's points", () => {
    const old = stored({ standing: standing({ weekStart: weekStart - 7 * DAY }) });
    expect(board(old).own).toEqual({ kind: "invite" });
    expect(board(old, me, "all").own).toEqual({ kind: "rank", rank: 40, points: 700 });
  });

  it("has nobody in a week that is over", () => {
    const over = weekStart + 7 * DAY;
    expect(board(stored(), me, "week", 3, over)).toEqual({ range: "week", rows: [], ownIndex: null, own: { kind: "invite" } });
    expect(board(stored(), me, "all", 3, over).rows).toHaveLength(3);
  });
});
