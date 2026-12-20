// @vitest-environment jsdom

import "fake-indexeddb/auto";
import { afterEach, describe, expect, it, vi } from "vitest";

// Firebase can't be reached at all: the filtered-network case the seed exists for.
const cloud = vi.hoisted(() => ({ native: true }));
vi.mock("firebase/firestore", () => ({
  doc: () => "doc",
  collection: () => "collection",
  documentId: () => "__id__",
  where: () => [],
  query: () => ({}),
  getDoc: async () => {
    throw Object.assign(new Error("offline"), { code: "unavailable" });
  },
  getDocs: async () => ({ docs: [] }),
}));
vi.mock("../app/firebase", () => ({
  db: {},
  logAnalyticsEvent: () => {},
  storageFileUrl: (path: string) => `https://storage.test/${path}`,
}));
vi.mock("@capacitor/core", () => ({ Capacitor: { isNativePlatform: () => cloud.native } }));

import sample10 from "../samples/sample-10x10-garden.json";
import { listPuzzles } from "../app/puzzleLibrary";
import { readStoredCatalog } from "../app/puzzleStore";
import { startPuzzleSync } from "../app/puzzleSync";

const SYNCED_AT_KEY = "persian-crossword-catalog-synced-at";

// A seed as scripts/buildPuzzleSeed.ts writes it: raw pack documents.
function serveSeed(builtAt: number, ids: string[]): void {
  const puzzles = Object.fromEntries(
    ids.map((id) => [
      id,
      { hash: `h${id}`, file: `x/${id}.json`, json: JSON.stringify({ ...sample10, meta: { ...sample10.meta, id } }), images: {} },
    ]),
  );
  const seed = { builtAt, packs: { p001: { schema: 2, hash: ids.join("|"), puzzles } } };
  vi.stubGlobal("fetch", vi.fn(async () => ({ json: async () => seed })));
}

const ids = () => listPuzzles().map((p) => p.id).sort();

afterEach(() => {
  vi.unstubAllGlobals();
  cloud.native = true;
});

// One sequence: the device state carries over between launches, as on a real phone.
describe("the puzzles shipped with the Android app", () => {
  it("are not read on the web", async () => {
    cloud.native = false;
    serveSeed(1000, ["1"]);
    await startPuzzleSync();
    expect(fetch).not.toHaveBeenCalled();
    expect(listPuzzles()).toEqual([]);
  });

  it("fill a new install that can't reach Firebase, and stay on the device", async () => {
    serveSeed(1000, ["1", "2"]);
    await startPuzzleSync();
    expect(ids()).toEqual(["1", "2"]);
    expect(Object.keys((await readStoredCatalog()).packs)).toEqual(["p001"]);
  });

  it("replace older ones after an app update", async () => {
    serveSeed(2000, ["1", "2", "3"]);
    await startPuzzleSync();
    expect(ids()).toEqual(["1", "2", "3"]);
  });

  it("never replace puzzles downloaded after the app was built", async () => {
    window.localStorage.setItem(SYNCED_AT_KEY, "5000"); // a successful check, later than the build
    serveSeed(3000, ["1"]);
    await startPuzzleSync();
    expect(ids()).toEqual(["1", "2", "3"]);
  });
});
