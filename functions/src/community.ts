import { PLAYER_EMOJI, publicName } from "./playerName.js";
import type { ScoreboardEntry } from "./stats.js";

// The public player lists ("Anar garden"), worked out from every player's scoreboard.
// Pure: communityJob.ts reads the players and writes the results.

export interface PlayerInput {
  readonly uid: string;
  readonly anonymous: boolean;
  readonly createdAt: number;
  readonly profile: unknown; // raw meta/profile data; players write it themselves
  readonly board: Readonly<Record<string, ScoreboardEntry>> | null; // null = no scoreboard document
}

// Per puzzle: percent when the week began, and the best percent ever reached. Neither goes
// down, so clearing a puzzle and filling it in again earns nothing.
export type Marks = Record<string, readonly [start: number, best: number]>;

export interface Score {
  readonly points: number;
  readonly rank: number | null; // null = not in the public list
}

export interface Standing {
  readonly weekStart: number;
  readonly week: Score | null; // null = no points
  readonly all: Score | null;
}

export interface CommunityState {
  readonly schema: 1;
  readonly weekStart: number;
  readonly ranAt: number;
  readonly players: Readonly<Record<string, Marks>>;
  readonly standings: Readonly<Record<string, Standing>>; // as last written, to write only changes
}

export interface PublicName {
  readonly name: string;
  readonly emoji: string;
}

export interface PublicPlayer extends PublicName {
  readonly points: number;
}

export interface PuzzleSolvers {
  readonly players: number;
  readonly solved: number;
  readonly names: readonly PublicName[]; // latest solve first; hidden and unnamed players are only counted
}

export interface CommunitySummary {
  readonly schema: 1;
  readonly generatedAt: number;
  readonly weekStart: number;
  readonly week: readonly PublicPlayer[];
  readonly all: readonly PublicPlayer[];
  readonly popular: readonly { readonly id: string; readonly players: number }[]; // this week
  readonly hardest: { readonly id: string; readonly players: number; readonly solved: number } | null;
  readonly newcomers: readonly PublicName[];
}

const DAY_MS = 86_400_000;
export const WEEK_MS = 7 * DAY_MS;
// Iran dropped daylight saving time in 2022.
const TEHRAN_OFFSET_MS = 3.5 * 3_600_000;
// 1970-01-01 was a Thursday, so the first Saturday was day 2.
const FIRST_SATURDAY_MS = 2 * DAY_MS;

const DONE_BONUS = 50;
const LIST_SIZE = 20;
const MAX_POPULAR = 5;
const MIN_POPULAR_PLAYERS = 3;
const MIN_HARDEST_PLAYERS = 10;
const MAX_NEWCOMERS = 8;
const MAX_SOLVER_NAMES = 10;
// Hundreds of puzzles share one document of at most 1 MiB; a real name stays far below this.
const MAX_SOLVER_NAME_BYTES = 100;
// A first-seen player with more puzzles than this is an old one whose letters just reached the
// cloud; an upgraded device dates them all "now" (upgradeLocalProgress), so playedAt can't tell.
const MAX_FIRST_PUZZLES = 3;

type MarkMap = Map<string, readonly [start: number, best: number]>;

interface Player {
  readonly uid: string;
  readonly createdAt: number; // the earliest among the account and the guests merged into it
  readonly profile: PublicName | null; // null = stays out of public lists
  readonly marks: MarkMap;
  readonly played: readonly number[]; // playedAt of every started puzzle
  readonly solvedAt: ReadonlyMap<string, number>;
}

interface Points {
  readonly points: number;
  readonly solved: number;
}

/** The latest Saturday 00:00 in Tehran. */
export function weekStart(now: number): number {
  const local = now + TEHRAN_OFFSET_MS - FIRST_SATURDAY_MS;
  return now - (local % WEEK_MS);
}

const field = (value: unknown, key: string): unknown =>
  typeof value === "object" && value !== null ? (value as Record<string, unknown>)[key] : undefined;

function publicProfile(profile: unknown): Player["profile"] {
  const name = publicName(field(profile, "name"));
  const emoji = field(profile, "emoji");
  if (name === null || typeof emoji !== "string" || !PLAYER_EMOJI.has(emoji) || field(profile, "hidden") === true) return null;
  return { name, emoji };
}

// Players write their own scoreboards, so nothing in one can be taken for granted.
function startedPuzzles(board: PlayerInput["board"], now: number): { id: string; percent: number; playedAt: number; solvedAt: number }[] {
  return Object.entries(board ?? {}).flatMap(([id, entry]: [string, unknown]) => {
    const status = field(entry, "status"), percent = field(entry, "percent"), playedAt = field(entry, "playedAt"), solvedAt = field(entry, "solvedAt");
    if (status !== "progress" && status !== "done") return [];
    const partial = typeof percent === "number" && percent > 0 ? Math.min(99, Math.floor(percent)) : 0;
    return [{
      id,
      percent: status === "done" ? 100 : partial,
      playedAt: typeof playedAt === "number" ? playedAt : 0,
      solvedAt: typeof solvedAt === "number" && solvedAt <= now ? solvedAt : 0,
    }];
  });
}

function mergeMarks(all: readonly Marks[]): MarkMap {
  const merged: MarkMap = new Map();
  for (const [id, [start, best]] of all.flatMap((marks) => Object.entries(marks))) {
    const other = merged.get(id) ?? [0, 0];
    merged.set(id, [Math.max(start, other[0]), Math.max(best, other[1])]);
  }
  return merged;
}

export function buildCommunity(
  inputs: readonly PlayerInput[],
  published: ReadonlyMap<string, boolean>, // puzzle id → is special
  state: CommunityState | null, // null = first run ever
  now: number,
): {
  summary: CommunitySummary;
  state: CommunityState;
  changed: ReadonlyMap<string, Standing>;
  solvers: Readonly<Record<string, PuzzleSolvers>>; // puzzle id → who played it
} {
  const week = weekStart(now);
  // Play after the last run of the old week had no chance to count there, so it counts here.
  const countsFrom = Math.min(week, state?.ranAt ?? week);
  const guests = new Map(inputs.filter((p) => p.anonymous).map((p) => [p.uid, p]));
  const mergedGuests = new Set<string>();
  const saved: Record<string, Marks> = {};

  const everyone = inputs.map((input): Player => {
    const mergedFrom = field(input.profile, "mergedFrom");
    const merged = (Array.isArray(mergedFrom) ? mergedFrom : [])
      .flatMap((uid) => (uid === input.uid ? [] : guests.get(uid) ?? []));
    for (const guest of merged) mergedGuests.add(guest.uid);

    const earlier = [input, ...merged].map(({ uid }) => state?.players[uid]).filter((marks) => marks !== undefined);
    const marks = mergeMarks(earlier);
    if (state && state.weekStart !== week) for (const [id, [, best]] of marks) marks.set(id, [best, best]);

    const started = startedPuzzles(input.board, now).filter(({ id }) => published.has(id) || marks.has(id));
    // Old letters may reach the cloud any time: they count for all time, not for this week.
    const trusted = state !== null && (earlier.length > 0 || started.length <= MAX_FIRST_PUZZLES);
    for (const { id, percent, playedAt } of started) {
      const mark = marks.get(id);
      marks.set(id, mark ? [mark[0], Math.max(mark[1], percent)] : [trusted && playedAt >= countsFrom ? 0 : percent, percent]);
    }
    // Without a scoreboard the player is still unseen, and so first seen in a later run.
    if (input.board || earlier.length) saved[input.uid] = Object.fromEntries(marks);
    return {
      uid: input.uid,
      createdAt: Math.min(input.createdAt, ...merged.map((guest) => guest.createdAt)),
      profile: publicProfile(input.profile),
      marks,
      played: started.map(({ playedAt }) => playedAt),
      solvedAt: new Map(started.map(({ id, solvedAt }) => [id, solvedAt])),
    };
  });
  const players = everyone.filter((p) => !mergedGuests.has(p.uid));

  function score(player: Player, sinceWeekStart: boolean): Points {
    let points = 0, solved = 0;
    for (const [id, [start, best]] of player.marks) {
      if (!published.has(id)) continue;
      const from = sinceWeekStart ? start : 0;
      const finished = best === 100 && from < 100;
      if (finished) solved++;
      points += (best - from + (finished ? DONE_BONUS : 0)) * (published.get(id) ? 2 : 1);
    }
    return { points, solved };
  }

  function rank(sinceWeekStart: boolean): { rows: PublicPlayer[]; scores: Map<string, Score> } {
    const scored = players
      .map((player) => ({ player, ...score(player, sinceWeekStart) }))
      .filter(({ points }) => points > 0)
      .sort((a, b) => b.points - a.points || b.solved - a.solved || (a.player.uid < b.player.uid ? -1 : 1));
    const listed = scored.flatMap(({ player, points }) => (player.profile ? [{ uid: player.uid, ...player.profile, points }] : []));
    const scores = new Map<string, Score>(scored.map(({ player, points }) => [player.uid, { points, rank: null }]));
    listed.forEach(({ uid, points }, i) => scores.set(uid, { points, rank: i + 1 }));
    return { rows: listed.slice(0, LIST_SIZE).map(({ name, emoji, points }) => ({ name, emoji, points })), scores };
  }

  const weekly = rank(true), allTime = rank(false);

  const standings: Record<string, Standing> = {};
  const changed = new Map<string, Standing>();
  for (const { uid } of players) {
    const before = state?.standings[uid];
    const standing = { weekStart: week, week: weekly.scores.get(uid) ?? null, all: allTime.scores.get(uid) ?? null };
    if (!before && !standing.all) continue;
    standings[uid] = standing;
    if (JSON.stringify(before) !== JSON.stringify(standing)) changed.set(uid, standing);
  }

  const puzzles = [...published.keys()].map((id) => {
    const marks = players.map((player) => player.marks.get(id)).filter((mark) => mark !== undefined);
    return {
      id,
      players: marks.length,
      solved: marks.filter(([, best]) => best === 100).length,
      thisWeek: marks.filter(([start, best]) => best > start).length,
    };
  });
  const byHardest = puzzles
    .filter((p) => p.players >= MIN_HARDEST_PLAYERS && p.solved < p.players)
    .sort((a, b) => a.solved / a.players - b.solved / b.players || b.players - a.players);
  const hardest = byHardest[0];

  const solvers = Object.fromEntries(puzzles.filter((p) => p.players > 0).map(({ id, players: count, solved }) => {
    const names = players
      .flatMap(({ profile, marks, solvedAt }) => (profile && Buffer.byteLength(profile.name) <= MAX_SOLVER_NAME_BYTES && marks.get(id)?.[1] === 100 ? [{ ...profile, at: solvedAt.get(id) ?? 0 }] : []))
      .sort((a, b) => b.at - a.at)
      .slice(0, MAX_SOLVER_NAMES)
      .map(({ name, emoji }) => ({ name, emoji }));
    return [id, { players: count, solved, names }];
  }));

  const recent = now - WEEK_MS;
  const newcomers = players
    .flatMap(({ profile, createdAt, played }) =>
      profile && createdAt >= recent && played.length > 0 && played.every((at) => at >= recent) ? [{ ...profile, createdAt }] : [])
    .sort((a, b) => b.createdAt - a.createdAt)
    .slice(0, MAX_NEWCOMERS);

  return {
    summary: {
      schema: 1,
      generatedAt: now,
      weekStart: week,
      week: weekly.rows,
      all: allTime.rows,
      popular: puzzles
        .filter((p) => p.thisWeek >= MIN_POPULAR_PLAYERS)
        .sort((a, b) => b.thisWeek - a.thisWeek)
        .slice(0, MAX_POPULAR)
        .map(({ id, thisWeek }) => ({ id, players: thisWeek })),
      hardest: hardest ? { id: hardest.id, players: hardest.players, solved: hardest.solved } : null,
      newcomers: newcomers.map(({ name, emoji }) => ({ name, emoji })),
    },
    state: { schema: 1, weekStart: week, ranAt: now, players: saved, standings },
    changed,
    solvers,
  };
}
