import { beforeEach, describe, expect, it } from "vitest";
import { parseState, publishedPuzzles, runCommunityUpdate, type CommunityIo } from "./communityJob.js";
import type { CommunityState, CommunitySummary, PlayerInput, PuzzleSolvers, Standing } from "./community.js";

const now = Date.parse("2026-12-30T12:00:00Z");
const player: PlayerInput = {
  uid: "a", anonymous: true, createdAt: 0, profile: { name: "پنگوئن خوش‌تیپ", emoji: "🐧" },
  board: { n1: { status: "done", percent: 100, playedAt: now } },
};
let calls: string[];
let written: { standings?: ReadonlyMap<string, Standing>; summary?: CommunitySummary; state?: CommunityState; solvers?: Readonly<Record<string, PuzzleSolvers>> };
let io: CommunityIo;

beforeEach(() => {
  calls = [];
  written = {};
  const log = <T>(name: string, value: T) => { calls.push(name); return Promise.resolve(value); };
  io = {
    readState: () => log("readState", null),
    readPlayers: () => log("readPlayers", [player]),
    readPublished: () => log("readPublished", new Map([["n1", false]])),
    writeStandings: (standings) => { written.standings = standings; return log("writeStandings", undefined); },
    writeSummary: (summary) => { written.summary = summary; return log("writeSummary", undefined); },
    writeState: (state) => { written.state = state; return log("writeState", undefined); },
    writeSolvers: (solvers) => { written.solvers = solvers; return log("writeSolvers", undefined); },
  };
});

describe("runCommunityUpdate", () => {
  it("writes what it worked out", async () => {
    await runCommunityUpdate(io, now);
    expect(written.standings!.get("a")!.all).toEqual({ points: 150, rank: 1 });
    expect(written.summary).toMatchObject({ generatedAt: now, all: [{ name: "پنگوئن خوش‌تیپ", points: 150 }] });
    expect(written.state!.players).toEqual({ a: { n1: [100, 100] } });
    expect(written.solvers).toEqual({ n1: { players: 1, solved: 1, names: [{ name: "پنگوئن خوش‌تیپ", emoji: "🐧" }] } });
  });

  it("saves its own state after the points, so a half-finished run can repeat", async () => {
    await runCommunityUpdate(io, now);
    expect(calls.slice(-4)).toEqual(["writeStandings", "writeSummary", "writeState", "writeSolvers"]);
  });

  it("writes nothing when the state can't be read", async () => {
    io.readState = () => Promise.reject(new Error("storage unavailable"));
    await expect(runCommunityUpdate(io, now)).rejects.toThrow("storage unavailable");
    expect(calls.some((c) => c.startsWith("write"))).toBe(false);
  });

  it("keeps everyone's points when the solvers can't be written", async () => {
    io.writeSolvers = () => Promise.reject(new Error("too large"));
    await expect(runCommunityUpdate(io, now)).rejects.toThrow("too large");
    expect(written.state!.players).toEqual({ a: { n1: [100, 100] } });
  });

  it("keeps the old state when the summary fails", async () => {
    io.writeSummary = () => Promise.reject(new Error("x"));
    await expect(runCommunityUpdate(io, now)).rejects.toThrow("x");
    expect(calls).not.toContain("writeState");
  });
});

describe("stored data", () => {
  it("refuses a damaged state file", () => {
    expect(() => parseState("{")).toThrow();
    expect(() => parseState('{"schema":2}')).toThrow();
    expect(() => parseState("null")).toThrow();
    expect(parseState('{"schema":1,"weekStart":1,"players":{},"standings":{}}').weekStart).toBe(1);
  });

  it("reads difficulty from the packs, taking an unreadable puzzle as normal", () => {
    const entry = (difficulty: string) => ({ json: JSON.stringify({ meta: { difficulty } }) });
    const packs = [{ puzzles: { a: entry("ویژه"), b: entry("Special"), c: entry("عادی"), d: { json: "{" } } }, {}, undefined];
    expect([...publishedPuzzles(packs)]).toEqual([["a", true], ["b", true], ["c", false], ["d", false]]);
  });
});
