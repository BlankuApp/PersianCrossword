import type { StoredCommunity } from "../app/community";
import { saveMirror } from "../app/progress";
import { saveProfile } from "../app/profile";
import type { CommunitySummary, Standing } from "../functions/src/community";

const DAY = 86_400_000;
export const names = ["لاک‌پشت سحرخیز", "لیموی فیلسوف", "زنبور شاعر", "فیل عجول"];
export const people = (count: number, top: number) =>
  Array.from({ length: count }, (_, i) => ({ name: names[i] ?? `بازیکن ${i + 1}`, emoji: "🐢", points: top - i * 10 }));

export function community(summary: Partial<CommunitySummary> = {}, standing: Partial<Standing> | null = {}): StoredCommunity {
  const weekStart = Date.now() - 2 * DAY;
  return {
    fetchedAt: Date.now(), uid: "me",
    summary: {
      schema: 1, generatedAt: Date.now() - 3_600_000, weekStart, week: people(4, 850), all: people(4, 9000),
      popular: [], hardest: null, newcomers: [], ...summary,
    },
    standing: standing && { weekStart, week: { points: 160, rank: 12 }, all: { points: 700, rank: 40 }, ...standing },
  };
}

export function seedPlayer({ hidden = false, playedAt = 1 }: { hidden?: boolean; playedAt?: number } = {}): void {
  saveMirror({ owner: "me", ownerAnonymous: true, entries: { p1: { status: "progress", percent: 5, v: 1, dirty: false, playedAt } } });
  saveProfile({
    name: "پنگوئن خوش‌تیپ", emoji: "🐧", owner: "me", hidden, editedAt: 0, dirty: false, adopting: false, cardSeen: true, mergedFrom: [],
  });
}
