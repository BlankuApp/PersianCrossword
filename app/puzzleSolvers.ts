import { doc, getDoc } from "firebase/firestore";
import type { PuzzleSolvers } from "../functions/src/community";
import { db } from "./firebase";

// Who completed each puzzle (community/puzzles, written by the updateCommunity function), as last
// downloaded. Shown offline too; a puzzle nobody has started is missing from it.
export interface StoredSolvers {
  readonly fetchedAt: number;
  readonly generatedAt: number;
  readonly puzzles: Readonly<Record<string, PuzzleSolvers>>;
}

// Dash, not the "persian-crossword:" prefix — cloudProgress syncs every such key as a puzzle.
const KEY = "persian-crossword-solvers";
const MAX_AGE_MS = 3_600_000;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isSolvers = (value: unknown): boolean =>
  isObject(value) && isNumber(value.players) && isNumber(value.solved) && Array.isArray(value.names)
  && value.names.every((person: unknown) => isObject(person) && typeof person.name === "string" && typeof person.emoji === "string");

function parse(fetchedAt: unknown, generatedAt: unknown, puzzles: unknown): StoredSolvers | null {
  return isNumber(fetchedAt) && isNumber(generatedAt) && isObject(puzzles) && Object.values(puzzles).every(isSolvers)
    ? { fetchedAt, generatedAt, puzzles: puzzles as StoredSolvers["puzzles"] } : null;
}

export function loadSolvers(): StoredSolvers | null {
  try {
    const value: unknown = JSON.parse(window.localStorage.getItem(KEY) ?? "null");
    return isObject(value) ? parse(value.fetchedAt, value.generatedAt, value.puzzles) : null;
  } catch {
    return null; // Damaged, or storage is blocked.
  }
}

// Any failure just gives the copy the device already has.
export async function refreshSolvers(): Promise<StoredSolvers | null> {
  const stored = loadSolvers();
  const age = stored ? Date.now() - stored.fetchedAt : Infinity;
  if (age >= 0 && age < MAX_AGE_MS) return stored;
  let fresh: StoredSolvers | null = null;
  try {
    const data = (await getDoc(doc(db, "community", "puzzles"))).data();
    if (data?.schema === 1) fresh = parse(Date.now(), data.generatedAt, JSON.parse(String(data.puzzles)));
    if (fresh) window.localStorage.setItem(KEY, JSON.stringify(fresh));
  } catch {
    // Offline, damaged, or nowhere to store it.
  }
  return fresh ?? stored;
}
