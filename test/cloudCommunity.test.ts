// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const cloud = vi.hoisted(() => ({ docs: new Map<string, unknown>(), reads: [] as string[] }));
vi.mock("../app/firebase", () => ({ db: {} }));
vi.mock("firebase/firestore", () => ({
  doc: (_db: unknown, ...parts: string[]) => parts.join("/"),
  getDoc: async (path: string) => {
    cloud.reads.push(path);
    const data = cloud.docs.get(path);
    if (data instanceof Error) throw data;
    return { data: () => data };
  },
}));

import { refreshCommunity } from "../app/cloudCommunity";
import { loadCommunity, saveCommunity } from "../app/community";

const SUMMARY = "community/summary";
const STANDING = "users/me/community/standing";
const summary = { schema: 1 as const, generatedAt: 5, weekStart: 1, week: [], all: [], popular: [], hardest: null, newcomers: [] };
const standing = { weekStart: 1, week: null, all: { points: 5, rank: 1 } };

beforeEach(() => {
  localStorage.clear();
  cloud.reads = [];
  cloud.docs = new Map<string, unknown>([[SUMMARY, summary], [STANDING, standing]]);
});

describe("refreshCommunity", () => {
  it("reads both documents and stores them", async () => {
    await refreshCommunity("me");
    expect(loadCommunity()).toMatchObject({ uid: "me", summary, standing });
    expect(Date.now() - loadCommunity()!.fetchedAt).toBeLessThan(5000);
  });

  it("reads only the summary for a signed-out player", async () => {
    await refreshCommunity(null);
    expect(cloud.reads).toEqual([SUMMARY]);
    expect(loadCommunity()).toMatchObject({ uid: null, standing: null });
  });

  it("skips a copy younger than an hour for the same player", async () => {
    saveCommunity({ fetchedAt: Date.now() - 59 * 60_000, uid: "me", summary, standing: null });
    await refreshCommunity("me");
    expect(cloud.reads).toEqual([]);
    saveCommunity({ fetchedAt: Date.now() - 61 * 60_000, uid: "me", summary, standing: null });
    await refreshCommunity("me");
    expect(loadCommunity()!.standing).toEqual(standing);
  });

  it("reads again for another player, or after the clock went back", async () => {
    saveCommunity({ fetchedAt: Date.now(), uid: null, summary, standing: null });
    await refreshCommunity("me");
    expect(loadCommunity()!.uid).toBe("me");
    cloud.reads = [];
    saveCommunity({ fetchedAt: Date.now() + 86_400_000, uid: "me", summary, standing: null });
    await refreshCommunity("me");
    expect(cloud.reads).toContain(SUMMARY);
  });

  it("keeps the old copy when offline, or when the summary is missing or damaged", async () => {
    const old = { fetchedAt: 1, uid: "me", summary: { ...summary, generatedAt: 1 }, standing: null };
    for (const bad of [new Error("offline"), undefined, { schema: 1 }]) {
      saveCommunity(old);
      cloud.docs.set(SUMMARY, bad);
      await expect(refreshCommunity("me")).resolves.toBeUndefined();
      expect(loadCommunity()).toEqual(old);
    }
  });

  it("keeps a good summary when the standing can't be read", async () => {
    cloud.docs.set(STANDING, new Error("denied"));
    await refreshCommunity("me");
    expect(loadCommunity()).toMatchObject({ uid: "me", summary, standing: null });
  });

  it("shares one download between callers", async () => {
    await Promise.all([refreshCommunity("me"), refreshCommunity("me")]);
    expect(cloud.reads.filter((path) => path === SUMMARY)).toHaveLength(1);
  });

  it("doesn't let a slow answer for the previous player win", async () => {
    await Promise.all([refreshCommunity(null), refreshCommunity("me")]);
    expect(loadCommunity()!.uid).toBe("me");
  });
});
