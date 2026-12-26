import { describe, expect, it } from "vitest";
import { buildCommunity, WEEK_MS, weekStart, type CommunityState, type PlayerInput } from "./community.js";
import type { ScoreboardEntry } from "./stats.js";

const now = Date.parse("2026-12-30T12:00:00Z");
const week = weekStart(now);
const at = week + 3_600_000; // played this week
const DAY_MS = 86_400_000;
const published = new Map<string, boolean>([
  ...Array.from({ length: 10 }, (_, i) => [`n${i + 1}`, false] as const),
  ["s1", true],
]);

const half = (playedAt = at): ScoreboardEntry => ({ status: "progress", percent: 50, playedAt });
const part = (percent: number, playedAt = at): ScoreboardEntry => ({ status: "progress", percent, playedAt });
const done = (playedAt = at): ScoreboardEntry => ({ status: "done", percent: 100, playedAt });

function player(uid: string, board: PlayerInput["board"], extra: Partial<PlayerInput> = {}): PlayerInput {
  return { uid, anonymous: false, createdAt: 0, profile: profile(uid), board, ...extra };
}
function profile(uid: string, extra: Record<string, unknown> = {}) {
  return { name: `بازیکن ${uid}`, emoji: "🐧", hidden: false, mergedFrom: [], ...extra };
}
const run = (players: readonly PlayerInput[], state: CommunityState | null, time = now) =>
  buildCommunity(players, published, state, time);
// The state after a run in which these players had an empty scoreboard.
const known = (...uids: string[]) => run(uids.map((uid) => player(uid, {}, { anonymous: true })), null).state;
const points = (rows: readonly { name: string; points: number }[]) =>
  Object.fromEntries(rows.map((r) => [r.name.replace("بازیکن ", ""), r.points]));

describe("weekStart", () => {
  it("starts the week on Saturday in Tehran", () => {
    const saturday = Date.parse("2026-12-25T20:30:00Z");
    expect(weekStart(Date.parse("2026-12-26T12:00:00Z"))).toBe(saturday);
    expect(weekStart(saturday)).toBe(saturday);
    expect(weekStart(saturday - 1)).toBe(saturday - WEEK_MS);
    expect(weekStart(saturday + WEEK_MS - 1)).toBe(saturday);
  });
});

describe("points", () => {
  it("scores the examples in the design", () => {
    const state = known("a", "b", "c", "d");
    const { summary } = run([
      player("a", { s1: half() }), player("b", { n1: done() }), player("c", { s1: done() }),
    ], state);
    expect(points(summary.week)).toEqual({ a: 100, b: 150, c: 300 });

    const early = run([player("d", { n1: part(40) })], state).state;
    const next = run([player("d", { n1: done(at + WEEK_MS) })], early, now + WEEK_MS).summary;
    expect(points(next.week)).toEqual({ d: 110 });
    expect(points(next.all)).toEqual({ d: 150 });
  });

  it("counts nothing for the week on the first run, everything for all time", () => {
    const { summary } = run([player("a", { n1: done() })], null);
    expect(summary.week).toEqual([]);
    expect(summary.all).toEqual([{ name: "بازیکن a", emoji: "🐧", points: 150 }]);
  });

  it("carries progress made after Friday's last run into the new week", () => {
    const friday = run([player("a", { n1: part(40) })], known("a")).state;
    const { summary, state } = run([player("a", { n1: part(60) })], friday, now + WEEK_MS);
    expect(points(summary.week)).toEqual({ a: 20 });
    expect(summary.weekStart).toBe(week + WEEK_MS);
    expect(state.players.a).toEqual({ n1: [40, 60] });
  });

  it("pays in the new week for a puzzle started after Friday's last run", () => {
    const saturday = week + WEEK_MS;
    const friday = run(["a", "b", "c"].map((uid) => player(uid, {})), known("a", "b", "c"), saturday - 3 * 3_600_000).state;
    const solved = { n1: done(saturday - 3_600_000) };
    const { summary, state } = run(["a", "b", "c"].map((uid) => player(uid, solved)), friday, saturday);
    expect(points(summary.week)).toEqual({ a: 150, b: 150, c: 150 });
    expect(summary.popular).toEqual([{ id: "n1", players: 3 }]);
    expect(points(run([player("a", solved)], state, saturday + 3 * 3_600_000).summary.week)).toEqual({ a: 150 });
    // Letters from before that run are still old letters.
    expect(run([player("a", { n1: done(saturday - 4 * 3_600_000) })], friday, saturday).summary.week).toEqual([]);
  });

  it("never pays twice for a cleared puzzle", () => {
    const solved = run([player("a", { n1: done() })], known("a")).state;
    const cleared = run([player("a", { n1: { status: "new", percent: 0, playedAt: at } })], solved);
    expect(points(cleared.summary.week)).toEqual({ a: 150 });
    const again = run([player("a", { n1: done(at + WEEK_MS) })], cleared.state, now + WEEK_MS).summary;
    expect(again.week).toEqual([]);
    expect(points(again.all)).toEqual({ a: 150 });
  });

  it("ignores old progress that reaches the server late", () => {
    const { summary } = run([player("a", { n1: done(week - 1) })], known("a"));
    expect(summary.week).toEqual([]);
    expect(points(summary.all)).toEqual({ a: 150 });
  });

  it("trusts a first-seen player only up to three started puzzles", () => {
    const { summary } = run([
      player("few", { n1: half(), n2: half(), n3: half(), n4: { status: "new" } }),
      player("many", { n1: half(), n2: half(), n3: half(), n4: half() }),
    ], known("other"));
    expect(points(summary.week)).toEqual({ few: 150 });
    expect(points(summary.all)).toEqual({ few: 150, many: 200 });
  });

  it("treats a player without a scoreboard as still unseen", () => {
    const { state } = run([player("a", null)], known("other"));
    expect(state.players).not.toHaveProperty("a");
    const board = { n1: half(), n2: half(), n3: half(), n4: half() };
    expect(run([player("a", board)], state).summary.week).toEqual([]);
  });

  it("ignores unpublished puzzles", () => {
    const { summary } = run(["a", "b", "c"].map((uid) => player(uid, { gone: done() })), known("a", "b", "c"));
    expect(summary).toMatchObject({ week: [], all: [], popular: [] });
  });

  it("survives damaged data", () => {
    const board = {
      n1: part("x" as unknown as number), n2: part(NaN), n3: part(-5), n4: part(900), n5: null, n6: 7,
    } as unknown as Record<string, ScoreboardEntry>;
    const { summary } = run([
      player("a", board), player("b", { n1: half() }),
      player("c", { n1: half() }, { profile: "x" }),
      player("d", { n1: half() }, { profile: profile("d", { mergedFrom: 5 }) }),
      player("e", [] as unknown as Record<string, ScoreboardEntry>, { profile: null }),
    ], known("a", "b", "c", "d", "e"));
    expect(points(summary.week)).toEqual({ a: 99, b: 50, d: 50 });
  });

  it("is not fooled by names every object has", () => {
    const board = JSON.parse('{"__proto__": {"status":"done","playedAt":1}, "constructor": {"status":"done","playedAt":1}, "n1": {"status":"done","playedAt":1}}');
    const { summary, state } = run([player("a", board)], null);
    expect(points(summary.all)).toEqual({ a: 150 });
    expect(run([player("a", board)], JSON.parse(JSON.stringify(state))).changed.size).toBe(0);
  });
});

describe("who is listed", () => {
  it("moves a guest's marks into the account", () => {
    const guest = player("g", { n1: part(90) }, { anonymous: true });
    let { state } = run([player("g", { n1: part(40) }, { anonymous: true })], known("g"));
    state = run([guest], state, now + WEEK_MS).state;
    expect(state.players.g).toEqual({ n1: [40, 90] });
    const account = player("a", { n1: part(90, at + WEEK_MS) }, { profile: profile("a", { mergedFrom: ["g"] }) });
    const result = run([guest, account], state, now + WEEK_MS);
    expect(points(result.summary.week)).toEqual({ a: 50 });
    expect(points(result.summary.all)).toEqual({ a: 90 });
    expect(result.changed.has("g")).toBe(false);
    // Still so in the next run and after the week turns.
    expect(points(run([account, guest], result.state, now + WEEK_MS).summary.week)).toEqual({ a: 50 });
    expect(run([account, guest], result.state, now + 2 * WEEK_MS).summary.week).toEqual([]);
  });

  it("leaves a merged guest out of the puzzle numbers", () => {
    const { summary } = run([
      player("g", { n1: half() }, { anonymous: true }),
      player("a", { n1: half() }, { profile: profile("a", { mergedFrom: ["g"] }) }),
      player("b", { n1: half() }),
    ], known("g", "a", "b"));
    expect(summary.popular).toEqual([]);
  });

  it("doesn't drop a real account named in mergedFrom, or a player naming themselves", () => {
    const { summary } = run([
      player("real", { n1: half() }),
      player("a", { n1: done() }, { profile: profile("a", { mergedFrom: ["real"] }) }),
      player("self", { n1: part(20) }, { anonymous: true, profile: profile("self", { mergedFrom: ["self"] }) }),
    ], known("real", "a", "self"));
    expect(points(summary.week)).toEqual({ a: 150, real: 50, self: 20 });
  });

  it("keeps hidden and unnamed players out, closing the gap", () => {
    const { summary, changed } = run([
      player("a", { n1: done() }),
      player("b", { n1: part(90) }, { profile: profile("b", { hidden: true }) }),
      player("c", { n1: part(80) }, { profile: profile("c", { name: "x@y.com" }) }),
      player("d", { n1: part(70) }, { profile: profile("d", { emoji: "🍆" }) }),
      player("e", { n1: part(60) }, { profile: undefined }),
      player("f", { n1: half() }),
    ], known("a", "b", "c", "d", "e", "f"));
    expect(points(summary.week)).toEqual({ a: 150, f: 50 });
    expect(changed.get("f")!.week).toEqual({ points: 50, rank: 2 });
    expect(changed.get("b")).toEqual({ weekStart: week, week: { points: 90, rank: null }, all: { points: 90, rank: null } });
    expect(changed.get("c")!.week!.rank).toBeNull();
  });

  it("ranks ties by finished puzzles", () => {
    const { summary, changed } = run([
      player("a", { n1: half(), n2: half(), n3: half() }), player("b", { n1: done() }),
    ], known("a", "b"));
    expect(summary.week.map((r) => r.name)).toEqual(["بازیکن b", "بازیکن a"]);
    expect([changed.get("b")!.week!.rank, changed.get("a")!.week!.rank]).toEqual([1, 2]);
  });

  it("publishes twenty players and ranks the rest", () => {
    const uids = Array.from({ length: 25 }, (_, i) => `p${String(i).padStart(2, "0")}`);
    const { summary, changed } = run(uids.map((uid, i) => player(uid, { n1: part(90 - i) })), known(...uids));
    expect(summary.week).toHaveLength(20);
    expect(summary.all).toHaveLength(20);
    expect(changed.get("p24")!.week).toEqual({ points: 66, rank: 25 });
  });

  it("shows only true newcomers", () => {
    const fresh = { createdAt: now - 2 * DAY_MS };
    const { summary } = run([
      player("new", { n1: half(now - DAY_MS) }, fresh),
      player("newer", { n1: half(now - DAY_MS) }, { createdAt: now - DAY_MS }),
      player("veteran", { n1: half(now - 10 * DAY_MS) }, fresh),
      player("imported", { n1: half(0) }, fresh),
      player("old", { n1: half() }, { createdAt: now - 8 * DAY_MS }),
      player("idle", { n1: { status: "new" } }, fresh),
      player("hidden", { n1: half() }, { ...fresh, profile: profile("hidden", { hidden: true }) }),
      player("guest", { n1: half() }, { anonymous: true, createdAt: now - 30 * DAY_MS }),
      player("joined", { n1: half() }, { ...fresh, profile: profile("joined", { mergedFrom: ["guest"] }) }),
    ], null);
    expect(summary.newcomers).toEqual([
      { name: "بازیکن newer", emoji: "🐧" }, { name: "بازیکن new", emoji: "🐧" },
    ]);
  });
});

describe("puzzle numbers", () => {
  it("still counts hidden players", () => {
    const players = [
      player("a", { n1: half() }), player("b", { n1: half() }),
      player("c", { n1: half(), n2: half() }, { profile: profile("c", { hidden: true }) }),
    ];
    expect(run(players, known("a", "b", "c")).summary.popular).toEqual([{ id: "n1", players: 3 }]);
    expect(run(players.slice(1), known("b", "c")).summary.popular).toEqual([]);
  });

  it("picks the hardest puzzle among those with ten players", () => {
    const uids = Array.from({ length: 10 }, (_, i) => `p${i}`);
    const { summary } = run(uids.map((uid, i) => player(uid, {
      n1: i < 2 ? done() : half(), n2: i < 5 ? done() : half(), ...(i < 9 ? { n3: half() } : {}),
    })), null);
    expect(summary.hardest).toEqual({ id: "n1", players: 10, solved: 2 });
  });

  it("names no hardest puzzle when everyone solves everything", () => {
    const uids = Array.from({ length: 10 }, (_, i) => `p${i}`);
    expect(run(uids.map((uid) => player(uid, { n1: done() })), null).summary.hardest).toBeNull();
  });
});

describe("what is written", () => {
  const players = [player("uid-one", { n1: done() }), player("uid-two", { s1: half() }, { profile: profile("x") })];

  it("reports only standings that changed", () => {
    const first = run(players, known("uid-one", "uid-two"));
    expect(first.changed.size).toBe(2);
    // The state goes through a file.
    expect(run(players, JSON.parse(JSON.stringify(first.state))).changed.size).toBe(0);
  });

  it("writes no standing for a player without points", () => {
    expect(run([player("a", { n1: part(0) }), player("b", {})], null).changed.size).toBe(0);
  });

  it("never publishes a uid", () => {
    const named = players.map((p, i) => ({ ...p, profile: profile("", { name: `بازیکن ${i}` }) }));
    const text = JSON.stringify(run(named, null).summary);
    expect(text).toContain("بازیکن");
    expect(text).not.toContain("uid-");
  });
});

describe("who solved a puzzle", () => {
  const solvedAt = (time: unknown): ScoreboardEntry => ({ ...done(), solvedAt: time as number });
  const named = (...uids: string[]) => uids.map((uid) => ({ name: `بازیکن ${uid}`, emoji: "🐧" }));

  it("counts players and names the solvers, latest first", () => {
    const { solvers } = run([
      player("a", { n1: solvedAt(week - DAY_MS) }), player("b", { n1: solvedAt(at) }), player("c", { n1: half(), s1: part(0) }),
    ], null);
    expect(solvers).toEqual({
      n1: { players: 3, solved: 2, names: named("b", "a") },
      s1: { players: 1, solved: 0, names: [] },
    });
  });

  it("only counts hidden, unnamed and further solvers", () => {
    const uids = Array.from({ length: 12 }, (_, i) => `p${String(i).padStart(2, "0")}`);
    const { solvers } = run([
      player("hidden", { n1: solvedAt(now) }, { profile: profile("hidden", { hidden: true }) }),
      player("unnamed", { n1: solvedAt(now) }, { profile: undefined }),
      ...uids.map((uid, i) => player(uid, { n1: solvedAt(at - i) })),
    ], null);
    expect(solvers.n1).toEqual({ players: 14, solved: 14, names: named(...uids.slice(0, 10)) });
  });

  it("counts a merged guest once and keeps a cleared puzzle solved", () => {
    const guest = player("g", { n1: solvedAt(at) }, { anonymous: true });
    const { state } = run([guest], null);
    const account = player("a", { n1: { status: "new" } }, { profile: profile("a", { mergedFrom: ["g"] }) });
    expect(run([guest, account], state).solvers.n1).toEqual({ players: 1, solved: 1, names: named("a") });
  });

  it("gives an impossible time no advantage", () => {
    const { solvers } = run([
      player("a", { n1: solvedAt("x") }), player("b", { n1: solvedAt(now + DAY_MS) }), player("c", { n1: solvedAt(NaN) }),
      player("d", { n1: solvedAt(at) }),
    ], null);
    expect(solvers.n1!.names).toEqual(named("d", "a", "b", "c"));
  });

  it("only counts a player whose name is far longer than any real one", () => {
    const { solvers } = run([player("a", { n1: done() }, { profile: profile("a", { name: "بّّّ".repeat(29) }) })], null);
    expect(solvers.n1).toEqual({ players: 1, solved: 1, names: [] });
  });

  it("holds no uid and no unpublished puzzle", () => {
    const { solvers } = run([player("uid-one", { n1: done(), gone: done() }, { profile: profile("x") })], null);
    expect(Object.keys(solvers)).toEqual(["n1"]);
    expect(JSON.stringify(solvers)).not.toContain("uid-");
  });
});
