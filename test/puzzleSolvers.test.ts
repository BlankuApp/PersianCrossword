// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const cloud = vi.hoisted(() => ({ data: undefined as unknown, reads: [] as string[] }));
vi.mock("../app/firebase", () => ({ db: {} }));
vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...parts: string[]) => parts.join("/"),
  getDoc: async (path: string) => {
    cloud.reads.push(path);
    if (cloud.data instanceof Error) throw cloud.data;
    return { data: () => cloud.data };
  },
}));

import { loadSolvers, refreshSolvers } from "../app/puzzleSolvers";

const KEY = "persian-crossword-solvers";
const puzzles = { p1: { players: 3, solved: 1, names: [{ name: "لیموی فیلسوف", emoji: "🍋" }] } };
const store = (minutesAgo: number) =>
  localStorage.setItem(KEY, JSON.stringify({ fetchedAt: Date.now() - minutesAgo * 60_000, generatedAt: 1, puzzles: {} }));

beforeEach(() => {
  localStorage.clear();
  cloud.reads = [];
  cloud.data = { schema: 1, generatedAt: 5, puzzles: JSON.stringify(puzzles) };
});

describe("refreshSolvers", () => {
  it("downloads the public document and keeps it on the device", async () => {
    expect(loadSolvers()).toBeNull();
    expect(await refreshSolvers()).toMatchObject({ generatedAt: 5, puzzles });
    expect(cloud.reads).toEqual(["community/puzzles"]);
    expect(loadSolvers()).toMatchObject({ generatedAt: 5, puzzles });
  });

  it("downloads at most once an hour, and again after the clock went back", async () => {
    store(59);
    expect(await refreshSolvers()).toMatchObject({ generatedAt: 1 });
    expect(cloud.reads).toEqual([]);
    store(61);
    expect(await refreshSolvers()).toMatchObject({ generatedAt: 5 });
    store(-60);
    expect(await refreshSolvers()).toMatchObject({ generatedAt: 5 });
  });

  it("falls back to the old copy when offline, or when the document is missing or damaged", async () => {
    const damaged = { schema: 1, generatedAt: 5 };
    for (const bad of [
      new Error("offline"), undefined, { ...damaged, puzzles: "{" }, { ...damaged, puzzles: "null" }, { ...damaged, puzzles: "[]" },
      { ...damaged, puzzles: '{"p1":{"players":1,"solved":1,"names":[{"name":5}]}}' }, { schema: 2, generatedAt: 5, puzzles: "{}" },
    ]) {
      store(61);
      cloud.data = bad;
      expect(await refreshSolvers()).toMatchObject({ generatedAt: 1 });
      localStorage.clear();
      expect(await refreshSolvers()).toBeNull();
    }
  });

  it("ignores a damaged copy on the device", async () => {
    for (const bad of ["{", "null", '{"fetchedAt":1}', '{"fetchedAt":1,"generatedAt":1,"puzzles":{"p1":null}}']) {
      localStorage.setItem(KEY, bad);
      expect(loadSolvers()).toBeNull();
    }
    expect(await refreshSolvers()).toMatchObject({ generatedAt: 5 });
  });

  it("still answers when the device can't store anything", async () => {
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => { throw new Error("full"); });
    expect(await refreshSolvers()).toMatchObject({ generatedAt: 5 });
    setItem.mockRestore();
  });
});
