// @vitest-environment jsdom

import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, expect, it, vi } from "vitest";
import { SolverPage } from "../app/pages/SolverPage";
import { loadProgress, normalizeGridDirection, saveProgress, saveSeenTutorial } from "../app/progress";
import { basicPuzzleV3 } from "./fixtures";

vi.mock("../app/AuthContext", () => {
  const auth = { user: null, syncVersion: 0, pushChanges: () => {} };
  return { useAuth: () => auth };
});

// The fixture's grid is in board direction; puzzle files are stored the other way round.
const json = normalizeGridDirection(basicPuzzleV3);
const saved = { "0,3": "س", "1,2": "ا", "9,9": "ب" }; // (1,2) is black, (9,9) is outside the grid

beforeEach(() => {
  localStorage.clear();
  saveSeenTutorial();
  saveProgress("stale", { cells: saved });
});

it("opens a puzzle whose saved letters no longer all fit, and typing keeps every letter", () => {
  render(<SolverPage id="stale" json={json} />);
  const board = screen.getByRole("grid");
  expect(board).toHaveTextContent("س");

  fireEvent.keyDown(board, { key: "م" });
  expect(loadProgress("stale").cells).toEqual({ ...saved, "0,3": "م" });
});

it("clears the leftover letters too when the player resets the puzzle", async () => {
  const user = userEvent.setup();
  render(<SolverPage id="stale" json={json} />);
  await user.click(screen.getByRole("button", { name: "گزینه‌های بیشتر" }));
  await user.click(screen.getByRole("button", { name: "پاک کردن پاسخ‌ها" }));
  await user.click(screen.getByRole("button", { name: "تایید" }));
  expect(loadProgress("stale").cells).toEqual({});
});

it("shows the puzzle's score to an admin too, on a published puzzle and on a draft", () => {
  const save = async () => {};
  const published = render(<SolverPage id="stale" json={json} editor={{ kind: "published", save }} />);
  expect(screen.getByTitle("امتیاز این جدول")).toBeInTheDocument();
  published.unmount();

  render(<SolverPage id="stale" json={json} editor={{ kind: "draft", save }} />);
  expect(screen.getByTitle("امتیاز این جدول")).toBeInTheDocument();
});
