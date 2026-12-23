import { countPersianGraphemes } from "../src/index";
import { toAsciiDigits, toPersianDigits } from "./persianNumbers";

export interface ProfileIdentity {
  readonly name: string;
  readonly emoji: string;
}

// Nouns are written in the form that joins to an adjective (هندوانهٔ، لیموی).
export const PROFILE_NOUNS: readonly { readonly emoji: string; readonly noun: string }[] = [
  { emoji: "🍉", noun: "هندوانهٔ" },
  { emoji: "🍋", noun: "لیموی" },
  { emoji: "🍒", noun: "گیلاس" },
  { emoji: "🍓", noun: "توت‌فرنگی" },
  { emoji: "🍇", noun: "انگور" },
  { emoji: "🍐", noun: "گلابی" },
  { emoji: "🍊", noun: "نارنگی" },
  { emoji: "🍍", noun: "آناناس" },
  { emoji: "🍎", noun: "سیب" },
  { emoji: "🌽", noun: "بلال" },
  // \uFE0F asks for the colour picture; without it some systems draw a plain outline.
  { emoji: "🌶\uFE0F", noun: "فلفل" },
  { emoji: "🍅", noun: "گوجهٔ" },
  { emoji: "🍄", noun: "قارچ" },
  { emoji: "🍩", noun: "دونات" },
  { emoji: "🍪", noun: "کلوچهٔ" },
  { emoji: "🍦", noun: "بستنی" },
  { emoji: "🍳", noun: "نیمروی" },
  { emoji: "🍯", noun: "عسل" },
  { emoji: "🌰", noun: "شاه‌بلوط" },
  { emoji: "🍵", noun: "چای" },
  { emoji: "🐧", noun: "پنگوئن" },
  { emoji: "🐢", noun: "لاک‌پشت" },
  { emoji: "🐌", noun: "حلزون" },
  { emoji: "🐙", noun: "هشت‌پای" },
  { emoji: "🐘", noun: "فیل" },
  { emoji: "🐳", noun: "نهنگ" },
  { emoji: "🐬", noun: "دلفین" },
  { emoji: "🐿\uFE0F", noun: "سنجاب" },
  { emoji: "🐝", noun: "زنبور" },
  { emoji: "🐞", noun: "کفشدوزک" },
  { emoji: "🐫", noun: "شتر" },
  { emoji: "🐼", noun: "پاندای" },
  { emoji: "🐨", noun: "کوالای" },
  { emoji: "🦁", noun: "شیر" },
  { emoji: "🐯", noun: "ببر" },
  { emoji: "🐰", noun: "خرگوش" },
  { emoji: "🐹", noun: "همستر" },
  { emoji: "🐥", noun: "جوجهٔ" },
  { emoji: "🐠", noun: "ماهی" },
  { emoji: "🐱", noun: "گربهٔ" },
];

export const PROFILE_ADJECTIVES: readonly string[] = [
  "متفکر", "خندان", "خوش‌تیپ", "قهرمان", "عجول", "مهربان", "پرانرژی", "باوقار", "جدول‌باز", "کنجکاو",
  "فیلسوف", "عینکی", "شاعر", "جهانگرد", "خوش‌خنده", "مؤدب", "زرنگ", "بلندپرواز", "رؤیایی", "شجاع",
  "خوش‌قول", "آوازخوان", "فضانورد", "کارآگاه", "دانشمند", "خوش‌خواب", "شیک‌پوش", "بازیگوش", "سحرخیز", "نکته‌سنج",
  "باحوصله", "خوش‌ذوق", "کتاب‌خوان", "هنرمند", "خیال‌باف", "بامزه", "پهلوان", "دوچرخه‌سوار", "نابغه", "مخترع",
];

export function randomIdentity(random: () => number = Math.random): ProfileIdentity {
  const pick = <T>(list: readonly T[]): T => list[Math.floor(random() * list.length)]!;
  const { emoji, noun } = pick(PROFILE_NOUNS);
  const number = 10 + Math.floor(random() * 90);
  return { emoji, name: `${noun} ${pick(PROFILE_ADJECTIVES)} ${toPersianDigits(number)}` };
}

const MIN_LENGTH = 2;
const MAX_LENGTH = 30;
// Marks don't count as characters, so the raw text needs its own cap.
const MAX_RAW_LENGTH = 120;
const PHONE_DIGITS = 7;
// Characters that show nothing (joiners, zero-width and filler characters, emoji selectors).
const INVISIBLE =
  /[\u00AD\u034F\u115F\u1160\u17B4\u17B5\u180B-\u180E\u200B-\u200D\u2060-\u2064\u2800\u3164\uFE00-\uFE0F\uFEFF\uFFA0]/g;

export type NameCheck = { readonly ok: true; readonly name: string } | { readonly ok: false; readonly error: string };

export function validateName(raw: string): NameCheck {
  const name = raw
    .replace(/[\u0000-\u001F\u007F-\u009F]/g, " ")
    .replace(/[\u061C\u200E\u200F\u202A-\u202E\u2066-\u2069]/g, "")
    .replace(/\s+/g, " ")
    .trim();
  if (countPersianGraphemes(name.replace(INVISIBLE, "").trim()) < MIN_LENGTH) {
    return { ok: false, error: "نام باید دست‌کم ۲ نویسه باشد." };
  }
  if (name.length > MAX_RAW_LENGTH || countPersianGraphemes(name) > MAX_LENGTH) {
    return { ok: false, error: "نام باید حداکثر ۳۰ نویسه باشد." };
  }
  if (name.includes("@") || (toAsciiDigits(name).match(/[0-9]/g)?.length ?? 0) >= PHONE_DIGITS) {
    return { ok: false, error: "برای حفظ حریم خصوصی، ایمیل یا شمارهٔ تلفن را به‌جای نام ننویسید." };
  }
  return { ok: true, name };
}
