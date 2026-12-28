import { describe, expect, it } from "vitest";
import { PROFILE_NOUNS, validateName } from "../app/profileNames";
import { PLAYER_EMOJI, publicName } from "../functions/src/playerName";

// The functions package can't import app code, so it repeats these rules.
describe("the server's copy of the player name rules", () => {
  it("accepts the same emoji as the app", () => {
    expect([...PLAYER_EMOJI].sort()).toEqual(PROFILE_NOUNS.map((n) => n.emoji).sort());
  });

  it.each([
    "  پنگوئن   خوش‌تیپ ", "Sara", "ا", "\u200c\u200c", "a@b", "۰۹۱۲۳۴۵۶۷", "٠٩١٢٣٤٥", "م".repeat(31), "م".repeat(30),
    "م\u064B".repeat(30), "م" + "\u064B".repeat(130), "\u202Eعلی", "a\nb", "",
  ])("judges %j like validateName", (raw) => {
    const app = validateName(raw);
    expect(publicName(raw)).toBe(app.ok ? app.name : null);
  });

  it("rejects anything but text", () => {
    expect([publicName(undefined), publicName(5), publicName({})]).toEqual([null, null, null]);
  });
});
