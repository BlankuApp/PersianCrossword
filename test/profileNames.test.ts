import { describe, expect, it } from "vitest";
import { PROFILE_ADJECTIVES, PROFILE_NOUNS, randomIdentity, validateName } from "../app/profileNames";

describe("randomIdentity", () => {
  it("offers 40 nouns with distinct emoji and 40 adjectives", () => {
    expect(new Set(PROFILE_NOUNS.map((n) => n.emoji)).size).toBe(40);
    expect(new Set(PROFILE_ADJECTIVES).size).toBe(40);
  });

  it("builds noun + adjective, without a number", () => {
    expect(randomIdentity(() => 0)).toEqual({ emoji: "🍉", name: "هندوانهٔ متفکر" });
    expect(randomIdentity(() => 0.999999)).toEqual({ emoji: "🐱", name: "گربهٔ مخترع" });
  });

  it("only builds names that pass its own validation", () => {
    for (const { noun } of PROFILE_NOUNS) {
      for (const adjective of PROFILE_ADJECTIVES) {
        const name = `${noun} ${adjective}`;
        expect(validateName(name)).toEqual({ ok: true, name });
      }
    }
  });
});

describe("validateName", () => {
  it("tidies spaces and keeps half-spaces, marks and Latin", () => {
    expect(validateName("  گربهٔ   خوش‌تیپ ")).toEqual({ ok: true, name: "گربهٔ خوش‌تیپ" });
    expect(validateName("Sara 12")).toEqual({ ok: true, name: "Sara 12" });
  });

  it.each(["", "   ", "ا", "\u200c\u200c\u200c", "\u202e\u200f"])("rejects too short %j", (raw) => {
    expect(validateName(raw)).toEqual({ ok: false, error: "نام باید دست‌کم ۲ نویسه باشد." });
  });

  it.each([
    "\u200b\u200b", "\u2060\u2060", "\u061c\u061c", "\u00ad\u00ad", "\u3164\u3164", "\u2800\u2800",
    "\u180e\u180e", "\u2062\u2063", "\ufe0f\ufe0f", "\u200c\u200b\u200c\u2060",
  ])("rejects a name nobody can see %j", (raw) => {
    expect(validateName(raw).ok).toBe(false);
  });

  it("rejects more than 30 characters", () => {
    expect(validateName("ا".repeat(30)).ok).toBe(true);
    expect(validateName("ا".repeat(31))).toEqual({ ok: false, error: "نام باید حداکثر ۳۰ نویسه باشد." });
  });

  it("does not let combining marks hide an endless name", () => {
    expect(validateName(`علی${"\u064E".repeat(200)}`)).toEqual({ ok: false, error: "نام باید حداکثر ۳۰ نویسه باشد." });
  });

  it.each(["a@b.com", "0912345", "علی ۰۹۱۲ ۳۴۵ ۶۷۸۹"])("rejects contact details %s", (raw) => {
    expect(validateName(raw)).toEqual({
      ok: false,
      error: "برای حفظ حریم خصوصی، ایمیل یا شمارهٔ تلفن را به‌جای نام ننویسید.",
    });
  });
});
