// The app's rules for player names (app/profileNames.ts, src/text.ts), repeated because this package
// builds on its own; test/playerNameParity.test.ts fails when the two drift apart.
export const PLAYER_EMOJI: ReadonlySet<string> = new Set([
  "🍉", "🍋", "🍒", "🍓", "🍇", "🍐", "🍊", "🍍", "🍎", "🌽", "🌶\uFE0F", "🍅", "🍄", "🍩", "🍪", "🍦", "🍳", "🍯", "🌰", "🍵",
  "🐧", "🐢", "🐌", "🐙", "🐘", "🐳", "🐬", "🐿\uFE0F", "🐝", "🐞", "🐫", "🐼", "🐨", "🦁", "🐯", "🐰", "🐹", "🐥", "🐠", "🐱",
]);

const INVISIBLE =
  /[\u00AD\u034F\u115F\u1160\u17B4\u17B5\u180B-\u180E\u200B-\u200D\u2060-\u2064\u2800\u3164\uFE00-\uFE0F\uFEFF\uFFA0]/g;
const DIACRITICS_AND_TATWEEL = /[\u0640\u064B-\u065F\u0670\u06D6-\u06ED]/g;
const segmenter = new Intl.Segmenter("fa", { granularity: "grapheme" });

const countGraphemes = (text: string): number =>
  [...segmenter.segment(text.normalize("NFC").replace(DIACRITICS_AND_TATWEEL, "").normalize("NFC"))].length;

// The name as public lists may show it, or null when the app wouldn't have accepted it.
export function publicName(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const name = raw
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, " ")
    .replace(/[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (countGraphemes(name.replace(INVISIBLE, "").trim()) < 2) return null;
  if (name.length > 120 || countGraphemes(name) > 30) return null;
  if (name.includes("@") || (name.match(/[0-9۰-۹٠-٩]/g)?.length ?? 0) >= 7) return null;
  return name;
}
