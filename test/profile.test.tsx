// @vitest-environment jsdom

import { act, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  claimProfile,
  editProfile,
  loadProfile,
  markCardSeen,
  PROFILE_KEY,
  resetProfile,
  saveProfile,
  useProfile,
  type LocalProfile,
} from "../app/profile";
import { PROFILE_NOUNS } from "../app/profileNames";

function profile(patch: Partial<LocalProfile> = {}): LocalProfile {
  return {
    name: "پنگوئن خوش‌تیپ ۴۱", emoji: "🐧", owner: null, hidden: false, editedAt: 0,
    dirty: false, adopting: false, cardSeen: false, mergedFrom: [], ...patch,
  };
}

const signedOut = { owner: null, ownerAnonymous: false };

beforeEach(() => {
  window.localStorage.clear();
  resetProfile();
});
afterEach(() => vi.restoreAllMocks());

describe("device profile", () => {
  it("keeps the first generated name", () => {
    const first = loadProfile();
    expect(loadProfile()).toBe(first);
    expect(first).toMatchObject({
      owner: null, editedAt: 0, dirty: false, adopting: false, cardSeen: false, hidden: false, mergedFrom: [],
    });
    expect(JSON.parse(window.localStorage.getItem(PROFILE_KEY)!)).toMatchObject({ name: first.name, emoji: first.emoji });
  });

  it.each(["{", "{}", '{"name":5}', "null"])("replaces the corrupt record %s", (raw) => {
    window.localStorage.setItem(PROFILE_KEY, raw);
    expect(PROFILE_NOUNS.map((n) => n.emoji)).toContain(loadProfile().emoji);
  });

  it("still has a stable name when storage is blocked", () => {
    const blocked = () => {
      throw new DOMException("blocked", "SecurityError");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
    expect(loadProfile()).toBe(loadProfile());
  });

  it("still has a stable name when storage is full", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("full", "QuotaExceededError");
    });
    expect(loadProfile()).toBe(loadProfile());
    editProfile({ name: "سارا", emoji: "🐢", hidden: false });
    expect(loadProfile().name).toBe("سارا");
  });

  it("editing marks the profile dirty and answers the card", () => {
    saveProfile(profile({ owner: "u1", adopting: true }));
    editProfile({ name: "سارا", emoji: "🐢", hidden: true });
    expect(loadProfile()).toMatchObject({
      name: "سارا", emoji: "🐢", hidden: true, owner: "u1", dirty: true, cardSeen: true, adopting: false,
    });
    expect(loadProfile().editedAt).toBeGreaterThan(0);
  });

  it("dates an edit after the one it replaces, even when this device's clock is behind", () => {
    const later = Date.now() + 86_400_000;
    saveProfile(profile({ editedAt: later }));
    editProfile({ name: "سارا", emoji: "🐢", hidden: true });
    expect(loadProfile().editedAt).toBeGreaterThan(later);
  });

  it("does not count answering the card as an edit", () => {
    saveProfile(profile());
    markCardSeen();
    expect(loadProfile()).toEqual(profile({ cardSeen: true }));
  });

  it("re-renders on every change", () => {
    function Name() {
      return <p>{useProfile().name}</p>;
    }
    saveProfile(profile());
    render(<Name />);
    expect(screen.getByText("پنگوئن خوش‌تیپ ۴۱")).toBeInTheDocument();
    act(() => editProfile({ name: "سارا", emoji: "🐢", hidden: false }));
    expect(screen.getByText("سارا")).toBeInTheDocument();
  });

  it("follows a change made in another tab", () => {
    function Name() {
      return <p>{useProfile().name}</p>;
    }
    saveProfile(profile());
    render(<Name />);
    act(() => {
      window.localStorage.setItem(PROFILE_KEY, JSON.stringify(profile({ name: "سارا" })));
      window.dispatchEvent(new StorageEvent("storage", { key: PROFILE_KEY }));
    });
    expect(screen.getByText("سارا")).toBeInTheDocument();
  });
});

describe("claimProfile", () => {
  it("claims an unowned profile", () => {
    saveProfile(profile());
    claimProfile("u1", signedOut);
    expect(loadProfile()).toEqual(profile({ owner: "u1", adopting: true }));
  });

  it("carries a guest into an account", () => {
    saveProfile(profile({ owner: "g1", hidden: true, mergedFrom: ["g0"] }));
    claimProfile("u1", { owner: "g1", ownerAnonymous: true });
    expect(loadProfile()).toEqual(profile({ owner: "u1", hidden: true, adopting: true, mergedFrom: ["g0", "g1"] }));
  });

  it("records the guest even if the profile was unowned", () => {
    saveProfile(profile());
    claimProfile("u1", { owner: "g1", ownerAnonymous: true });
    expect(loadProfile().mergedFrom).toEqual(["g1"]);
  });

  it("never lists an account as merged into itself", () => {
    saveProfile(profile({ owner: "g1", mergedFrom: ["u1", "g1"] }));
    claimProfile("u1", { owner: "g1", ownerAnonymous: true });
    expect(loadProfile().mergedFrom).toEqual(["g1"]);
  });

  it("never carries another real account's profile", () => {
    saveProfile(profile({ owner: "u0", hidden: true, cardSeen: true, mergedFrom: ["g0"], dirty: true, editedAt: 5 }));
    vi.spyOn(Math, "random").mockReturnValue(0);
    claimProfile("u1", { owner: "u0", ownerAnonymous: false });
    expect(loadProfile()).toEqual(profile({ name: "هندوانهٔ متفکر", emoji: "🍉", owner: "u1", adopting: true }));
  });

  it("changes nothing when claimed again", () => {
    saveProfile(profile({ owner: "u1", dirty: true }));
    const before = loadProfile();
    claimProfile("u1", { owner: "u1", ownerAnonymous: false });
    expect(loadProfile()).toBe(before);
  });
});
