import { doc, getDoc } from "firebase/firestore";
import { loadCommunity, parseStanding, parseSummary, saveCommunity } from "./community";
import { db } from "./firebase";

const MAX_AGE_MS = 3_600_000;

interface Run {
  readonly uid: string | null;
  readonly done: Promise<void>;
}
let latest: Run | null = null;

async function download(uid: string | null, isLatest: () => boolean): Promise<void> {
  const [summary, standing] = await Promise.all([
    getDoc(doc(db, "community", "summary")).then((snap) => parseSummary(snap.data())),
    // The lists are worth showing without the player's own place in them.
    uid === null ? null : getDoc(doc(db, "users", uid, "community", "standing")).then((snap) => parseStanding(snap.data())).catch(() => null),
  ]);
  if (summary && isLatest()) saveCommunity({ fetchedAt: Date.now(), uid, summary, standing });
}

// community/summary (public) and the player's own standing, both written by the updateCommunity
// function. The lists are a nicety: any failure just leaves the copy the device already has.
export function refreshCommunity(uid: string | null): Promise<void> {
  if (latest?.uid === uid) return latest.done;
  const stored = loadCommunity();
  const age = stored ? Date.now() - stored.fetchedAt : Infinity;
  if (stored?.uid === uid && age >= 0 && age < MAX_AGE_MS) return Promise.resolve();
  const run: Run = {
    uid,
    done: download(uid, () => latest === run).catch(() => {}).finally(() => {
      if (latest === run) latest = null;
    }),
  };
  latest = run;
  return run.done;
}
