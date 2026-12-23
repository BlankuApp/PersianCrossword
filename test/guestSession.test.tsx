// @vitest-environment jsdom

import { act, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const fakeAuth = vi.hoisted(() => ({
  currentUser: null as null | { uid: string },
  authStateReady: async () => {},
}));
const signInAnonymously = vi.hoisted(() => vi.fn());
vi.mock("../app/firebase", () => ({ auth: fakeAuth }));
vi.mock("firebase/auth", () => ({ signInAnonymously }));

import { ensureGuest, holdGuest, useGuestPending } from "../app/guestSession";
import { clearLocalProgress, saveMirror } from "../app/progress";

beforeEach(() => {
  window.localStorage.clear();
  fakeAuth.currentUser = null;
  fakeAuth.authStateReady = async () => {};
  signInAnonymously.mockReset().mockImplementation(async () => {
    fakeAuth.currentUser = { uid: "g1" };
  });
});

describe("ensureGuest", () => {
  it("signs a new player in once", async () => {
    expect(await Promise.all([ensureGuest(), ensureGuest()])).toEqual([true, true]);
    expect(signInAnonymously).toHaveBeenCalledOnce();
  });

  it("replaces a guest account that is gone", async () => {
    saveMirror({ owner: "g0", ownerAnonymous: true, entries: {} });
    expect(await ensureGuest()).toBe(true);
    expect(signInAnonymously).toHaveBeenCalledOnce();
  });

  it("keeps an existing session, also one that is still loading", async () => {
    saveMirror({ owner: "u1", ownerAnonymous: false, entries: {} });
    fakeAuth.authStateReady = async () => {
      fakeAuth.currentUser = { uid: "u1" };
    };
    expect(await ensureGuest()).toBe(true);
    expect(signInAnonymously).not.toHaveBeenCalled();
  });

  it("never replaces a real session that ended by itself", async () => {
    saveMirror({ owner: "u1", ownerAnonymous: false, entries: {} });
    expect(await ensureGuest()).toBe(false);
    expect(signInAnonymously).not.toHaveBeenCalled();
  });

  it("doesn't make a guest out of someone signing out", async () => {
    saveMirror({ owner: "u1", ownerAnonymous: false, entries: {} });
    const attempt = ensureGuest(); // asked while the account's letters are still here…
    clearLocalProgress(); // …which signing out then removes
    expect(await attempt).toBe(false);
    expect(signInAnonymously).not.toHaveBeenCalled();
  });

  it("waits while a sign-in dialog holds it", async () => {
    const release = holdGuest();
    const releaseSecond = holdGuest();
    release();
    release(); // releasing twice must not free the other hold
    expect(await ensureGuest()).toBe(false);
    releaseSecond();
    expect(await ensureGuest()).toBe(true);
  });

  it("checks the hold again after the saved session loads", async () => {
    let ready = () => {};
    fakeAuth.authStateReady = () => new Promise<void>((resolve) => (ready = resolve));
    const attempt = ensureGuest();
    const release = holdGuest();
    ready();
    expect(await attempt).toBe(false);
    expect(signInAnonymously).not.toHaveBeenCalled();
    release();
  });

  it("retries after a failure", async () => {
    signInAnonymously.mockRejectedValueOnce(new Error("offline"));
    expect(await ensureGuest()).toBe(false);
    expect(await ensureGuest()).toBe(true);
  });

  it("reports a pending attempt", async () => {
    function Pending() {
      return <p>{useGuestPending() ? "pending" : "idle"}</p>;
    }
    let finish = () => {};
    signInAnonymously.mockImplementation(() => new Promise<void>((resolve) => (finish = resolve)));
    render(<Pending />);
    expect(screen.getByText("idle")).toBeInTheDocument();
    let attempt: Promise<boolean>;
    await act(async () => {
      attempt = ensureGuest();
    });
    expect(screen.getByText("pending")).toBeInTheDocument();
    await act(async () => {
      finish();
      await attempt;
    });
    expect(screen.getByText("idle")).toBeInTheDocument();
  });
});
