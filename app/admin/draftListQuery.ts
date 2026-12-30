import { toAsciiDigits } from "../persianNumbers";
import { compareIds, difficultyLevel, searchKey, type LevelFilter } from "../puzzleListQuery";
import type { Draft } from "./adminApi";

export const DRAFT_SORTS = [
  ["edited", "آخرین ویرایش"],
  ["created", "تازه‌ترین ساخت"],
  ["issue-desc", "شماره: زیاد به کم"],
  ["issue-asc", "شماره: کم به زیاد"],
  ["id-desc", "شناسه: زیاد به کم"],
  ["id-asc", "شناسه: کم به زیاد"],
  ["paper", "روزنامه"],
] as const;
export const DRAFT_LEVELS = [["", "همهٔ سطح‌ها"], ["easy", "ساده"], ["normal", "عادی"], ["special", "ویژه"]] as const satisfies readonly (readonly [LevelFilter, string])[];
export const DRAFT_STATUSES = [["", "همهٔ وضعیت‌ها"], ["ready", "آمادهٔ انتشار"], ["todo", "ناقص"]] as const;

export interface DraftListQuery {
  readonly q: string;
  readonly paper: string;
  readonly level: LevelFilter;
  readonly status: (typeof DRAFT_STATUSES)[number][0];
  readonly sort: (typeof DRAFT_SORTS)[number][0];
}

export const DEFAULT_DRAFT_QUERY: DraftListQuery = { q: "", paper: "", level: "", status: "", sort: "edited" };

// Reads the choices saved in this browser; anything unknown falls back to the default.
export function parseDraftQuery(saved: unknown): DraftListQuery {
  const value = (saved && typeof saved === "object" ? saved : {}) as Record<string, unknown>;
  const text = (v: unknown) => (typeof v === "string" ? v : "");
  const pick = <T extends string>(options: readonly (readonly [T, string])[], v: unknown, fallback: T): T =>
    options.find(([option]) => option === v)?.[0] ?? fallback;
  return {
    q: text(value.q),
    paper: text(value.paper),
    level: pick(DRAFT_LEVELS, value.level, ""),
    status: pick(DRAFT_STATUSES, value.status, ""),
    sort: pick(DRAFT_SORTS, value.sort, "edited"),
  };
}

// String(): imported metadata isn't type-checked, so a number can turn up here.
export const draftPaper = (draft: Draft): string => String(draft.json.meta?.newspaper ?? "").trim();

// The newspaper's own puzzle number exists only inside the title ("جدول ۹۰۸۰").
function issueNumber(draft: Draft): number | undefined {
  const digits = /\d+/.exec(toAsciiDigits(String(draft.json.meta?.title ?? "")))?.[0];
  return digits === undefined ? undefined : Number(digits);
}

// Drafts without a number go last in both directions.
function compareIssues(a: Draft, b: Draft, direction: 1 | -1): number {
  const x = issueNumber(a), y = issueNumber(b);
  if (x === undefined || y === undefined) return Number(x === undefined) - Number(y === undefined);
  return (x - y) * direction;
}

export function filterAndSortDrafts(drafts: readonly Draft[], isReady: (draft: Draft) => boolean, query: DraftListQuery): Draft[] {
  const needle = searchKey(query.q);
  const result = drafts.filter((d) => {
    if (needle && !searchKey(`${d.id} ${d.json.meta?.title ?? ""} ${draftPaper(d)}`).includes(needle)) return false;
    if (query.paper && draftPaper(d) !== query.paper) return false;
    if (query.level && difficultyLevel(d.json.meta?.difficulty) !== query.level) return false;
    return !query.status || isReady(d) === (query.status === "ready");
  });
  const compare = (a: Draft, b: Draft): number => {
    switch (query.sort) {
      case "edited": return b.updatedAt - a.updatedAt;
      case "created": return b.createdAt - a.createdAt;
      case "issue-desc": return compareIssues(a, b, -1);
      case "issue-asc": return compareIssues(a, b, 1);
      case "id-desc": return compareIds(b, a);
      case "id-asc": return compareIds(a, b);
      case "paper": {
        const x = draftPaper(a), y = draftPaper(b);
        return Number(!x) - Number(!y) || x.localeCompare(y, "fa") || compareIssues(a, b, 1);
      }
    }
  };
  return result.sort((a, b) => compare(a, b) || compareIds(a, b));
}
