import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { buildCommunity, type CommunityState, type CommunitySummary, type PlayerInput, type PuzzleSolvers, type Standing } from "./community.js";
import { loadMembers } from "./members.js";

export interface CommunityIo {
  readState(): Promise<CommunityState | null>; // null only when the file doesn't exist
  readPlayers(): Promise<readonly PlayerInput[]>;
  readPublished(): Promise<ReadonlyMap<string, boolean>>;
  writeStandings(changed: ReadonlyMap<string, Standing>): Promise<void>;
  writeSummary(summary: CommunitySummary): Promise<void>;
  writeState(state: CommunityState): Promise<void>;
  writeSolvers(solvers: Readonly<Record<string, PuzzleSolvers>>, now: number): Promise<void>;
}

export async function runCommunityUpdate(io: CommunityIo, now: number): Promise<void> {
  // An unreadable state stops the run: starting over would wipe everyone's week.
  const [state, players, published] = await Promise.all([io.readState(), io.readPlayers(), io.readPublished()]);
  const next = buildCommunity(players, published, state, now);
  await io.writeStandings(next.changed);
  await io.writeSummary(next.summary);
  // After the points, so a run that failed halfway is simply repeated by the next one.
  await io.writeState(next.state);
  // Every run writes these whole, so failing here must not cost anyone their points.
  await io.writeSolvers(next.solvers, now);
}

export function parseState(text: string): CommunityState {
  const state = JSON.parse(text) as CommunityState | null;
  if (state?.schema !== 1) throw new Error("Unknown community state");
  return state;
}

// Puzzle id → is it a "special" (hard) one; same rule as isSpecialDifficulty in app/puzzleListQuery.ts.
export function publishedPuzzles(packs: readonly unknown[]): Map<string, boolean> {
  const published = new Map<string, boolean>();
  for (const pack of packs as readonly ({ puzzles?: Record<string, { json?: string }> } | undefined)[]) {
    for (const [id, entry] of Object.entries(pack?.puzzles ?? {})) {
      let difficulty = "";
      try {
        difficulty = String((JSON.parse(entry.json ?? "") as { meta?: { difficulty?: unknown } }).meta?.difficulty ?? "").trim();
      } catch {
        // Unreadable: still a published puzzle.
      }
      published.set(id, difficulty === "ویژه" || difficulty.toLowerCase() === "special");
    }
  }
  return published;
}

// Private: storage.rules denies every path it doesn't name.
const stateFile = () => getStorage().bucket().file("community/state.json");
const MAX_BATCH = 500;

const io: CommunityIo = {
  async readState() {
    let text: string;
    try {
      text = (await stateFile().download())[0].toString("utf8");
    } catch (error) {
      if ((error as { code?: unknown }).code === 404) return null;
      throw error;
    }
    return parseState(text);
  },
  async readPlayers() {
    return (await loadMembers()).map((m) => ({ ...m, anonymous: m.provider === "anonymous" }));
  },
  async readPublished() {
    return publishedPuzzles((await getFirestore().collection("puzzlePacks").get()).docs.map((d) => d.data()));
  },
  async writeStandings(changed) {
    const db = getFirestore(), all = [...changed];
    for (let i = 0; i < all.length; i += MAX_BATCH) {
      const batch = db.batch();
      for (const [uid, standing] of all.slice(i, i + MAX_BATCH)) batch.set(db.doc(`users/${uid}/community/standing`), standing);
      await batch.commit();
    }
  },
  async writeSummary(summary) {
    await getFirestore().doc("community/summary").set(summary);
  },
  async writeState(state) {
    await stateFile().save(JSON.stringify(state), { contentType: "application/json", resumable: false });
  },
  // JSON text: Firestore would index every field of a map, and allows only 40,000 index entries.
  // shortcut: one document, at most 1 MiB (about 750 puzzles with ten names of the longest kind); split it per pack beyond that.
  async writeSolvers(solvers, now) {
    await getFirestore().doc("community/puzzles").set({ schema: 1, generatedAt: now, puzzles: JSON.stringify(solvers) });
  },
};

// shortcut: reads every player on each run; fine to a few thousand, track changed scoreboards beyond that.
export const updateCommunity = onSchedule(
  { schedule: "0 */3 * * *", timeZone: "Asia/Tehran", region: "us-central1", timeoutSeconds: 300, memory: "512MiB", maxInstances: 1 },
  () => runCommunityUpdate(io, Date.now()),
);
