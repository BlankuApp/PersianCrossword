import { normalizePersianText } from "../src/index";
import { toAsciiDigits } from "./persianNumbers";
import type { ProgressInfo } from "./progress";
import type { PuzzleSummary } from "./puzzleLibrary";

export type SortKey = "suggested" | "new" | "old" | "progress";
export type StatusFilter = "" | "new" | "progress" | "done";
export type LevelFilter = "" | DifficultyLevel;

// Home list view state; lives in the URL hash (#/?page=2&status=done) so Back, refresh
// and shared links keep it.
export interface ListQuery {
  readonly page: number;
  readonly sort: SortKey;
  readonly q: string;
  readonly status: StatusFilter;
  readonly level: LevelFilter;
  readonly paper: string;
}

export const DEFAULT_LIST_QUERY: ListQuery = { page: 1, sort: "suggested", q: "", status: "", level: "", paper: "" };

function pick<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
  return allowed.includes(value as T) ? (value as T) : fallback;
}

export function parseListQuery(hash: string): ListQuery {
  const params = new URLSearchParams(hash.split("?")[1] ?? "");
  const page = Number.parseInt(params.get("page") ?? "", 10);
  return {
    page: page > 0 ? page : 1,
    sort: pick<SortKey>(params.get("sort"), ["suggested", "new", "old", "progress"], "suggested"),
    q: params.get("q") ?? "",
    status: pick<StatusFilter>(params.get("status"), ["new", "progress", "done"], ""),
    level: pick<LevelFilter>(params.get("level"), LEVELS, ""),
    paper: params.get("paper") ?? "",
  };
}

// Only non-default values go in the URL, so the unfiltered first page stays plain "#/".
export function listQueryToParams(query: ListQuery): URLSearchParams {
  const params = new URLSearchParams();
  for (const key of Object.keys(DEFAULT_LIST_QUERY) as (keyof ListQuery)[]) {
    if (query[key] !== DEFAULT_LIST_QUERY[key]) params.set(key, String(query[key]));
  }
  return params;
}

// Easiest first. Any label other than the easy and special ones looks like a normal puzzle.
const LEVELS = ["easy", "normal", "special"] as const;
export type DifficultyLevel = (typeof LEVELS)[number];

export function difficultyLevel(difficulty: string | undefined): DifficultyLevel {
  const label = difficulty?.trim().toLowerCase();
  if (label === "ساده" || label === "easy") return "easy";
  return label === "ویژه" || label === "special" ? "special" : "normal";
}

export const levelRank = (difficulty: string | undefined): number => LEVELS.indexOf(difficultyLevel(difficulty));

export function puzzleStatus(progress: ProgressInfo | undefined): Exclude<StatusFilter, ""> {
  return progress?.status ?? "new";
}

// Fold Persian/Arabic-Indic digits to ASCII so typing "8036" or "۸۰۳۶" both find "جدول ۸۰۳۶".
function searchKey(value: string): string {
  return toAsciiDigits(normalizePersianText(value))
    .toLowerCase()
    .trim();
}

export function compareIds(a: PuzzleSummary, b: PuzzleSummary): number {
  return a.id.localeCompare(b.id, "fa", { numeric: true });
}

type ProgressMap = Readonly<Record<string, ProgressInfo & { readonly playedAt?: number }>>;

// The first of each group, then the second of each, and so on.
function takeTurns(groups: readonly (readonly PuzzleSummary[])[]): PuzzleSummary[] {
  const mixed: PuzzleSummary[] = [];
  for (let i = 0; groups.some((group) => i < group.length); i++) {
    for (const group of groups) mixed.push(...group.slice(i, i + 1));
  }
  return mixed;
}

// Takes turns between the puzzles being solved (last played first) and each level's newest ones, so a
// batch of one level can't fill the first pages. Solved puzzles go last, their levels in turn too.
function mixLevels(newestFirst: readonly PuzzleSummary[], progressMap: ProgressMap): PuzzleSummary[] {
  const withStatus = (status: StatusFilter) => newestFirst.filter((p) => puzzleStatus(progressMap[p.id]) === status);
  const byLevel = (list: readonly PuzzleSummary[]) =>
    LEVELS.map((level) => list.filter((p) => difficultyLevel(p.difficulty) === level));
  const playedAt = (p: PuzzleSummary) => progressMap[p.id]?.playedAt ?? 0;
  const started = withStatus("progress").sort((a, b) => playedAt(b) - playedAt(a));
  return [...takeTurns([started, ...byLevel(withStatus("new"))]), ...takeTurns(byLevel(withStatus("done")))];
}

export function filterAndSortPuzzles(
  puzzles: readonly PuzzleSummary[],
  progressMap: ProgressMap,
  query: ListQuery,
): PuzzleSummary[] {
  const needle = searchKey(query.q);
  const result = puzzles.filter((p) => {
    if (needle && !searchKey(`${p.id} ${p.title} ${p.newspaper}`).includes(needle)) return false;
    if (query.status && puzzleStatus(progressMap[p.id]) !== query.status) return false;
    if (query.level && difficultyLevel(p.difficulty) !== query.level) return false;
    if (query.paper && p.newspaper !== query.paper) return false;
    return true;
  });
  const percent = (p: PuzzleSummary) => progressMap[p.id]?.percent ?? 0;
  // By publish day, not id alone: a draft can wait while puzzles with higher ids go out.
  const byAge = (a: PuzzleSummary, b: PuzzleSummary) => a.publishedAt.localeCompare(b.publishedAt) || compareIds(a, b);
  result.sort((a, b) => {
    if (query.sort === "old") return byAge(a, b);
    if (query.sort === "progress") return percent(b) - percent(a) || byAge(b, a);
    return byAge(b, a);
  });
  return query.sort === "suggested" ? mixLevels(result, progressMap) : result;
}

// One home-list row per newspaper issue: puzzles sharing a title and newspaper (normally a
// normal + special pair), easiest first. Issues keep the order their first puzzle has in `sorted`.
export function groupByIssue(sorted: readonly PuzzleSummary[]): PuzzleSummary[][] {
  const issues = new Map<string, PuzzleSummary[]>();
  for (const p of sorted) {
    const key = `${p.newspaper}\n${searchKey(p.title)}`;
    const issue = issues.get(key);
    if (issue) issue.push(p);
    else issues.set(key, [p]);
  }
  return [...issues.values()].map((issue) => issue.sort((a, b) => levelRank(a.difficulty) - levelRank(b.difficulty) || compareIds(a, b)));
}

// Page buttons to show: first, last and the current page's neighbours; null marks a "…" gap.
export function pageItems(current: number, count: number): (number | null)[] {
  const items: (number | null)[] = [];
  let prev = 0;
  for (let page = 1; page <= count; page++) {
    if (page !== 1 && page !== count && Math.abs(page - current) > 1) continue;
    if (page - prev === 2) items.push(page - 1); // a lone hidden page is shorter than "…"
    else if (page - prev > 2) items.push(null);
    items.push(page);
    prev = page;
  }
  return items;
}
