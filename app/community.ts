import { useSyncExternalStore } from "react";
import type { CommunitySummary, PublicPlayer, Score, Standing } from "../functions/src/community";

// The public player lists as last downloaded (cloudCommunity.ts), shown offline too.
export interface StoredCommunity {
  readonly fetchedAt: number;
  readonly uid: string | null; // whose standing this is
  readonly summary: CommunitySummary;
  readonly standing: Standing | null;
}

// Dash, not the "persian-crossword:" prefix — cloudProgress syncs every such key as a puzzle.
export const COMMUNITY_KEY = "persian-crossword-community";
const WEEK_MS = 7 * 86_400_000;
const MIN_HOME_PLAYERS = 3;

let cache: { readonly raw: string; readonly value: StoredCommunity | null } | null = null;
const listeners = new Set<() => void>();

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null;
const isNumber = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);
const isPerson = (value: unknown): boolean => isObject(value) && typeof value.name === "string" && typeof value.emoji === "string";
const isPlayer = (value: unknown): boolean => isPerson(value) && isNumber((value as Record<string, unknown>).points);
const isPuzzle = (value: unknown): boolean => isObject(value) && typeof value.id === "string" && isNumber(value.players);
const isListOf = (value: unknown, check: (item: unknown) => boolean): boolean => Array.isArray(value) && value.every(check);
const isScore = (value: unknown): boolean =>
  value === null || (isObject(value) && isNumber(value.points) && (value.rank === null || isNumber(value.rank)));

export function parseSummary(value: unknown): CommunitySummary | null {
  return isObject(value) && value.schema === 1 && isNumber(value.generatedAt) && isNumber(value.weekStart)
    && isListOf(value.week, isPlayer) && isListOf(value.all, isPlayer) && isListOf(value.popular, isPuzzle)
    && (value.hardest === null || (isPuzzle(value.hardest) && isNumber((value.hardest as Record<string, unknown>).solved)))
    && isListOf(value.newcomers, isPerson)
    ? (value as unknown as CommunitySummary) : null;
}

export function parseStanding(value: unknown): Standing | null {
  return isObject(value) && isNumber(value.weekStart) && isScore(value.week) && isScore(value.all)
    ? (value as unknown as Standing) : null;
}

function parseStored(raw: string): StoredCommunity | null {
  try {
    const value: unknown = JSON.parse(raw);
    if (!isObject(value) || !isNumber(value.fetchedAt)) return null;
    const summary = parseSummary(value.summary);
    return summary && {
      fetchedAt: value.fetchedAt, uid: typeof value.uid === "string" ? value.uid : null, summary, standing: parseStanding(value.standing),
    };
  } catch {
    return null;
  }
}

export function loadCommunity(): StoredCommunity | null {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(COMMUNITY_KEY);
  } catch {
    // Blocked storage: the lists just stay away.
  }
  if (raw === null) return null;
  if (cache?.raw !== raw) cache = { raw, value: parseStored(raw) };
  return cache.value;
}

export function saveCommunity(value: StoredCommunity): void {
  try {
    window.localStorage.setItem(COMMUNITY_KEY, JSON.stringify(value));
  } catch {
    return; // Private mode or full storage.
  }
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener); // another tab downloaded it
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function useCommunity(): StoredCommunity | null {
  return useSyncExternalStore(subscribe, loadCommunity);
}

export type Range = "week" | "all";

// What the player sees about themselves when they aren't among the rows shown.
export type OwnRow =
  | { readonly kind: "rank"; readonly rank: number; readonly points: number }
  | { readonly kind: "hidden" | "points"; readonly points: number }
  | { readonly kind: "pending" | "invite" };

export interface PlayerContext {
  readonly uid: string | null;
  readonly hidden: boolean;
  readonly lastPlayedAt: number;
}

export interface Board {
  readonly range: Range;
  readonly rows: readonly PublicPlayer[];
  readonly ownIndex: number | null; // the player's row in `rows`
  readonly own: OwnRow | null;
}

export function weekIsCurrent(summary: CommunitySummary, now: number): boolean {
  return now < summary.weekStart + WEEK_MS;
}

// The week needs a few players before it says anything; until then the all-time list stands in.
export function homeRange(summary: CommunitySummary, now: number): Range | null {
  if (weekIsCurrent(summary, now) && summary.week.length >= MIN_HOME_PLAYERS) return "week";
  return summary.all.length >= MIN_HOME_PLAYERS ? "all" : null;
}

function ownScore({ uid, summary, standing }: StoredCommunity, range: Range, player: PlayerContext, now: number): Score | null {
  if (!standing || uid === null || uid !== player.uid) return null;
  if (range === "all") return standing.all;
  return standing.weekStart === summary.weekStart && weekIsCurrent(summary, now) ? standing.week : null;
}

export function boardFor(community: StoredCommunity, range: Range, limit: number, player: PlayerContext, now: number): Board {
  const { summary } = community;
  const rows = range === "week" && !weekIsCurrent(summary, now) ? [] : summary[range].slice(0, limit);
  const score = ownScore(community, range, player, now);
  const place = (own: OwnRow | null, ownIndex: number | null = null): Board => ({ range, rows, ownIndex, own });

  if (player.hidden) return place(score && { kind: "hidden", points: score.points });
  if (!score) return place({ kind: player.lastPlayedAt > summary.generatedAt ? "pending" : "invite" });
  const { points, rank } = score;
  if (rank === null) return place({ kind: "points", points });
  // The two documents are written one after the other, so they can disagree for a moment.
  return rows[rank - 1]?.points === points ? place(null, rank - 1) : place({ kind: "rank", rank, points });
}
