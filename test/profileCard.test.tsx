// @vitest-environment jsdom

import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const authState = vi.hoisted(() => ({ user: null, syncVersion: 0, progressReady: true, syncNow: vi.fn() }));
vi.mock("../app/AuthContext", () => ({ useAuth: () => authState }));
vi.mock("../app/components/AuthButton", () => ({ AuthButton: () => null }));
vi.mock("../app/cloudCommunity", () => ({ refreshCommunity: async () => {} }));
vi.mock("../app/puzzleLibrary", () => ({ listPuzzles: () => [], usePuzzleLibrary: () => ({ puzzles: [], ready: true, sync: "ok" }) }));

import { HomePage } from "../app/pages/HomePage";
import { loadProfile, resetProfile, saveProfile } from "../app/profile";
import { saveMirror, type PuzzleStatus } from "../app/progress";

const card = () => screen.queryByRole("region", { name: "نام شما در جدول انار" });
const androidPromo = () => screen.queryByRole("heading", { name: "اپ اندروید منتشر شد" });

function seed({ status = "progress", cardSeen = false }: { status?: PuzzleStatus; cardSeen?: boolean } = {}) {
  saveMirror({
    owner: null, ownerAnonymous: false,
    entries: { p1: { status, percent: 0, v: 0, dirty: false, playedAt: 1 } },
  });
  saveProfile({
    name: "پنگوئن خوش‌تیپ ۴۱", emoji: "🐧", owner: null, hidden: false, editedAt: 0,
    dirty: false, adopting: false, cardSeen, mergedFrom: [],
  });
}

beforeEach(() => {
  localStorage.clear();
  resetProfile();
  authState.progressReady = true;
  authState.syncNow.mockReset();
});

describe("ProfileCard on the home page", () => {
  it("introduces the name to a player who has started a puzzle, in place of the Android card", () => {
    seed();
    render(<HomePage />);
    expect(card()).toHaveTextContent("پنگوئن خوش‌تیپ ۴۱");
    expect(card()).toHaveTextContent("🐧");
    expect(card()).toHaveTextContent("بعداً در فهرست بازیکنان با این نام دیده می‌شوید.");
    expect(androidPromo()).not.toBeInTheDocument();
  });

  it("stays away before the first letter", () => {
    seed({ status: "new" });
    render(<HomePage />);
    expect(card()).not.toBeInTheDocument();
    expect(androidPromo()).toBeInTheDocument();
  });

  it("stays away until the account's own name was looked up", () => {
    seed();
    authState.progressReady = false;
    render(<HomePage />);
    expect(card()).not.toBeInTheDocument();
  });

  it("stays away once answered", () => {
    seed({ cardSeen: true });
    render(<HomePage />);
    expect(card()).not.toBeInTheDocument();
  });

  it("goes for good when the name is fine", async () => {
    seed();
    render(<HomePage />);
    await userEvent.click(screen.getByRole("button", { name: "خوب است" }));
    expect(card()).not.toBeInTheDocument();
    expect(androidPromo()).toBeInTheDocument();
    expect(loadProfile()).toMatchObject({ cardSeen: true, dirty: false, name: "پنگوئن خوش‌تیپ ۴۱" });
    expect(authState.syncNow).toHaveBeenCalledOnce();
  });

  it("opens the name dialog, and doesn't come back when that is cancelled", async () => {
    seed();
    render(<HomePage />);
    await userEvent.click(screen.getByRole("button", { name: "عوضش می‌کنم" }));
    expect(card()).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "نام شما" })).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "انصراف" }));
    expect(screen.queryByRole("dialog", { name: "نام شما" })).not.toBeInTheDocument();
    expect(card()).not.toBeInTheDocument();
    expect(loadProfile()).toMatchObject({ cardSeen: true, name: "پنگوئن خوش‌تیپ ۴۱" });
  });
});
