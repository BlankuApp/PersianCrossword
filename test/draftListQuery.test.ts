import { describe, expect, it } from "vitest";
import type { Draft } from "../app/admin/adminApi";
import { DEFAULT_DRAFT_QUERY, draftPaper, filterAndSortDrafts, parseDraftQuery, type DraftListQuery } from "../app/admin/draftListQuery";
import { basicPuzzleV3 } from "./fixtures";

function draft(id: string, title: string, newspaper: string, difficulty: string, createdAt: number, updatedAt: number): Draft {
  return { id, json: { ...basicPuzzleV3, meta: { id, title, newspaper, difficulty } }, jsonText: "", file: "", images: {},
    createdAt, updatedAt, solutionImageUrl: undefined, sourceImageUrl: undefined };
}
const drafts = [
  draft("99", "جدول ۹۰۸۰", "ایران", "عادی", 1, 40),
  draft("100", "جدول ۹۰۸۰", "ایران", "ویژه", 2, 30),
  draft("101", "جدول ۷۲۵", "جام جم", "عادی", 3, 20),
  draft("102", "بی‌شماره", "", "ساده", 4, 10),
];
const ids = (query: Partial<DraftListQuery>) =>
  filterAndSortDrafts(drafts, (d) => d.id === "100", { ...DEFAULT_DRAFT_QUERY, ...query }).map((d) => d.id);

describe("draft list", () => {
  it.each([
    ["edited", ["99", "100", "101", "102"]],
    ["created", ["102", "101", "100", "99"]],
    ["issue-desc", ["99", "100", "101", "102"]],
    ["issue-asc", ["101", "99", "100", "102"]],
    ["id-desc", ["102", "101", "100", "99"]],
    ["id-asc", ["99", "100", "101", "102"]],
    ["paper", ["99", "100", "101", "102"]],
  ] as const)("sorts by %s", (sort, expected) => expect(ids({ sort })).toEqual(expected));

  it("filters by search, newspaper, level and readiness", () => {
    expect(ids({ q: "9080" })).toEqual(["99", "100"]);
    expect(ids({ q: "۷۲۵" })).toEqual(["101"]);
    expect(ids({ paper: "ایران", level: "special" })).toEqual(["100"]);
    expect(ids({ status: "ready" })).toEqual(["100"]);
    expect(ids({ status: "todo" })).toEqual(["99", "101", "102"]);
  });

  it.each(["paper", "issue-asc"] as const)("survives imported metadata that isn't text when sorting by %s", (sort) => {
    const odd = draft("103", 5 as unknown as string, 123 as unknown as string, "عادی", 5, 5);
    const sorted = filterAndSortDrafts([...drafts, odd], () => true, { ...DEFAULT_DRAFT_QUERY, sort });
    expect(sorted[0]?.id).toBe("103");
    expect(draftPaper(odd)).toBe("123");
  });

  it("ignores broken saved choices", () => {
    expect(parseDraftQuery(null)).toEqual(DEFAULT_DRAFT_QUERY);
    expect(parseDraftQuery({ q: 5, paper: "ایران", level: "x", status: "ready", sort: "nope" }))
      .toEqual({ ...DEFAULT_DRAFT_QUERY, paper: "ایران", status: "ready" });
  });
});
