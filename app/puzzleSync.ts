import { Capacitor } from "@capacitor/core";
import { collection, doc, documentId, getDoc, getDocs, query, where } from "firebase/firestore";
import type { CrosswordJson } from "../src/index";
import { refreshProgress } from "./cloudProgress";
import { db, logAnalyticsEvent, storageFileUrl } from "./firebase";
import {
  EMPTY_STORED_CATALOG,
  parseRemoteCatalog,
  planSync,
  sameStoredCatalog,
  type DownloadedPuzzle,
  type StoredCatalog,
  type StoredPack,
} from "./puzzleCatalog";
import {
  listPuzzles,
  markPuzzleLibraryReady,
  setPuzzleSyncState,
  setStoredCatalog,
} from "./puzzleLibrary";
import { readStoredCatalog, writeStoredCatalog } from "./puzzleStore";

// Cloud layout: scripts/firebaseAdmin.ts. A check reads catalog/index (one read), then
// downloads only the packs whose hash changed — all of them (a handful) on a new device.

// Firestore allows at most 30 values in an "in" filter.
const IN_LIMIT = 30;
// Re-check at most this often when the app comes back to the foreground.
const RECHECK_MS = 30 * 60 * 1000;
// With puzzles already on the device, a link to an unknown one waits this long for the first
// check before going home. With none, the app waits for the check to finish.
const FIRST_CHECK_WAIT_MS = 8000;

interface PackEntryDoc {
  readonly hash?: unknown;
  readonly json?: unknown;
  readonly images?: { readonly solution?: unknown; readonly source?: unknown };
}

const imageUrl = (path: unknown): string | undefined =>
  typeof path === "string" && path ? storageFileUrl(path) : undefined;

function toDownloadedPuzzle(entry: PackEntryDoc): DownloadedPuzzle | undefined {
  if (typeof entry.hash !== "string" || typeof entry.json !== "string") return undefined;
  let json: CrosswordJson;
  try {
    json = JSON.parse(entry.json) as CrosswordJson;
  } catch {
    return undefined;
  }
  if (typeof json !== "object" || json === null || !Array.isArray(json.grid)) return undefined;
  return {
    hash: entry.hash,
    json,
    solutionImageUrl: imageUrl(entry.images?.solution),
    sourceImageUrl: imageUrl(entry.images?.source),
  };
}

// A pack document whose hash differs from the catalog's (read between the uploader's pack and
// catalog writes, or after an upload that stopped halfway) is still taken as it is. It's stored
// under its own hash, so the next check sees the mismatch and fetches the pack again.
export function toStoredPack(data: unknown): StoredPack | undefined {
  const d = data as { schema?: unknown; hash?: unknown; puzzles?: unknown } | undefined;
  if (d?.schema !== 2 || typeof d.hash !== "string" || typeof d.puzzles !== "object" || d.puzzles === null) return undefined;
  const puzzles: Record<string, DownloadedPuzzle> = {};
  for (const [id, entry] of Object.entries(d.puzzles as Record<string, PackEntryDoc>)) {
    const puzzle = toDownloadedPuzzle(entry);
    if (puzzle) puzzles[id] = puzzle;
    else console.warn(`[puzzleSync] skipping unreadable puzzle ${id}`);
  }
  return { hash: d.hash, puzzles };
}

async function fetchPacks(ids: readonly string[]): Promise<Record<string, StoredPack>> {
  const chunks: string[][] = [];
  for (let i = 0; i < ids.length; i += IN_LIMIT) chunks.push(ids.slice(i, i + IN_LIMIT));
  const snaps = await Promise.all(
    chunks.map((chunk) => getDocs(query(collection(db, "puzzlePacks"), where(documentId(), "in", chunk)))),
  );
  const result: Record<string, StoredPack> = {};
  for (const snap of snaps) {
    for (const d of snap.docs) {
      const pack = toStoredPack(d.data());
      if (pack) result[d.id] = pack;
    }
  }
  return result;
}

// When this device's puzzles were last known to be current: the last successful check, or the
// build time of the seed it loaded. Storage can be unavailable; then every seed counts as newer.
const SYNCED_AT_KEY = "persian-crossword-catalog-synced-at";

function syncedAt(): number {
  try {
    return Number(window.localStorage.getItem(SYNCED_AT_KEY)) || 0;
  } catch {
    return 0;
  }
}

function setSyncedAt(time: number): void {
  try {
    window.localStorage.setItem(SYNCED_AT_KEY, String(time));
  } catch {
    // not remembered: the seed is loaded again next launch
  }
}

// The Android app ships the puzzles published when it was built (scripts/buildPuzzleSeed.ts):
// the pack documents as they are in Firestore, so a later check fetches only what changed since.
// shortcut: reads the whole seed (a few MB) on every launch, split off a small builtAt file if startup gets slow.
async function loadSeed(): Promise<{ builtAt: number; catalog: StoredCatalog } | null> {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    const data = (await (await fetch("./puzzle-seed.json")).json()) as { builtAt?: unknown; packs?: unknown } | null;
    if (typeof data?.builtAt !== "number" || typeof data.packs !== "object" || data.packs === null) return null;
    const packs: Record<string, StoredPack> = {};
    for (const [id, doc] of Object.entries(data.packs)) {
      const pack = toStoredPack(doc);
      if (pack) packs[id] = pack;
    }
    return Object.keys(packs).length ? { builtAt: data.builtAt, catalog: { packs } } : null;
  } catch {
    return null; // a build without a seed
  }
}

let _stored: StoredCatalog = EMPTY_STORED_CATALOG;

// Returns true when the device's puzzles changed.
export async function syncPuzzleCatalog(): Promise<boolean> {
  const snap = await getDoc(doc(db, "catalog", "index"));
  const remote = snap.exists() ? parseRemoteCatalog(snap.data()) : null;
  if (!remote) throw Object.assign(new Error("No puzzle catalog published"), { code: "no-catalog" });

  const { fetch, keep } = planSync(_stored, remote);
  const fetched = fetch.length ? await fetchPacks(fetch) : {};
  // A pack that couldn't be read at all keeps its old copy until next time.
  const stale = Object.fromEntries(fetch.filter((id) => !fetched[id] && _stored.packs[id]).map((id) => [id, _stored.packs[id]!]));
  const next: StoredCatalog = { packs: { ...stale, ...keep, ...fetched } };
  if (sameStoredCatalog(_stored, next)) return false;
  // Another tab may sync at the same time; both write the same catalog, the last one wins.
  await writeStoredCatalog(next);
  _stored = next;
  setStoredCatalog(next);
  refreshProgress();
  return true;
}

let _running: Promise<void> | null = null;
let _lastCheck = 0;

function check(): Promise<void> {
  _running ??= (async () => {
    setPuzzleSyncState("checking");
    try {
      await syncPuzzleCatalog();
      _lastCheck = Date.now();
      setSyncedAt(_lastCheck);
      setPuzzleSyncState("ok");
    } catch (error) {
      const code = String((error as { code?: unknown } | null)?.code ?? "unknown");
      const offline = code === "unavailable" || !navigator.onLine;
      setPuzzleSyncState(offline ? "offline" : "error");
      if (!offline) {
        console.warn("[puzzleSync] check failed", error);
        logAnalyticsEvent("puzzle_sync_error", { code });
      }
    } finally {
      _running = null;
    }
  })();
  return _running;
}

// For the home page's "try again" button.
export function retryPuzzleSync(): void {
  void check();
}

// After an admin publishes a change: bring this device up to date right away. A check already
// running may have read the catalog before the change, so a fresh one follows it.
export async function refreshPuzzleCatalog(): Promise<void> {
  if (_running) await _running;
  await check();
}

// Loads this device's puzzles, then checks for new ones now, whenever the device comes back
// online, and when the app returns to the foreground after a while.
export async function startPuzzleSync(): Promise<void> {
  _stored = await readStoredCatalog();
  // An updated app that still can't reach Firebase gets the puzzles it shipped with.
  const seed = await loadSeed();
  if (seed && seed.builtAt > syncedAt()) {
    _stored = seed.catalog;
    await writeStoredCatalog(_stored);
    setSyncedAt(seed.builtAt);
  }
  setStoredCatalog(_stored);
  refreshProgress();
  window.addEventListener("online", () => void check());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && Date.now() - _lastCheck > RECHECK_MS) void check();
  });
  const first = check();
  if (listPuzzles().length) {
    await Promise.race([first, new Promise((resolve) => setTimeout(resolve, FIRST_CHECK_WAIT_MS))]);
  } else {
    await first;
  }
  markPuzzleLibraryReady();
}
