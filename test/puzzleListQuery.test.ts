import { describe, expect, it } from "vitest";
import {
  DEFAULT_LIST_QUERY,
  difficultyLevel,
  filterAndSortPuzzles,
  groupByIssue,
  listQueryToParams,
  pageItems,
  parseListQuery,
} from "../app/puzzleListQuery";
import type { PuzzleSummary } from "../app/puzzleLibrary";
import type { ProgressInfo } from "../app/progress";

function puzzle(id: string, title: string, difficulty: string, newspaper = "ایران", publishedAt = ""): PuzzleSummary {
  return { id, title, difficulty, newspaper, publishedAt } as PuzzleSummary;
}

const puzzles = [
  puzzle("9", "جدول ۸۰۳۵", "عادی"),
  puzzle("10", "جدول ۸۰۳۶", "ویژه"),
  puzzle("11", "جدول ۸۰۳۶", "عادی", "جام جم"),
];
const progress: Record<string, ProgressInfo> = {
  "9": { status: "progress", percent: 10 },
  "11": { status: "done", percent: 100 },
};
const ids = (query: Partial<typeof DEFAULT_LIST_QUERY>) =>
  filterAndSortPuzzles(puzzles, progress, { ...DEFAULT_LIST_QUERY, sort: "new", ...query }).map((p) => p.id);

describe("puzzle list query", () => {
  it("round-trips through the URL and keeps defaults out of it", () => {
    expect(listQueryToParams(DEFAULT_LIST_QUERY).toString()).toBe("");
    const query = { ...DEFAULT_LIST_QUERY, page: 3, status: "done", level: "easy", paper: "جام جم", q: "۸۰" } as const;
    expect(parseListQuery(`#/?${listQueryToParams(query)}`)).toEqual(query);
    expect(parseListQuery("#/?page=abc&sort=bogus&status=x&level=x")).toEqual(DEFAULT_LIST_QUERY);
  });

  it("filters and sorts", () => {
    expect(ids({})).toEqual(["11", "10", "9"]); // numeric id, newest first
    expect(ids({ sort: "old" })).toEqual(["9", "10", "11"]);
    expect(ids({ sort: "progress" })).toEqual(["11", "9", "10"]);
    expect(ids({ q: "8036" })).toEqual(["11", "10"]); // ASCII digits match Persian titles
    expect(ids({ q: "۸۰۳۵" })).toEqual(["9"]);
    expect(ids({ status: "new" })).toEqual(["10"]);
    expect(ids({ status: "progress" })).toEqual(["9"]);
    expect(ids({ status: "done" })).toEqual(["11"]);
    expect(ids({ paper: "جام جم" })).toEqual(["11"]);
    expect(ids({ q: "جام جم" })).toEqual(["11"]);
    expect(ids({ level: "normal" })).toEqual(["11", "9"]);
    expect(ids({ level: "easy" })).toEqual([]);
  });

  it("orders by publish day before id", () => {
    const dated = [
      puzzle("20", "الف", "ساده", "قدس", "2026-12-28"), // an old draft, published last
      puzzle("21", "ب", "ویژه", "ایران", "2026-12-01"),
      puzzle("22", "پ", "ویژه", "ایران", "2026-12-01"),
    ];
    const order = (sort: "new" | "old") =>
      filterAndSortPuzzles(dated, {}, { ...DEFAULT_LIST_QUERY, sort }).map((p) => p.id);
    expect(order("new")).toEqual(["20", "22", "21"]);
    expect(order("old")).toEqual(["21", "22", "20"]);
  });

  it("suggests a mix: started puzzles and each level in turn, solved ones last", () => {
    const many = [
      puzzle("1", "۱", "ویژه"), puzzle("2", "۲", "ویژه"), puzzle("3", "۳", "عادی"),
      puzzle("4", "۴", "ساده"), puzzle("5", "۵", "ساده"), puzzle("6", "۶", "ساده"),
      puzzle("7", "۷", "ساده"), puzzle("8", "۸", "عادی"), puzzle("9", "۹", "ساده"),
    ];
    const played = {
      "7": { status: "progress", percent: 80, playedAt: 100 },
      "8": { status: "progress", percent: 5, playedAt: 200 },
      "9": { status: "done", percent: 100, playedAt: 300 },
    } as const;
    expect(filterAndSortPuzzles(many, played, DEFAULT_LIST_QUERY).map((p) => p.id)).toEqual(
      ["8", "6", "3", "2", "7", "5", "1", "4", "9"]);

    // A player who solved everything still gets the levels in turn, not one level's latest batch.
    const allDone = Object.fromEntries(many.map((p) => [p.id, { status: "done", percent: 100 }] as const));
    expect(filterAndSortPuzzles(many, allDone, DEFAULT_LIST_QUERY).map((p) => p.id)).toEqual(
      ["9", "8", "2", "7", "3", "1", "6", "5", "4"]);
  });

  it("reads the level from the label, treating unknown labels as normal", () => {
    expect(["ساده", " Easy ", "عادی", "سخت", undefined, "ویژه", "special"].map(difficultyLevel)).toEqual(
      ["easy", "easy", "normal", "normal", "normal", "special", "special"]);
  });

  it("groups an issue's levels into one row, easiest first", () => {
    const sorted = filterAndSortPuzzles(
      [...puzzles, puzzle("13", "جدول ۸۰۳۶", "ساده"), puzzle("12", "جدول 8036", "عادی")], // ASCII digits: still the same issue as "10"
      progress,
      { ...DEFAULT_LIST_QUERY, sort: "new" },
    );
    expect(groupByIssue(sorted).map((issue) => issue.map((p) => p.id))).toEqual([["13", "12", "10"], ["11"], ["9"]]);
  });

  it("collapses page buttons around the current page", () => {
    expect(pageItems(1, 1)).toEqual([1]);
    expect(pageItems(1, 11)).toEqual([1, 2, null, 11]);
    expect(pageItems(4, 11)).toEqual([1, 2, 3, 4, 5, null, 11]);
    expect(pageItems(6, 11)).toEqual([1, null, 5, 6, 7, null, 11]);
    expect(pageItems(11, 11)).toEqual([1, null, 10, 11]);
  });
});
