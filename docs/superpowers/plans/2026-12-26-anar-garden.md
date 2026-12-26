# Anar Garden (Profiles Phase 2) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** بازیکنان برتر، جدول محبوب و رتبهٔ خود بازیکن در صفحهٔ اصلی دیده شود و جزئیات در صفحهٔ «باغ انار» بیاید.

**Architecture:** یک تابع زمان‌بندی‌شده هر ۳ ساعت scoreboard و پروفایل بازیکنان را می‌خواند و با تابع خالص `buildCommunity` سند عمومی `community/summary`، سند شخصی `users/{uid}/community/standing` و وضعیت خصوصی خودش را در Storage می‌سازد. برنامه این دو سند را در `localStorage` نگه می‌دارد و از همان‌جا نمایش می‌دهد. هیچ محاسبهٔ امتیازی در برنامه نیست.

**Tech Stack:** React 19، TypeScript، Firebase Functions v2 (`onSchedule`)/Firestore/Storage، Vitest، Testing Library

**Spec:** `docs/superpowers/specs/2026-12-26-anar-garden-design.md`

## Global Constraints

- امتیاز هر جدول: `(best − start + (۵۰ اگر start < 100 و best = 100)) × (۲ اگر ویژه)`؛ در «همیشه» `start = 0`.
- هفته از شنبه ۰۰:۰۰ تهران؛ تهران ساعت تابستانی ندارد (UTC+03:30 ثابت). زمان‌بندی: `0 */3 * * *`، `Asia/Tehran`، `us-central1`.
- فهرست‌ها تا ۲۰ نفر؛ کارت صفحهٔ اصلی دست‌کم ۳ نفر؛ جدول محبوب دست‌کم ۳ بازیکن و تا ۵ جدول؛ سخت‌ترین دست‌کم ۱۰ بازیکن؛ تازه‌واردها تا ۸ نفر در ۷ روز.
- `community/summary` هیچ uid، ایمیل یا نام گوگلی ندارد. uid در لاگ‌ها هم نوشته نمی‌شود.
- نبودن یا خطای آمار بی‌صداست و مانع صفحهٔ اصلی یا بازی نمی‌شود.
- کلید دستگاه دقیقاً `persian-crossword-community` است (خط تیره؛ دونقطه یعنی جدول).
- وابستگی تازه نداریم. متن‌ها فارسی و RTL، هدف لمسی دست‌کم ۴۴ پیکسل.
- `exactOptionalPropertyTypes` روشن است: `foo?: T | undefined`. نسخهٔ پایهٔ مرورگر Chrome 55 است.
- در هر کار فقط آزمون‌های همان کار اجرا می‌شوند؛ مجموعهٔ کامل در کار ۷.
- پیام commit با `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>` تمام می‌شود. کار روی شاخهٔ `anar-garden` است. push، PR و deploy فقط با اجازهٔ مالک.

## Review Focus

- خطای موقت Storage هنگام خواندن وضعیت: اجرا متوقف شود، نه اینکه هفته و امتیاز همه از نو شروع شود (کار ۲).
- scoreboard یا پروفایل خراب یک بازیکن: فقط همان مقدار کنار گذاشته شود و فهرست بقیه ساخته شود (کار ۱).
- خلاصهٔ ذخیره‌شدهٔ خراب یا ناقص در `localStorage`: صفحهٔ اصلی بدون نوار باز شود (کار ۳).
- عوض‌شدن حساب روی یک دستگاه: رتبهٔ حساب قبلی به بازیکن تازه نشان داده نشود (کار ۳).
- جدول محبوبی که هنوز روی دستگاه نیست یا لغو انتشار شده: ردیف یا دکمهٔ خراب دیده نشود (کارهای ۴ و ۵).

---

**پیش از کار ۱:** `git switch -c anar-garden origin/main` و commit سند طرح و همین برنامه (`Add the Anar garden design and plan`).

### Task 1: محاسبهٔ امتیاز و فهرست‌ها

**Files:**
- Create: `functions/src/playerName.ts`، `functions/src/community.ts`
- Test: `functions/src/community.test.ts`، `test/playerNameParity.test.ts`

**Interfaces:**
- Consumes: `ScoreboardEntry` از `functions/src/stats.ts`
- Produces:

```ts
// playerName.ts
export const PLAYER_EMOJI: ReadonlySet<string>;           // same 40 as PROFILE_NOUNS in app/profileNames.ts
export function publicName(raw: unknown): string | null;  // cleaned name by validateName's rules, or null

// community.ts
export const WEEK_MS: number;
export function weekStart(now: number): number;           // ms of the latest Saturday 00:00 Tehran
export interface PlayerInput {
  readonly uid: string; readonly anonymous: boolean; readonly createdAt: number;
  readonly profile: unknown;                              // raw meta/profile data, undefined when missing
  readonly board: Readonly<Record<string, ScoreboardEntry>> | null; // null = no scoreboard document
}
export type Marks = Record<string, readonly [start: number, best: number]>;
export interface Score { readonly points: number; readonly rank: number | null } // null = not in the public list
export interface Standing { readonly weekStart: number; readonly week: Score | null; readonly all: Score | null }
export interface CommunityState {
  readonly schema: 1; readonly weekStart: number;
  readonly players: Readonly<Record<string, Marks>>; readonly standings: Readonly<Record<string, Standing>>;
}
export interface PublicPlayer { readonly name: string; readonly emoji: string; readonly points: number }
export interface CommunitySummary {
  readonly schema: 1; readonly generatedAt: number; readonly weekStart: number;
  readonly week: readonly PublicPlayer[]; readonly all: readonly PublicPlayer[];
  readonly popular: readonly { readonly id: string; readonly players: number }[];
  readonly hardest: { readonly id: string; readonly players: number; readonly solved: number } | null;
  readonly newcomers: readonly { readonly name: string; readonly emoji: string }[];
}
export function buildCommunity(
  players: readonly PlayerInput[],
  published: ReadonlyMap<string, boolean>,                // puzzle id → is special
  state: CommunityState | null,                           // null = first run ever
  now: number,
): { summary: CommunitySummary; state: CommunityState; changed: ReadonlyMap<string, Standing> };
```

- [ ] **Step 1: آزمون‌های شکست‌خوردهٔ نام** — `test/playerNameParity.test.ts` هر دو پیاده‌سازی را کنار هم می‌سنجد تا از هم دور نشوند:

```ts
it("accepts the same emoji as the app", () => {
  expect([...PLAYER_EMOJI].sort()).toEqual(PROFILE_NOUNS.map((n) => n.emoji).sort());
});
it.each(["  پنگوئن   خوش‌تیپ ", "Sara", "ا", "\u200c\u200c", "a@b", "۰۹۱۲۳۴۵۶۷", "٠٩١٢٣٤٥", "م".repeat(31), "م\u064B".repeat(30), "\u202Eعلی", ""])
("judges %j like validateName", (raw) => {
  const app = validateName(raw);
  expect(publicName(raw)).toBe(app.ok ? app.name : null);
});
it("rejects non-text", () => expect([publicName(undefined), publicName(5), publicName({})]).toEqual([null, null, null]));
```

- [ ] **Step 2: آزمون‌های شکست‌خوردهٔ امتیاز** — `functions/src/community.test.ts`. کمک‌تابع‌ها: `player(uid, board, extra?)` با پروفایل معتبر `{ name: "بازیکن " + uid, emoji: "🐧" }`، `at = weekStart(now) + 3_600_000`، و `run(players, state, now)` با `published = { n1..n10: عادی، s1: ویژه }`. «شناخته‌شده» یعنی بازیکنی که در اجرای قبل با scoreboard خالی بوده است.

| نام آزمون | انتظار |
|---|---|
| `starts the week on Saturday in Tehran` | `weekStart(Date.parse("2026-12-26T12:00:00Z")) === Date.parse("2026-12-25T20:30:00Z")`؛ یک میلی‌ثانیه پیش از `2026-12-25T20:30:00Z` هفتهٔ قبل است |
| `scores the examples in the design` | بازیکن شناخته‌شده: ویژهٔ ۵۰٪ → ۱۰۰؛ عادی کامل → ۱۵۰؛ ویژهٔ کامل → ۳۰۰؛ عادی از ۴۰ به کامل در هفتهٔ بعد → ۱۱۰ |
| `counts nothing for the week on the first run, everything for all time` | `state: null` و جدول عادی کامل: `week` خالی، `all[0].points === 150` |
| `carries progress made after Friday's last run into the new week` | وضعیت هفتهٔ قبل با `[0, 40]` و درصد تازهٔ ۶۰: امتیاز هفته ۲۰ |
| `never pays twice for a cleared puzzle` | کامل → پاک (`status: "new"`) → کامل در هفتهٔ بعد: امتیاز هفته ۰، همیشه ۱۵۰؛ و پاک‌کردن در همان هفته امتیاز را کم نمی‌کند |
| `ignores old progress that reaches the server late` | بازیکن شناخته‌شده، جدول تازه با `playedAt` پیش از هفته: هفته ۰، همیشه پر |
| `trusts a first-seen player only up to three started puzzles` | ۳ جدول ۵۰٪ این هفته → ۱۵۰؛ ۴ جدول → ۰ |
| `moves a guest's marks into the account` | مهمان `[40, 90]`، حساب با `mergedFrom: [guest]` و درصد ۹۰: امتیاز هفته ۵۰، مهمان در هیچ فهرست و شمارشی نیست |
| `doesn't drop a real account named in mergedFrom` | uid غیرمهمان در `mergedFrom` همچنان در فهرست است |
| `keeps hidden and unnamed players out, closing the gap` | نفر دوم `hidden: true`: نفر سوم رتبهٔ ۲ می‌گیرد؛ standing پنهان `rank: null` با امتیاز؛ نام نامعتبر و شکلک ناشناس هم در فهرست نیست |
| `still counts hidden players in puzzle numbers` | ۲ عادی + ۱ پنهان با پیشرفت روی `n1`: `popular = [{ id: "n1", players: 3 }]`؛ با ۲ نفر خالی است |
| `picks the hardest puzzle among those with ten players` | `n1`: ۱۰ شروع، ۲ کامل؛ `n2`: ۱۰ شروع، ۵ کامل؛ `n3`: ۹ شروع، ۰ کامل → `{ id: "n1", players: 10, solved: 2 }` |
| `shows only true newcomers` | حساب ۲روزه با `playedAt` تازه هست؛ حساب ۲روزه با `playedAt` ده‌روزه یا ۰، حساب ۸روزه، حساب تازه با مهمان ادغام‌شدهٔ ۳۰روزه، و بدون جدول شروع‌شده نیستند |
| `ranks ties by finished puzzles` | امتیاز برابر ۱۵۰: یک جدول عادی کامل جلوتر از سه جدول ۵۰٪؛ رتبه‌ها ۱ و ۲ |
| `survives damaged data` | `percent: "x"`، `NaN`، `-5`، `900`، ورودی `null`، `profile: "x"`، `mergedFrom: 5`: خطا نمی‌دهد؛ درصد نامعتبر ۰ و ۹۰۰ ناتمام ۹۹ حساب می‌شود؛ بازیکن سالم کنارش در فهرست است |
| `ignores unpublished puzzles` | جدولی که در `published` نیست نه امتیاز دارد نه در آمار است |
| `reports only standings that changed` | اجرای دوباره با همان داده: `changed.size === 0` |
| `never publishes a uid` | `JSON.stringify(summary)` هیچ uid ندارد |

- [ ] **Step 3: اجرا و دیدن شکست** — `npm --prefix functions test -- community` و `npx vitest run test/playerNameParity.test.ts`. انتظار: FAIL، ماژول پیدا نشد.

- [ ] **Step 4: `playerName.ts`** — قواعد و regexهای `validateName` (`app/profileNames.ts`) و نرمال‌سازی و شمارش `countPersianGraphemes` (`src/text.ts`) در همین فایل تکرار می‌شوند، چون بستهٔ functions بیرون از `src` خودش را build نمی‌کند. یک توضیح یک‌خطی به آزمون هماهنگی اشاره کند.

- [ ] **Step 5: `community.ts`** — مقدار هر جدول: ورودی غیر شیء یا `status` جز `"progress"`/`"done"` نادیده است؛ `done` = ۱۰۰؛ وگرنه درصد عددی معتبر بین ۰ و ۹۹، و نامعتبر ۰. به‌روزکردن نشانه‌ها دقیقاً این است:

```ts
const own = [player.uid, ...guests].map((uid) => state?.players[uid]).filter((m) => m !== undefined);
const marks = mergeMarks(own);                    // per puzzle: max of starts, max of bests
if (state && state.weekStart !== week) for (const id in marks) marks[id] = [marks[id]![1], marks[id]![1]];
const trusted = state !== null && (own.length > 0 || started.length <= 3);
for (const [id, value, playedAt] of started) {
  const prev = marks[id];
  marks[id] = prev ? [prev[0], Math.max(prev[1], value)]
    : [trusted && playedAt >= week ? 0 : value, value];
}
// Saved unless the player has neither a scoreboard nor earlier marks: then the next run is still their first.
```

  `guests` = uidهای `mergedFrom` که در ورودی هستند، `anonymous` اند و خود بازیکن نیستند. نشانهٔ مهمان ادغام‌شده همچنان در وضعیت می‌ماند. «شروع‌شده» در آمار یعنی داشتن نشانه؛ «حل‌شده» یعنی `best === 100`. رتبه فقط میان بازیکنان واجد شرایط (نام و شکلک معتبر، `hidden !== true`، مهمان ادغام‌نشده) با امتیاز بیش از ۰ است؛ ترتیب: امتیاز، تعداد کامل‌شده در همان بازه، uid. `Score` با امتیاز ۰ همان `null` است. standing فقط برای بازیکنی ساخته می‌شود که امتیاز دارد یا قبلاً standing داشته است؛ مهمان ادغام‌شده standing نمی‌گیرد.

- [ ] **Step 6: اجرا و دیدن موفقیت** — همان دو فرمان Step 3 و `npm --prefix functions run build`. انتظار: PASS و build بی‌خطا.

- [ ] **Step 7: Commit** — `Score players and build the community lists`

### Task 2: تابع زمان‌بندی‌شده و قوانین

**Files:**
- Create: `functions/src/members.ts`، `functions/src/communityJob.ts`
- Modify: `functions/src/index.ts` (`adminStats` و export تازه)، `firestore.rules`
- Test: `functions/src/communityJob.test.ts`، `test/supportRules.test.ts`

**Interfaces:**
- Consumes: `buildCommunity`، `PlayerInput`، `CommunityState`، `CommunitySummary`، `Standing` از کار ۱
- Produces:

```ts
// members.ts — the Auth user list and every users/{uid}/meta document, shared with adminStats
export interface Member {
  readonly uid: string; readonly email: string | undefined; readonly name: string | undefined;
  readonly provider: string; readonly createdAt: number; readonly lastActiveAt: number;
  readonly profile: unknown; readonly board: Readonly<Record<string, ScoreboardEntry>> | null;
}
export function loadMembers(): Promise<Member[]>;

// communityJob.ts
export interface CommunityIo {
  readState(): Promise<CommunityState | null>;  // null only when the file doesn't exist
  readPlayers(): Promise<readonly PlayerInput[]>;
  readPublished(): Promise<ReadonlyMap<string, boolean>>;
  writeStandings(changed: ReadonlyMap<string, Standing>): Promise<void>;
  writeSummary(summary: CommunitySummary): Promise<void>;
  writeState(state: CommunityState): Promise<void>;
}
export function runCommunityUpdate(io: CommunityIo, now: number): Promise<void>;
export function parseState(text: string): CommunityState;                       // throws unless schema is 1
export function publishedPuzzles(packs: readonly unknown[]): Map<string, boolean>; // from puzzlePacks documents
export const updateCommunity: ScheduleFunction;
```

- [ ] **Step 1: آزمون‌های شکست‌خورده** — `communityJob.test.ts` با `io` ساختگی که نام فراخوانی‌ها را ثبت می‌کند:

```ts
it("saves its own state last, so a half-finished run can repeat", async () => {
  await runCommunityUpdate(io, now);
  expect(calls.slice(-3)).toEqual(["writeStandings", "writeSummary", "writeState"]);
});
it("writes nothing when the state can't be read", async () => {
  io.readState = () => Promise.reject(new Error("storage unavailable"));
  await expect(runCommunityUpdate(io, now)).rejects.toThrow("storage unavailable");
  expect(calls.some((c) => c.startsWith("write"))).toBe(false);
});
it("keeps the old state when the summary fails", async () => {
  io.writeSummary = () => Promise.reject(new Error("x"));
  await expect(runCommunityUpdate(io, now)).rejects.toThrow("x");
  expect(calls).not.toContain("writeState");
});
it("refuses a damaged state file", () => {
  expect(() => parseState("{")).toThrow();
  expect(() => parseState('{"schema":2}')).toThrow();
});
it("reads difficulty from the packs, taking an unreadable puzzle as normal", () => {
  const entry = (difficulty: string) => ({ json: JSON.stringify({ meta: { difficulty } }) });
  expect([...publishedPuzzles([{ puzzles: { a: entry("ویژه"), b: entry("Special"), c: entry("عادی"), d: { json: "{" } } }, {}])])
    .toEqual([["a", true], ["b", true], ["c", false], ["d", false]]);
});
```

- [ ] **Step 2: آزمون قوانین** — در `test/supportRules.test.ts`:
  - `community/summary` را در `beforeAll` بساز. بی‌حساب می‌تواند آن را `getDoc` کند؛ مالک و مدیر نمی‌توانند بنویسند؛ هیچ‌کس `getDocs(collection(db, "community"))` ندارد.
  - آزمون «lets admins read a player's profile and nothing else of theirs» را عوض کن: مدیر با `updateDoc` می‌تواند `{ name, emoji, editedAt }` را عوض کند؛ `{ hidden: false }`، `{ mergedFrom: [] }`، ساخت پروفایل نبوده (`users/other/meta/profile`) و `deleteDoc` رد می‌شوند. خواندن scoreboard و progress همچنان رد می‌شود.
  - بازیکن دیگر نمی‌تواند `users/owner/community/standing` را بخواند؛ مالک می‌تواند.
  - `getBytes(ref(storage, "community/state.json"))` برای بی‌حساب، مالک و مدیر رد می‌شود (فایل را در `beforeAll` بساز).

- [ ] **Step 3: اجرا و دیدن شکست** — `npm --prefix functions test -- communityJob` و `npx firebase-tools emulators:exec --only firestore,storage,auth "npx vitest run test/supportRules.test.ts"`. انتظار: FAIL.

- [ ] **Step 4: قوانین**

```
// Public player lists, written by the updateCommunity function.
match /community/{doc} {
  allow get: if true;
}
```

  و در `match /users/{uid}/meta/profile` کنار `allow get`:

```
// Replacing an unsuitable name; hidden and mergedFrom stay the player's own.
allow update: if isAdmin()
  && request.resource.data.diff(resource.data).affectedKeys().hasOnly(["name", "emoji", "editedAt"]);
```

  `storage.rules` تغییر نمی‌کند؛ پیش‌فرضش رد است.

- [ ] **Step 5: `members.ts`** — حلقهٔ `listUsers` و خواندن `collectionGroup("meta")` از `adminStats` به اینجا می‌آید. `adminStats` از `loadMembers` استفاده می‌کند و خروجی‌اش عوض نمی‌شود (nickname همان ۶۰ نویسهٔ اول `profile.name` متنی).

- [ ] **Step 6: `communityJob.ts`** — `updateCommunity` با گزینه‌های `{ schedule: "0 */3 * * *", timeZone: "Asia/Tehran", region: "us-central1", timeoutSeconds: 300, memory: "512MiB", maxInstances: 1 }`.
  - وضعیت: `getStorage().bucket().file("community/state.json")`. فقط خطای `code === 404` یعنی `null`؛ هر خطای دیگر پرتاب می‌شود.
  - standingها در batchهای حداکثر ۵۰۰تایی در `users/{uid}/community/standing` نوشته می‌شوند؛ خلاصه در `community/summary`.
  - `index.ts` آن را export می‌کند.

- [ ] **Step 7: اجرا و دیدن موفقیت** — فرمان‌های Step 3، سپس `npm --prefix functions test` و `npm --prefix functions run build`. انتظار: PASS.

- [ ] **Step 8: Commit** — `Publish the community summary every three hours`

### Task 3: دادهٔ باغ انار روی دستگاه

**Files:**
- Create: `app/community.ts`، `app/cloudCommunity.ts`
- Test: `test/community.test.ts`، `test/cloudCommunity.test.ts`

**Interfaces:**
- Consumes: نوع‌های `CommunitySummary`، `Standing`، `Score`، `PublicPlayer` با `import type` از `functions/src/community`
- Produces:

```ts
// community.ts (no Firebase import)
export interface StoredCommunity {
  readonly fetchedAt: number; readonly uid: string | null;  // whose standing this is
  readonly summary: CommunitySummary; readonly standing: Standing | null;
}
export function parseSummary(value: unknown): CommunitySummary | null;
export function parseStanding(value: unknown): Standing | null;
export function loadCommunity(): StoredCommunity | null;    // stable identity while storage is unchanged
export function saveCommunity(value: StoredCommunity): void;
export function useCommunity(): StoredCommunity | null;

export type Range = "week" | "all";
export type OwnRow =
  | { readonly kind: "rank"; readonly rank: number; readonly points: number }
  | { readonly kind: "hidden" | "points"; readonly points: number }
  | { readonly kind: "pending" | "invite" };
export interface PlayerContext { readonly uid: string | null; readonly hidden: boolean; readonly lastPlayedAt: number }
export interface Board { readonly range: Range; readonly rows: readonly PublicPlayer[]; readonly ownIndex: number | null; readonly own: OwnRow | null }
export function weekIsCurrent(summary: CommunitySummary, now: number): boolean;
export function boardFor(community: StoredCommunity, range: Range, limit: number, player: PlayerContext, now: number): Board;
export function homeRange(summary: CommunitySummary, now: number): Range | null;

// cloudCommunity.ts
export function refreshCommunity(uid: string | null): Promise<void>; // never rejects
```

- [ ] **Step 1: آزمون‌های شکست‌خورده** — `test/community.test.ts` (jsdom):

| نام آزمون | انتظار |
|---|---|
| `ignores a damaged or partial copy` | متن غیر JSON، `{}`، `summary.week` غیرآرایه، ردیف بدون `name`، `schema: 2` → `loadCommunity() === null` |
| `falls back from a quiet week to all time` | `homeRange`: هفتهٔ جاری با ۳ نفر → `"week"`؛ با ۲ نفر → `"all"`؛ هفتهٔ گذشته با ۲۰ نفر → `"all"`؛ «همیشه» با ۲ نفر → `null` |
| `marks the player inside the list` | رتبهٔ ۲، حد ۳ → `ownIndex: 1`, `own: null` |
| `adds the player's own row below the list` | رتبهٔ ۱۲ → `ownIndex: null`, `own: { kind: "rank", rank: 12, points: 160 }` |
| `tells a player who just played to wait` | بدون امتیاز، `lastPlayedAt > generatedAt` → `{ kind: "pending" }`؛ وگرنه `{ kind: "invite" }` |
| `shows a hidden player only their points` | `{ kind: "hidden", points }`، حتی اگر standing هنوز رتبه دارد (تازه پنهان شده)؛ بدون امتیاز → `null` |
| `shows points without a rank when the server left the player out` | `hidden: false`، `rank: null` → `{ kind: "points", points }` |
| `never shows another account's standing` | `StoredCommunity.uid !== player.uid` → مثل نبودن standing |
| `ignores last week's points` | `standing.weekStart !== summary.weekStart` → امتیاز هفته نادیده، «همیشه» معتبر |

  و `test/cloudCommunity.test.ts` با `firebase/firestore` ساختگی:
  - `reads both documents and stores them`
  - `reads only the summary for a signed-out player`
  - `skips a copy younger than an hour for the same player` و `reads again for another player` (بدون توجه به عمر)
  - `keeps the old copy when offline` (خطای `getDoc`) و `keeps the old copy when the summary is missing or damaged`
  - `shares one download between callers` (دو فراخوانی هم‌زمان با یک uid، یک خواندن خلاصه)

- [ ] **Step 2: اجرا و دیدن شکست** — `npx vitest run test/community.test.ts test/cloudCommunity.test.ts`. انتظار: FAIL.

- [ ] **Step 3: `community.ts`** — کلید `persian-crossword-community`. الگوی cache و `useSyncExternalStore` همان `app/profile.ts` است. `boardFor`: اگر رتبه در `limit` ردیف اول باشد و `points` همان ردیف برابر باشد، `ownIndex` پر می‌شود؛ وگرنه `own` می‌آید. ردیف‌های هفتهٔ گذشته خالی‌اند.

- [ ] **Step 4: `cloudCommunity.ts`** — `community/summary` و، با uid، `users/{uid}/community/standing`. خطای standing نباید خلاصهٔ سالم را دور بیندازد (standing می‌شود `null`).

- [ ] **Step 5: اجرا و دیدن موفقیت** — فرمان Step 2 و `npm run typecheck`. انتظار: PASS.

- [ ] **Step 6: Commit** — `Keep the community summary on the device`

### Task 4: نوار صفحهٔ اصلی

**Files:**
- Create: `app/components/Leaderboard.tsx`، `app/components/CommunityStrip.tsx`
- Modify: `app/pages/HomePage.tsx` (پس از `continue-strip`، پیش از فهرست)، `app/styles.css`
- Modify: `test/app.test.tsx`، `test/appPromo.test.tsx`، `test/profileCard.test.tsx`، `test/whatsNew.test.tsx` (ساختگی‌کردن `../app/cloudCommunity`)
- Test: `test/communityStrip.test.tsx`

**Interfaces:**
- Consumes: همهٔ خروجی‌های کار ۳؛ `usePuzzleLibrary`، `useProfile`، `useAuth`، `loadMirror`، `Emoji`، `puzzleHash`
- Produces:
  - `Leaderboard({ board, profile }: { board: Board; profile: ProfileIdentity })` — فهرست مرتب (`<ol>`) و ردیف یا پیام خود بازیکن
  - `usePlayerContext(): PlayerContext` در `Leaderboard.tsx` — uid از `loadMirror().owner` (هم‌زمان است، پیش از آمدن حساب)، `hidden` از پروفایل، `lastPlayedAt` بیشترین `playedAt` ورودی‌هایی که `status !== "new"`
  - `CommunityStrip()` بدون prop

- [ ] **Step 1: آزمون‌های شکست‌خورده** — خلاصه با `saveCommunity` کاشته می‌شود:
  - `shows this week's top three and the player's rank`: ناحیهٔ «برترین‌های این هفته»، سه ردیف، ردیف «شما» با «۱۲» و «۱۶۰ امتیاز»، پیوند «همه» به `#/garden`.
  - `highlights the player among the top three without repeating them`: یک ردیف با `aria-current="true"` و متن «(شما)».
  - `shows the all-time list in a quiet week`: عنوان «برترین‌های همیشه».
  - `explains a missing score`: هر سه متن دقیق: «یک جدول را شروع کنید تا نامتان اینجا بیاید.»، «امتیاز شما در به‌روزرسانی بعدی حساب می‌شود.»، «در فهرست پنهان هستید».
  - `opens the popular puzzle`: عنوان و سطح از کتابخانه؛ «باز کردن» به `#/puzzle/{id}` می‌رود. `skips a popular puzzle this device doesn't have`: جدول محبوب بعدیِ موجود می‌آید؛ اگر هیچ‌کدام نبود یا هفته گذشته بود، کارت نیست.
  - `renders nothing without data`
  - `doesn't push the list down when the first data arrives`: بدون دادهٔ اولیه رندر شود، `refreshCommunity` ساختگی داده را ذخیره کند → نوار همچنان نیست؛ پس از unmount و رندر دوباره هست. `updates in place when already visible`: نوار موجود با دادهٔ تازه عوض می‌شود.

- [ ] **Step 2: اجرا و دیدن شکست** — `npx vitest run test/communityStrip.test.tsx`. انتظار: FAIL.

- [ ] **Step 3: پیاده‌سازی** — `CommunityStrip` هنگام mount و عوض‌شدن حساب `refreshCommunity(user?.uid ?? null)` را صدا می‌زند، پس از پایان `loading`. دیده‌شدن نوار در لحظهٔ mount تصمیم گرفته می‌شود (`useState(() => loadCommunity() !== null)`). دکمه‌ها از سبک `auth-btn` و کارت‌ها از سبک `continue-card` (رنگ، حاشیه، گردی) پیروی می‌کنند؛ دو ستون در دسکتاپ و یکی در حد `≤860px`. breakpoint تازه نساز. نام بلند با «…» کوتاه می‌شود و امتیاز هیچ‌وقت بریده نمی‌شود.

- [ ] **Step 4: اجرا و دیدن موفقیت** — `npx vitest run test/communityStrip.test.tsx test/app.test.tsx test/appPromo.test.tsx test/profileCard.test.tsx test/whatsNew.test.tsx` و `npm run typecheck`. انتظار: PASS.

- [ ] **Step 5: Commit** — `Show the week's top players on the home page`

### Task 5: صفحهٔ «باغ انار»

**Files:**
- Create: `app/pages/GardenPage.tsx`
- Modify: `app/router.ts` (`Route`، `parseHash`، دکمهٔ بازگشت)، `app/App.tsx`، `app/styles.css`
- Test: `test/gardenPage.test.tsx`، `test/router.test.ts`

**Interfaces:**
- Consumes: `Leaderboard`، `usePlayerContext`، `useCommunity`، `boardFor`، `weekIsCurrent`، `refreshCommunity`، `goHome`، `DifficultyBadge`
- Produces: مسیر `{ name: "garden" }` برای `#/garden`؛ `GardenPage()`

- [ ] **Step 1: آزمون‌های شکست‌خورده**
  - `router.test.ts`: `parseHash("#/garden")` و بازگشت اندروید از `garden` به `#/`.
  - `opens on this week and switches to all time`: دو دکمه با `aria-pressed`؛ «همیشه» ردیف‌ها و رتبهٔ خود بازیکن را عوض می‌کند.
  - `lists twenty players and the player's own row below them`
  - `says so when nobody has scored this week`: «این هفته هنوز کسی امتیاز نگرفته است.»؛ «همیشه» همچنان کار می‌کند. نسخهٔ هفتهٔ گذشته هم همین را نشان می‌دهد.
  - `explains the points`: «هر ۱٪ حروف درست ۱ امتیاز، کامل‌کردن جدول ۵۰ امتیاز دیگر، و جدول ویژه دو برابر.»
  - `links popular puzzles and skips ones this device doesn't have`؛ محبوب‌ها با هفتهٔ گذشته پنهان‌اند.
  - `describes the hardest puzzle`: «از ۲۰ نفر، ۳ نفر حل کردند»؛ وقتی کسی حل نکرده: «از ۱۲ نفر، هنوز کسی حل نکرده است».
  - `hides sections without data`؛ بدون هیچ داده: «هنوز آماری آماده نیست.»
  - `shows when the numbers were made`: «به‌روزشده:» با تاریخ و ساعت فارسی.

- [ ] **Step 2: اجرا و دیدن شکست** — `npx vitest run test/gardenPage.test.tsx test/router.test.ts`. انتظار: FAIL.

- [ ] **Step 3: پیاده‌سازی** — پوسته و سربرگ مثل `ContactPage` (`home-shell`، `header-back`). ترتیب بخش‌ها: برترین‌ها، توضیح امتیاز، محبوب‌ها، سخت‌ترین، تازه‌واردها. سکو سه ردیف اول همان `<ol>` است که با CSS چیده می‌شود (۲، ۱، ۳)، تا ترتیب خواندن درست بماند؛ با کمتر از ۳ نفر فهرست ساده است.

- [ ] **Step 4: اجرا و دیدن موفقیت** — فرمان Step 2 و `npm run typecheck`. انتظار: PASS.

- [ ] **Step 5: Commit** — `Add the Anar garden page`

### Task 6: «نام تازه» در پنل مدیریت

**Files:**
- Modify: `functions/src/stats.ts` (`UserRow.uid: string`)، `app/admin/adminApi.ts`، `app/admin/StatsSection.tsx`
- Test: `functions/src/stats.test.ts`، `test/adminApi.test.tsx`، `test/statsSection.test.tsx`

**Interfaces:**
- Consumes: `randomIdentity` از `app/profileNames.ts`؛ قانون `update` از کار ۲
- Produces: `renamePlayer(uid: string): Promise<string>` در `adminApi.ts` — نام تازه را برمی‌گرداند

- [ ] **Step 1: آزمون‌های شکست‌خورده**
  - `stats.test.ts`: ردیف‌ها `uid` دارند.
  - `adminApi.test.tsx` — `replaces only the name, emoji and edit time`: `tx.update` فقط با `{ name, emoji, editedAt }`؛ `editedAt` از مقدار قبلیِ جلوتر از ساعت دستگاه بزرگ‌تر است. `fails when the player has no profile`: خطا، بدون نوشتن.
  - `statsSection.test.tsx` — پس از تأیید `window.confirm`، `renamePlayer` صدا زده و نام ردیف عوض می‌شود؛ با لغو صدا زده نمی‌شود؛ شکست با `role="alert"` و متن «عوض‌کردن نام انجام نشد.» دیده می‌شود؛ ردیف بدون `uid` (تابع قدیمی) یا بدون `nickname` دکمه ندارد.

- [ ] **Step 2: اجرا و دیدن شکست** — `npx vitest run test/adminApi.test.tsx test/statsSection.test.tsx` و `npm --prefix functions test -- stats`. انتظار: FAIL.

- [ ] **Step 3: پیاده‌سازی** — `renamePlayer` یک `runTransaction` روی `users/{uid}/meta/profile` است؛ نام پیش از تراکنش ساخته می‌شود تا تلاش دوبارهٔ تراکنش نام دیگری نسازد. `tx` ساختگی آزمون `update` ندارد و باید اضافه شود. متن تأیید: «نام «X» با یک نام تصادفی عوض شود؟ در فهرست‌های عمومی تا چند ساعت دیگر عوض می‌شود.»

- [ ] **Step 4: اجرا و دیدن موفقیت** — فرمان‌های Step 2 و `npm run typecheck`. انتظار: PASS.

- [ ] **Step 5: Commit** — `Let admins replace an unsuitable player name`

### Task 7: متن‌ها، مستندات و بررسی نهایی

**Files:**
- Modify: `app/components/ProfileCard.tsx`، `app/components/ProfileDialog.tsx`، `app/whatsNew.ts`، `public/privacy.html`، `CLAUDE.md`
- Test: `test/profileCard.test.tsx`، `test/profileDialog.test.tsx`

- [ ] **Step 1: متن‌ها، اول در آزمون و بعد در کد**
  - کارت: «در فهرست بازیکنان با این نام دیده می‌شوید.»
  - زیر گزینهٔ پنهان‌ماندن، با `aria-describedby`: «چند ساعت طول می‌کشد تا از فهرست‌ها حذف شوید.»
  - خبر تازه با تاریخ روز انتشار (بعد از `2026-12-26`، وگرنه نشان «تازه» نمی‌گیرد): عنوان «باغ انار»، متن «برترین بازیکنان هفته و جدول‌های محبوب حالا در صفحهٔ اول دیده می‌شوند. هر حرف درست امتیاز دارد، حتی اگر جدول را تمام نکنید. اگر نمی‌خواهید نامتان دیده شود، در «ویرایش نام» گزینهٔ «مرا در فهرست‌های عمومی نشان نده» را بزنید.»
  - `privacy.html` فارسی، به‌جای جملهٔ «در آینده ممکن است…»: «نام مستعار، شکلک، امتیاز و رتبهٔ شما در فهرست بازیکنان برای همه دیده می‌شود.» انگلیسی: "Your nickname, emoji, points and rank appear in player lists that everyone can see." جملهٔ خروج از فهرست در هر دو می‌ماند. تاریخ «آخرین به‌روزرسانی» و "Last updated" به روز انتشار عوض شود.

- [ ] **Step 2: `CLAUDE.md`** — بخش کوتاه «Anar garden» کنار پروفایل: سه محل داده (`community/summary`، `users/{uid}/community/standing`، Storage `community/state.json`)، معنی `start`/`best`، هشدار «پاک‌کردن `state.json` امتیاز هفته را صفر می‌کند»، `test/playerNameParity.test.ts` به‌عنوان نگهبان هماهنگی نام‌ها، فرمان اجرای دستی Step 4، و اجازهٔ تازهٔ مدیر در شرح قوانین.

- [ ] **Step 3: مجموعهٔ کامل** — `npm run test`، `npm --prefix functions test`، `npm run typecheck`، `npm run build` و آزمون قوانین (فرمان کار ۲). انتظار: همه PASS.

- [ ] **Step 4: بررسی با شبیه‌ساز** — شبیه‌سازها و برنامه را طبق `CLAUDE.md` بالا بیاور، چهار بازیکن آزمایشی (یکی پنهان) و چند جدول بکار، سپس تابع را دو بار با یک پیشرفت تازه در میان اجرا کن:

```bash
npm --prefix functions run build
FIRESTORE_EMULATOR_HOST=127.0.0.1:8080 FIREBASE_AUTH_EMULATOR_HOST=127.0.0.1:9099 \
FIREBASE_STORAGE_EMULATOR_HOST=127.0.0.1:9199 GCLOUD_PROJECT=persiancrossword \
FIREBASE_CONFIG='{"projectId":"persiancrossword","storageBucket":"persiancrossword.firebasestorage.app"}' \
node -e 'require("./functions/lib/index.js").updateCommunity.run({ scheduleTime: new Date().toISOString() })'
```

  هر سه متغیر `*_EMULATOR_HOST` الزامی‌اند؛ بدون آن‌ها فرمان به دادهٔ واقعی می‌رسد. سپس در عرض ۳۷۵ و ۱۲۸۰ پیکسل ببین: نوار، «همه»، هر دو حالت باغ انار، بازیکن پنهان، «نام تازه»، حالت آفلاین، و نبود اسکرول افقی.

- [ ] **Step 5: Commit** — `Describe the public player lists and finish the Anar garden`

## انتشار (هر قدم با اجازهٔ مالک)

1. `npx firebase-tools deploy --only firestore:rules,functions:updateCommunity,functions:adminStats`؛ اولین بار Cloud Scheduler API را فعال می‌کند.
2. یک اجرای دستی از کنسول Cloud Scheduler، سپس بررسی `community/summary`: نبود uid و ایمیل، و معقول‌بودن فهرست «همیشه».
3. merge به `main` (انتشار وب). پس از آن نسخهٔ اندروید؛ پیش از ارسالش فرم Data safety با نمایش عمومی نام مستعار و امتیاز تطبیق داده شود.
