// @vitest-environment jsdom

import { beforeEach, describe, expect, it, vi } from "vitest";

// In-memory Firestore keyed by document path, counting billed reads and writes.
type Data = Record<string, unknown>;
const fake = vi.hoisted(() => ({
  store: new Map<string, Data>(),
  reads: 0,
  writes: 0,
  hold: null as Promise<void> | null, // set to pause the next transaction until it resolves
}));

vi.mock("../app/firebase", () => ({ db: {}, logAnalyticsEvent: () => {} }));
vi.mock("firebase/firestore", () => {
  const clone = (data: Data) => JSON.parse(JSON.stringify(data)) as Data;
  const read = async (ref: { path: string }) => {
    fake.reads++;
    const data = fake.store.get(ref.path);
    return { exists: () => data !== undefined, data: () => (data ? clone(data) : undefined) };
  };
  return {
    doc: (_db: unknown, ...segments: string[]) => ({ path: segments.join("/") }),
    getDoc: read,
    runTransaction: async (_db: unknown, body: (tx: unknown) => Promise<unknown>) => {
      if (fake.hold) await fake.hold;
      const writes: Array<[string, Data]> = [];
      const result = await body({
        get: read,
        set: (ref: { path: string }, data: Data) => writes.push([ref.path, clone(data)]),
      });
      for (const [path, data] of writes) fake.store.set(path, data);
      fake.writes += writes.length;
      return result;
    },
  };
});

import { loadPlayerName, syncProfile } from "../app/cloudProfile";
import { editProfile, loadProfile, resetProfile, saveProfile, type LocalProfile } from "../app/profile";

const PATH = "users/u1/meta/profile";

function seedDevice(patch: Partial<LocalProfile> = {}) {
  saveProfile({
    name: "پنگوئن خوش‌تیپ ۴۱", emoji: "🐧", owner: "u1", hidden: false, editedAt: 0,
    dirty: false, adopting: false, cardSeen: false, mergedFrom: [], ...patch,
  });
}

function seedCloud(patch: Data = {}) {
  fake.store.set(PATH, {
    schema: 1, name: "لاک‌پشت عجول ۶۳", emoji: "🐢", hidden: false, editedAt: 10, cardSeen: false, mergedFrom: [], ...patch,
  });
}

describe("loadPlayerName", () => {
  it("reads another player's name, or null without a usable profile", async () => {
    expect(await loadPlayerName("u1")).toBeNull();
    seedCloud({ name: 5 });
    expect(await loadPlayerName("u1")).toBeNull();
    seedCloud({ name: "ا".repeat(500) });
    expect(await loadPlayerName("u1")).toBe("ا".repeat(60));
  });
});

beforeEach(() => {
  window.localStorage.clear();
  resetProfile();
  fake.store.clear();
  fake.reads = 0;
  fake.writes = 0;
  fake.hold = null;
});

describe("syncProfile", () => {
  it("uploads the device's name when the account has none", async () => {
    seedDevice({ adopting: true, mergedFrom: ["g1"] });
    await syncProfile("u1");
    expect(fake.store.get(PATH)).toEqual({
      schema: 1, name: "پنگوئن خوش‌تیپ ۴۱", emoji: "🐧", hidden: false, editedAt: 0, cardSeen: false, mergedFrom: ["g1"],
    });
    expect(loadProfile()).toMatchObject({ adopting: false, dirty: false, cardSeen: false });
  });

  it("adopts the account's name without writing", async () => {
    seedDevice();
    seedCloud();
    await syncProfile("u1");
    expect(loadProfile()).toMatchObject({ name: "لاک‌پشت عجول ۶۳", emoji: "🐢", editedAt: 10, owner: "u1" });
    expect(fake.writes).toBe(0);
  });

  it("sends a newer edit", async () => {
    seedDevice({ dirty: true, editedAt: 20 });
    seedCloud();
    await syncProfile("u1");
    expect(fake.store.get(PATH)).toMatchObject({ name: "پنگوئن خوش‌تیپ ۴۱", emoji: "🐧", editedAt: 20 });
    expect(loadProfile()).toMatchObject({ name: "پنگوئن خوش‌تیپ ۴۱", dirty: false });
  });

  it("keeps a newer edit from another device", async () => {
    seedDevice({ dirty: true, editedAt: 5 });
    seedCloud();
    await syncProfile("u1");
    expect(loadProfile()).toMatchObject({ name: "لاک‌پشت عجول ۶۳", dirty: false });
    expect(fake.writes).toBe(0);
  });

  it("never lets a guest's edit replace an account's name", async () => {
    seedDevice({ adopting: true, dirty: true, editedAt: 99 });
    seedCloud();
    await syncProfile("u1");
    expect(loadProfile()).toMatchObject({ name: "لاک‌پشت عجول ۶۳", dirty: false, adopting: false });
    expect(fake.store.get(PATH)).toMatchObject({ name: "لاک‌پشت عجول ۶۳" });
  });

  it("keeps a guest's choice to stay hidden", async () => {
    seedDevice({ adopting: true, hidden: true });
    seedCloud();
    await syncProfile("u1");
    expect(loadProfile().hidden).toBe(true);
    expect(fake.store.get(PATH)).toMatchObject({ name: "لاک‌پشت عجول ۶۳", hidden: true });
  });

  it("follows a later unhide on another device", async () => {
    seedDevice({ hidden: true, editedAt: 5 });
    seedCloud();
    await syncProfile("u1");
    expect(loadProfile().hidden).toBe(false);
  });

  it("unites card answers and merged guests on both sides", async () => {
    seedDevice({ cardSeen: true, mergedFrom: ["b", "c"] });
    seedCloud({ mergedFrom: ["a", "b"] });
    await syncProfile("u1");
    expect(loadProfile()).toMatchObject({ cardSeen: true, mergedFrom: ["a", "b", "c"] });
    expect(fake.store.get(PATH)).toMatchObject({ cardSeen: true, mergedFrom: ["a", "b", "c"] });
  });

  it("costs one read and no write when nothing changed", async () => {
    seedDevice({ dirty: true, editedAt: 20 });
    await syncProfile("u1");
    fake.reads = fake.writes = 0;
    const before = loadProfile();
    await syncProfile("u1");
    expect([fake.reads, fake.writes]).toEqual([1, 0]);
    expect(loadProfile()).toBe(before);
  });

  it("replaces a malformed cloud profile", async () => {
    seedDevice();
    fake.store.set(PATH, { name: 5 });
    await syncProfile("u1");
    expect(fake.store.get(PATH)).toMatchObject({ schema: 1, name: "پنگوئن خوش‌تیپ ۴۱" });
  });

  it("keeps an edit made during the sync and sends it next time", async () => {
    seedDevice({ dirty: true, editedAt: 20 });
    seedCloud();
    let release = () => {};
    fake.hold = new Promise((resolve) => (release = resolve));
    const running = syncProfile("u1");
    await vi.waitFor(() => expect(fake.reads).toBe(1));
    editProfile({ name: "سارا", emoji: "🐱", hidden: false });
    release();
    await running;
    expect(loadProfile()).toMatchObject({ name: "سارا", dirty: true });
    fake.hold = null;
    await syncProfile("u1");
    expect(fake.store.get(PATH)).toMatchObject({ name: "سارا", emoji: "🐱" });
    expect(loadProfile().dirty).toBe(false);
  });

  it("leaves the device alone when another account took it over", async () => {
    seedDevice({ dirty: true, editedAt: 20 });
    let release = () => {};
    fake.hold = new Promise((resolve) => (release = resolve));
    const running = syncProfile("u1");
    await vi.waitFor(() => expect(fake.reads).toBe(1));
    seedDevice({ owner: "u2", name: "سارا" });
    const taken = loadProfile();
    release();
    await running;
    expect(loadProfile()).toBe(taken);
  });

  it("does nothing for an account that doesn't own the device's profile", async () => {
    seedDevice({ owner: "u2" });
    await syncProfile("u1");
    expect([fake.reads, fake.writes]).toEqual([0, 0]);
  });
});
