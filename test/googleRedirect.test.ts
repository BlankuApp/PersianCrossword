// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const signInWithCredential = vi.hoisted(() => vi.fn());
const releaseGuest = vi.hoisted(() => vi.fn());
const holdGuest = vi.hoisted(() => vi.fn(() => releaseGuest));
const fakeAuth = vi.hoisted(() => ({ name: "test-auth" }));
vi.mock("../app/firebase", () => ({ auth: fakeAuth }));
vi.mock("../app/guestSession", () => ({ holdGuest }));
vi.mock("firebase/auth", () => ({
  GoogleAuthProvider: { credential: (idToken: string) => ({ idToken }) },
  signInWithCredential,
}));

import { finishGoogleRedirect, startGoogleRedirect } from "../app/googleRedirect";

function idToken(nonce: string): string {
  const payload = btoa(JSON.stringify({ nonce })).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  return `header.${payload}.signature`;
}

// Leaves for Google from a puzzle and returns what was asked for.
function leave(): URLSearchParams {
  window.location.hash = "#/puzzle/p1?slot=R1-1";
  const go = vi.fn();
  startGoogleRedirect(go);
  return new URL(go.mock.calls[0]![0] as string).searchParams;
}

describe("Google sign-in by redirect", () => {
  beforeEach(() => {
    window.localStorage.clear();
    window.location.hash = "";
    vi.clearAllMocks();
    signInWithCredential.mockResolvedValue({});
  });

  it("signs in on return, restores the page and removes the token from the address", async () => {
    const asked = leave();
    expect(asked.get("redirect_uri")).toBe(new URL("./", window.location.href).href);
    expect(asked.get("response_type")).toBe("id_token");

    const token = idToken(asked.get("nonce")!);
    window.location.hash = `#state=${asked.get("state")}&id_token=${token}`;
    const done = finishGoogleRedirect();
    // Before anything async: the app renders right after this call.
    expect(window.location.hash).toBe("#/puzzle/p1?slot=R1-1");
    expect(holdGuest).toHaveBeenCalledOnce();
    await done;

    expect(signInWithCredential).toHaveBeenCalledWith(fakeAuth, { idToken: token });
    expect(releaseGuest).toHaveBeenCalledOnce();
  });

  it.each([
    ["another state", (asked: URLSearchParams) => `#state=other&id_token=${idToken(asked.get("nonce")!)}`],
    ["another nonce", (asked: URLSearchParams) => `#state=${asked.get("state")}&id_token=${idToken("other")}`],
    ["a broken token", (asked: URLSearchParams) => `#state=${asked.get("state")}&id_token=broken`],
  ])("refuses a reply with %s", async (_name, hash) => {
    window.location.hash = hash(leave());
    await expect(finishGoogleRedirect()).rejects.toThrow("کامل نشد");
    expect(signInWithCredential).not.toHaveBeenCalled();
  });

  it("accepts a reply only once", async () => {
    const asked = leave();
    const reply = `#state=${asked.get("state")}&id_token=${idToken(asked.get("nonce")!)}`;
    window.location.hash = reply;
    await finishGoogleRedirect();
    window.location.hash = reply;
    await expect(finishGoogleRedirect()).rejects.toThrow("کامل نشد");
  });

  it("returns quietly when the player cancels at Google", async () => {
    window.location.hash = `#error=access_denied&state=${leave().get("state")}`;
    await finishGoogleRedirect();
    expect(window.location.hash).toBe("#/puzzle/p1?slot=R1-1");
    expect(signInWithCredential).not.toHaveBeenCalled();
  });

  it("frees the guest hold and passes the error on when Firebase refuses", async () => {
    const asked = leave();
    signInWithCredential.mockRejectedValue({ code: "auth/network-request-failed" });
    window.location.hash = `#state=${asked.get("state")}&id_token=${idToken(asked.get("nonce")!)}`;
    await expect(finishGoogleRedirect()).rejects.toEqual({ code: "auth/network-request-failed" });
    expect(releaseGuest).toHaveBeenCalledOnce();
  });

  it("leaves ordinary pages alone", async () => {
    window.location.hash = "#/?page=2";
    await finishGoogleRedirect();
    expect(window.location.hash).toBe("#/?page=2");
  });
});
