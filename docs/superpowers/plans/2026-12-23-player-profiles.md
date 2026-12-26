# Player Profiles (Phase 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** هر بازیکن، حتی آفلاین و بدون ثبت‌نام، یک نام و شکلک بامزه داشته باشد، یک بار آن را در صفحهٔ اصلی ببیند و هر وقت خواست عوض کند.

**Architecture:** پروفایل در `localStorage` ساخته می‌شود (`app/profile.ts`) و کنار همگام‌سازی پیشرفت با `users/{uid}/meta/profile` ادغام می‌شود (`app/cloudProfile.ts`). `app/guestSession.ts` تنها جایی است که حساب مهمان خودکار می‌سازد و مانع تداخلش با ورود گوگل/ایمیل می‌شود. رابط کاربری همه‌جا نام را از `useProfile()` می‌خواند.

**Tech Stack:** React 19، TypeScript، Firebase Auth/Firestore/Functions، Vitest، Testing Library

**Spec:** `docs/superpowers/specs/2026-12-23-player-profiles-design.md`

## Global Constraints

- وابستگی تازه و تغییر در `firestore.rules` نداریم.
- کلید دستگاه دقیقاً `persian-crossword-profile` است (خط تیره؛ دونقطه یعنی جدول).
- سند ابر: `users/{uid}/meta/profile` با `{ schema: 1, name, emoji, hidden, editedAt, cardSeen, mergedFrom }`.
- نام ۲ تا ۳۰ نویسه؛ `@` یا هفت رقم به بالا رد می‌شود؛ لاتین مجاز است.
- نام گوگل و ایمیل هیچ‌وقت خودکار در پروفایل نوشته نمی‌شود.
- شکست پروفایل یا ساخت مهمان بی‌صداست و هرگز مانع بازی یا همگام‌سازی حروف نمی‌شود.
- هدف لمسی دست‌کم ۴۴ پیکسل؛ همهٔ متن‌ها فارسی و RTL.
- `exactOptionalPropertyTypes` روشن است: `foo?: T | undefined`.
- در هر کار فقط آزمون‌های همان کار اجرا می‌شوند؛ مجموعهٔ کامل در کار ۸.
- پیام commit با `Co-Authored-By: Claude Opus 5.6 <noreply@anthropic.com>` تمام می‌شود. کار روی شاخهٔ `player-profiles` است، نه `main`.

## Review Focus

- ویرایش نام هنگام یک همگام‌سازیِ در جریان: نام تازه نباید با پاسخ دیررس ابر برگردد (کار ۳).
- پروفایل خراب در `localStorage` یا حافظهٔ مسدود: برنامه باز شود و نامی داشته باشد (کار ۲).
- سند پروفایل ناقص در ابر: کرش نکند و با پروفایل دستگاه جایگزین شود (کار ۳).
- نامی که فقط فاصله، نیم‌فاصله یا نویسهٔ نامرئی است: رد شود (کار ۱).
- بستن پنجرهٔ ورود یا ترک صفحه وسط ورود گوگل: تلاش مهمان آغاز نشود (کار ۴).

---

**پیش از کار ۱:** `git switch -c player-profiles` و commit سند طرح و همین برنامه (`Add the player profiles design and plan`).

### Task 1: ساخت و اعتبارسنجی نام

**Files:**
- Create: `app/profileNames.ts`
- Test: `test/profileNames.test.ts`

**Interfaces:**
- Produces:
  - `interface ProfileIdentity { readonly name: string; readonly emoji: string }`
  - `PROFILE_NOUNS: readonly { readonly emoji: string; readonly noun: string }[]`، `PROFILE_ADJECTIVES: readonly string[]`
  - `randomIdentity(random?: () => number): ProfileIdentity`
  - `validateName(raw: string): { ok: true; name: string } | { ok: false; error: string }`

- [ ] **Step 1: آزمون شکست‌خورده**

```ts
it("offers 40 nouns with distinct emoji and 40 adjectives", () => {
  expect(new Set(PROFILE_NOUNS.map((n) => n.emoji)).size).toBe(40);
  expect(new Set(PROFILE_ADJECTIVES).size).toBe(40);
});
it("builds noun + adjective + two Persian digits", () => {
  expect(randomIdentity(() => 0)).toEqual({ emoji: "🍉", name: "هندوانهٔ متفکر ۱۰" });
  expect(randomIdentity(() => 0.999999).name).toMatch(/ ۹۹$/);
});
it("only builds names that pass its own validation", () => {
  for (const { noun } of PROFILE_NOUNS) for (const adjective of PROFILE_ADJECTIVES)
    expect(validateName(`${noun} ${adjective} ۲۷`)).toEqual({ ok: true, name: `${noun} ${adjective} ۲۷` });
});
it("tidies spaces and keeps half-spaces, marks and Latin", () => {
  expect(validateName("  گربهٔ   خوش‌تیپ ")).toEqual({ ok: true, name: "گربهٔ خوش‌تیپ" });
  expect(validateName("Sara 12")).toEqual({ ok: true, name: "Sara 12" });
});
it.each(["", "   ", "ا", "\u200c\u200c\u200c", "\u202e\u200f"])("rejects too short %j", (raw) =>
  expect(validateName(raw)).toEqual({ ok: false, error: "نام باید دست‌کم ۲ نویسه باشد." }));
it("rejects more than 30 characters", () => {
  expect(validateName("ا".repeat(30)).ok).toBe(true);
  expect(validateName("ا".repeat(31))).toEqual({ ok: false, error: "نام باید حداکثر ۳۰ نویسه باشد." });
});
it.each(["a@b.com", "0912345", "علی ۰۹۱۲ ۳۴۵ ۶۷۸۹"])("rejects contact details %s", (raw) =>
  expect(validateName(raw)).toEqual({ ok: false, error: "برای حفظ حریم خصوصی، ایمیل یا شمارهٔ تلفن را به‌جای نام ننویسید." }));
```

- [ ] **Step 2:** `npx vitest run test/profileNames.test.ts` → FAIL (ماژول وجود ندارد).
- [ ] **Step 3: پیاده‌سازی.** فهرست‌ها کلمه‌به‌کلمه و به همان ترتیب بخش «فهرست نام‌ها»ی طرح (اول خوراکی‌ها، بعد جانوران). 🌶️ و 🐿️ با `\uFE0F` نوشته شوند، وگرنه سیاه‌وسفید دیده می‌شوند. در `validateName` ابتدا `\p{Cc}` به فاصله تبدیل و نویسه‌های جهت (`\u200E\u200F\u202A-\u202E\u2066-\u2069`) حذف، سپس فاصله‌ها جمع شوند. حداقل طول بدون `\u200c\u200d` شمرده شود. شمارش با `countPersianGraphemes` از `src/index`، رقم‌ها با `toAsciiDigits`/`toPersianDigits` از `app/persianNumbers.ts`. متن خامِ بلندتر از ۱۲۰ واحد هم «حداکثر ۳۰» می‌گیرد.
- [ ] **Step 4:** همان فرمان → PASS.
- [ ] **Step 5:** `git add app/profileNames.ts test/profileNames.test.ts && git commit -m "Add playful Persian profile names"`

---

### Task 2: پروفایل روی دستگاه

**Files:**
- Create: `app/profile.ts`
- Test: `test/profile.test.tsx` (jsdom)

**Interfaces:**
- Consumes: `randomIdentity`, `ProfileIdentity` (کار ۱)
- Produces:

```ts
export interface LocalProfile extends ProfileIdentity {
  readonly owner: string | null;
  readonly hidden: boolean;
  readonly editedAt: number;            // 0 = هنوز نام خودکار
  readonly dirty: boolean;              // ویرایش کاربر که هنوز به ابر نرفته
  readonly adopting: boolean;           // تازه به این مالک رسیده و با ابرش مقایسه نشده
  readonly cardSeen: boolean;
  readonly mergedFrom: readonly string[];
}
export const PROFILE_KEY = "persian-crossword-profile";
export function loadProfile(): LocalProfile;          // نبود یا خراب بود: می‌سازد و ذخیره می‌کند
export function saveProfile(profile: LocalProfile): void;
export function editProfile(edit: ProfileIdentity & { readonly hidden: boolean }): void;
export function markCardSeen(): void;
export function resetProfile(): void;
export function claimProfile(uid: string, previous: { readonly owner: string | null; readonly ownerAnonymous: boolean }): void;
export function useProfile(): LocalProfile;
```

`adopting` فقط روی دستگاه است و به ابر نمی‌رود؛ قاعدهٔ ۵ طرح بدون آن قابل تشخیص نیست.

- [ ] **Step 1: آزمون شکست‌خورده.** هر مورد یک `it`:

| نام آزمون | ادعا |
|---|---|
| keeps the first generated name | دو `loadProfile()` پشت‌سرهم `toBe` هم‌اند؛ `owner: null, editedAt: 0, dirty: false, adopting: false, cardSeen: false, hidden: false, mergedFrom: []` |
| replaces a corrupt record | مقدارهای `"{"`، `"{}"` و `'{"name":5}'` → نام غیرخالی، بدون خطا |
| still has a stable name when storage is blocked | `Storage.prototype.getItem/setItem` خطا می‌دهند → دو `loadProfile()` نام یکسان دارند |
| editing marks the profile dirty and answers the card | پس از `editProfile`: مقدارهای تازه، `editedAt > 0`, `dirty: true`, `cardSeen: true`, `adopting: false` |
| answering the card is not an edit | پس از `markCardSeen`: `cardSeen: true, dirty: false, editedAt: 0` |
| claims an unowned profile | `claimProfile("u1", { owner: null, … })` → همان نام، `owner: "u1", adopting: true` |
| carries a guest into an account | مالک `g1` با `mergedFrom: ["g0"]`؛ `claimProfile("u1", { owner: "g1", ownerAnonymous: true })` → همان نام و `hidden`، `mergedFrom: ["g0","g1"]`, `adopting: true` |
| records the guest even if the profile was unowned | `owner: null` و previous مهمان `g1` → `mergedFrom: ["g1"]` |
| never carries another real account's profile | previous واقعی `u0` → نام تازه (با `vi.spyOn(Math,"random")`)، `mergedFrom: []`, `hidden: false, cardSeen: false, owner: "u1"` |
| claiming again changes nothing | مالک همان uid → همان مرجع |
| re-renders on every change | مؤلفه‌ای با `useProfile()` پس از `act(() => editProfile(…))` نام تازه را نشان می‌دهد |

- [ ] **Step 2:** `npx vitest run test/profile.test.tsx` → FAIL.
- [ ] **Step 3: پیاده‌سازی.** نسخهٔ خوانده‌شده در متغیر ماژول با رشتهٔ خامش نگه داشته شود تا مرجع ثابت بماند (لازمهٔ `useSyncExternalStore`)؛ همان متغیر پشتیبان حافظهٔ مسدود است. `useProfile` به رویداد `storage` هم گوش دهد تا زبانه‌های دیگر به‌روز شوند. `mergedFrom` یکتا است و هرگز شامل خود `uid` نیست.
- [ ] **Step 4:** همان فرمان → PASS.
- [ ] **Step 5:** `git add app/profile.ts test/profile.test.tsx && git commit -m "Keep a player profile on the device"`

---

### Task 3: همگام‌سازی پروفایل با حساب

**Files:**
- Create: `app/cloudProfile.ts`
- Modify: `app/cloudProgress.ts` (`claimDevice`)، `app/AuthContext.tsx` (`syncNow`, `signOut`)
- Test: `test/cloudProfile.test.ts` (تازه)، `test/cloudProgress.test.tsx`

**Interfaces:**
- Consumes: همهٔ کار ۲
- Produces:
  - `type CloudProfile = Pick<LocalProfile, "name" | "emoji" | "hidden" | "editedAt" | "cardSeen" | "mergedFrom">`
  - `mergeProfile(local: LocalProfile, cloud: CloudProfile | null): CloudProfile`
  - `syncProfile(uid: string): Promise<void>` (در شکست reject می‌شود)

- [ ] **Step 1: آزمون‌های `mergeProfile` و `syncProfile`.** Firestore درون‌حافظه‌ای `test/cloudProgress.test.tsx` را به همان شکل کوتاه‌شده به کار ببرید (`doc`, `getDoc`, `runTransaction`).

| نام آزمون | ادعا |
|---|---|
| uploads the device name when the account has none | سند ساخته می‌شود، `schema: 1`، بدون `owner/dirty/adopting` |
| adopts the account's name | ابر جایگزین نام دستگاه می‌شود؛ `writes === 0` |
| sends a newer edit | `dirty`, `editedAt: 20` در برابر ابر ۱۰ → ابر نام دستگاه را می‌گیرد، `dirty: false` |
| keeps a newer cloud edit | `dirty`, `editedAt: 5` در برابر ۱۰ → نام ابر |
| a guest's edit never beats an account's name | `adopting: true, dirty: true, editedAt: 99` در برابر ۱۰ → نام ابر |
| a guest's hidden choice survives | `adopting: true, hidden: true`، ابر `false` → هر دو `true` |
| a later unhide on another device wins | `adopting: false, hidden: true`، ابر تازه‌تر `false` → `false` |
| card answers and merged guests are united | `cardSeen` با OR؛ `["a","b"]` و `["b","c"]` → `["a","b","c"]` در هر دو طرف |
| repeats cost one read and no write | دومین `syncProfile` → `reads === 1, writes === 0` |
| replaces a malformed cloud profile | `{ name: 5 }` → پروفایل دستگاه نوشته می‌شود |
| keeps an edit made during the sync | هنگام توقف تراکنش `editProfile` صدا زده می‌شود → نام تازه می‌ماند و `dirty: true`؛ همگام‌سازی بعدی آن را می‌فرستد |
| leaves another owner's profile alone | هنگام توقف، مالک عوض می‌شود → پروفایل دستگاه تغییر نمی‌کند |

- [ ] **Step 2:** `npx vitest run test/cloudProfile.test.ts` → FAIL.
- [ ] **Step 3: پیاده‌سازی `app/cloudProfile.ts`.** یک `getDoc`؛ فقط اگر حاصل ادغام با ابر فرق دارد، تراکنشی که دوباره می‌خواند و ادغام می‌کند. پس از پایان، اگر `loadProfile()` دیگر همان شیء آغازین نیست، دستگاه دست نمی‌خورد؛ وگرنه حاصل با `dirty: false, adopting: false` ذخیره می‌شود. مبنا وقتی دستگاه است که `dirty && !adopting && local.editedAt > cloud.editedAt`.
- [ ] **Step 4:** همان فرمان → PASS.
- [ ] **Step 5: آزمون اتصال در `test/cloudProgress.test.tsx`** (`resetProfile()` در `beforeEach`):
  - در `device ownership`: `claimDevice("uid1", false)` با آینهٔ مهمان `g1` → `loadProfile()` برابر `{ owner: "uid1", mergedFrom: ["g1"] }`.
  - همان‌جا: عضو قدیمی که `mirror.owner === "uid1"` ولی پروفایلش بی‌مالک است → `owner: "uid1"`.
  - در `sign-out`: پس از خروج حساب واقعی، پروفایل `owner: null` و نام تازه دارد.
  - در `sign-out`: ویرایش نام ارسال‌نشده و صفر جدول ارسال‌نشده → `confirm` با متنی شامل «تغییر نام شما هنوز در فضای ابری ذخیره نشده است» و لغو، کاربر را نگه می‌دارد.
  - خطای خواندن `meta/profile` (فقط همان مسیر در mock) → وضعیت همگام‌سازی همچنان `synced`.
- [ ] **Step 6: پیاده‌سازی.** خط اول `claimDevice` پس از خواندن آینه و پیش از بازگشت زودهنگام: `claimProfile(uid, mirror)`. در `AuthContext`، `syncNow` همراه `syncProgress` تابع `syncProfile(uid)` را با خطای فروخورده اجرا می‌کند و منتظر هر دو می‌ماند. `signOut` حساب واقعی، هنگام آنلاین‌بودن، نام `dirty` را هم می‌فرستد؛ هشدار یک `confirm` است که هر کدام از دو مورد ارسال‌نشده را نام می‌برد (متن فعلی جدول‌ها حفظ شود)؛ کنار `clearLocalProgress()` تابع `resetProfile()` می‌آید.
- [ ] **Step 7:** `npx vitest run test/cloudProfile.test.ts test/cloudProgress.test.tsx` → PASS.
- [ ] **Step 8:** `git add app test && git commit -m "Sync player profiles with the account"`

---

### Task 4: مهمان خودکار و امن

**Files:**
- Create: `app/guestSession.ts`
- Modify: `app/progress.ts`، `app/AuthContext.tsx` (`run`, `onAuthStateChanged`)، `app/components/ClueAiDialog.tsx`، `app/components/AuthButton.tsx` (پنجرهٔ ورود)
- Test: `test/guestSession.test.tsx` (تازه)، `test/cloudProgress.test.tsx`، `test/clueAiDialog.test.tsx`، `test/authButton.test.tsx`

**Interfaces:**
- Produces:
  - `app/progress.ts`: `hasStartedPuzzle(): boolean` (دست‌کم یک مدخل آینه با `status !== "new"`)
  - `canBeGuest(): boolean` → `owner === null || ownerAnonymous` در آینه
  - `ensureGuest(): Promise<boolean>` → `true` یعنی کاربری وارد است؛ هرگز reject نمی‌شود
  - `holdGuest(): () => void` → تا آزادشدن، تلاش تازه‌ای آغاز نمی‌شود؛ آزادسازی دوباره بی‌اثر است
  - `useGuestPending(): boolean`

- [ ] **Step 1: آزمون `guestSession`:**

| نام آزمون | ادعا |
|---|---|
| signs a new player in once | دو `ensureGuest()` هم‌زمان → یک `signInAnonymously`، هر دو `true` |
| keeps an existing session | `currentUser` موجود → `true` بدون فراخوانی |
| never replaces an ended real session | آینهٔ `{ owner: "u1", ownerAnonymous: false }` → `false` بدون فراخوانی |
| waits while a sign-in dialog holds it | با `holdGuest()` → `false`؛ پس از آزادسازی → فراخوانی می‌شود |
| checks the hold again after the saved session loads | `holdGuest()` هنگام انتظار `authStateReady` → بدون فراخوانی |
| retries after a failure | بار اول reject → `false`؛ بار دوم `true` |
| reports a pending attempt | `useGuestPending()` در طول تلاش `true` و بعد `false` |

- [ ] **Step 2:** `npx vitest run test/guestSession.test.tsx` → FAIL. سپس `app/guestSession.ts` و `hasStartedPuzzle` را بنویسید → PASS.
- [ ] **Step 3: آزمون `AuthContext`** در `test/cloudProgress.test.tsx` (به mock احراز هویت `signInAnonymously`, `authStateReady`, `currentUser` اضافه شود):
  - بدون کاربر و بدون جدول شروع‌شده: `signInAnonymously` صدا زده نمی‌شود.
  - بدون کاربر و با یک جدول شروع‌شده: هنگام `listener(null)` یک بار؛ پس از شکست، رویداد `online` دوباره تلاش می‌کند.
  - نشست حساب واقعی خودبه‌خود تمام شده (`listener(null)` با آینهٔ واقعی و حروف): بدون فراخوانی، و `loadProgress("p1").cells` دست‌نخورده.
  - مهمان تازه: `progressReady` پس از `listener({ uid: "g1", isAnonymous: true })` بی‌درنگ `true` است، حتی آفلاین.
- [ ] **Step 4: پیاده‌سازی `AuthContext`.** `run` بدون کاربر: اگر `hasStartedPuzzle()`، `void ensureGuest()` و پایان. `onAuthStateChanged` در حالت null هم `syncNow()` را صدا می‌زند. پیش از `claimDevice` ثبت شود که آینه مال همین uid بوده یا نه؛ مهمانِ ناشناخته برای دستگاه، `progressReady` را `true` نگه می‌دارد تا کارت صفحهٔ اصلی چشمک نزند.
- [ ] **Step 5: آزمون `ClueAiDialog`:** آینهٔ حساب واقعی بدون کاربر → `signInAnonymously` صدا زده نمی‌شود، متن «نشست حساب شما تمام شده است. لطفاً دوباره وارد شوید.» و دکمهٔ «ورود» (`AuthButton allowGuestUpgrade`) دیده می‌شود و حروف می‌مانند. آزمون‌های موجود بی‌تغییر بگذرند.
- [ ] **Step 6: پیاده‌سازی:** `ClueAiDialog` به‌جای `signInAnonymously` از `ensureGuest()` استفاده می‌کند؛ شکست عادی همان `AI_GENERIC_ERROR` است.
- [ ] **Step 7: آزمون پنجرهٔ ورود** در `test/authButton.test.tsx`:
  - با تلاش مهمانِ معلق، «ورود با گوگل» و «ورود با ایمیل» غیرفعال‌اند و `role="status"` متن «لطفاً صبر کنید…» دارد؛ پس از پایان فعال می‌شوند.
  - با `signInWithPopup` معلق، `unmount()` کنید: `ensureGuest()` همچنان `false` است؛ پس از پایان popup آزاد می‌شود.
  - آینهٔ حساب واقعی بدون کاربر، و همچنین کاربر مهمان: «ادامه به‌عنوان مهمان» دیده نمی‌شود.
- [ ] **Step 8: پیاده‌سازی:** پنجرهٔ باز یک `holdGuest` دارد و `runAuth` هم جداگانه یکی می‌گیرد و در `finally` آزاد می‌کند. `disabled` برابر `busy || guestPending`.
- [ ] **Step 9:** `npx vitest run test/guestSession.test.tsx test/cloudProgress.test.tsx test/clueAiDialog.test.tsx test/authButton.test.tsx` → PASS.
- [ ] **Step 10:** `git add app test && git commit -m "Create guest accounts in the background without risking progress"`

---

### Task 5: ویرایش نام و منوی کاربر

**Files:**
- Create: `app/components/ProfileDialog.tsx`
- Modify: `app/components/AuthButton.tsx`، `app/styles.css` (کنار `.auth-avatar` و `.auth-modal`)
- Test: `test/profileDialog.test.tsx` (تازه)، `test/authButton.test.tsx`

**Interfaces:**
- Consumes: `useProfile`, `editProfile`, `randomIdentity`, `PROFILE_NOUNS`, `validateName`, `useAuth().syncNow`
- Produces: `ProfileDialog({ onClose }: { readonly onClose: () => void })`

- [ ] **Step 1: آزمون `ProfileDialog`** (`role="dialog"`، نام «نام شما»):
  - نام و شکلک فعلی دیده می‌شوند؛ تایپ نام + «ذخیره» → `loadProfile()` نام تازه با شکلک قبلی، `syncNow` یک بار، `onClose` یک بار.
  - «یک نام دیگر» نام و شکلک پیش‌نویس را عوض می‌کند، ولی تا «ذخیره» چیزی ذخیره نمی‌شود.
  - انتخاب شکلک (`role="radio"`، نام دسترس‌پذیر همان `noun`) متن را عوض نمی‌کند.
  - «مرا در فهرست‌های عمومی نشان نده» → `hidden: true`.
  - `a@b.com` + «ذخیره» → `role="alert"` با پیام `validateName`، پنجره باز، بدون ذخیره.
  - «انصراف» و Escape چیزی ذخیره نمی‌کنند و `onClose` را صدا می‌زنند.
- [ ] **Step 2:** `npx vitest run test/profileDialog.test.tsx` → FAIL.
- [ ] **Step 3: پیاده‌سازی** با `createPortal` و کلاس‌های `auth-modal*`. راهنما: «نام و نام خانوادگی یا شمارهٔ تلفن ننویسید.» شکلک‌ها در شبکه‌ای با خانه‌های دست‌کم ۴۴ پیکسل و اسکرول داخلی. → PASS.
- [ ] **Step 4: آزمون منو.** در آزمون‌های موجود، نام «حساب کاربری: …» از پروفایلی می‌آید که با `saveProfile` در `beforeEach` نوشته شده: `پنگوئن خوش‌تیپ ۴۱`، 🐧. موارد تازه:
  - کاربر گوگل با `displayName` و ایمیل: `<strong>` نام پروفایل است، `displayName` دیده نمی‌شود، ایمیل در منو هست.
  - هیچ `img` با `dicebear` در سند نیست؛ آواتار 🐧 است.
  - بدون کاربر: هم «حساب کاربری: …» و هم «ورود» هست؛ منو «بدون حساب» و آمار دارد، ولی «خروج از حساب» و مصرف هوشواره ندارد.
  - مهمان: «خروج از حساب» نیست، «ورود یا ساخت حساب» هست و پنجرهٔ ورود را باز می‌کند. دکمهٔ «ساخت حساب» کنار متن ۱۰۰ پرسش می‌ماند.
  - دکمهٔ «ویرایش نام» پنجرهٔ «نام شما» را باز می‌کند.
- [ ] **Step 5: پیاده‌سازی.** `UserMenu` کاربر null را می‌پذیرد. `AuthButton` بدون کاربر، `UserMenu` و دکمه/پنجرهٔ ورود را با هم می‌دهد؛ رفتار `allowGuestUpgrade` عوض نمی‌شود. آواتار `<span className="auth-avatar" aria-hidden="true">` است. به متن پنجرهٔ ورود اضافه شود: «بدون حساب هم پیشرفت شما ذخیره می‌شود، اما با پاک‌کردن برنامه یا تعویض دستگاه از دست می‌رود.»
- [ ] **Step 6:** `npx vitest run test/profileDialog.test.tsx test/authButton.test.tsx test/app.test.tsx test/supportPages.test.tsx` → PASS.
- [ ] **Step 7:** `git add app test && git commit -m "Show and edit the player name in the account menu"`

---

### Task 6: کارت یک‌بارهٔ صفحهٔ اصلی

**Files:**
- Create: `app/components/ProfileCard.tsx`
- Modify: `app/pages/HomePage.tsx`، `app/styles.css` (کنار `.app-promo`)، `app/whatsNew.ts`
- Test: `test/profileCard.test.tsx` (تازه؛ `HomePage` با mockهای `test/appPromo.test.tsx`)

**Interfaces:**
- Consumes: `useProfile`, `markCardSeen`, `hasStartedPuzzle`, `ProfileDialog`, `useAuth().progressReady/syncNow`
- Produces: `ProfileCard({ profile, onAccept, onEdit })`

- [ ] **Step 1: آزمون** (ناحیه با `aria-label` «نام شما در جدول انار»):
  - یک جدول شروع‌شده، `progressReady: true`, `cardSeen: false` → کارت با نام و 🐧؛ کارت معرفی اندروید نیست.
  - بدون جدول، یا فقط مدخل `new`، یا `progressReady: false`، یا `cardSeen: true` → کارت نیست.
  - «خوب است» → کارت می‌رود، `cardSeen: true`, `dirty: false`, `syncNow` یک بار، و کارت معرفی اندروید برمی‌گردد.
  - «عوضش می‌کنم» → کارت می‌رود و پنجرهٔ «نام شما» باز می‌ماند؛ با «انصراف» نام قبلی می‌ماند و کارت برنمی‌گردد.
- [ ] **Step 2:** `npx vitest run test/profileCard.test.tsx` → FAIL.
- [ ] **Step 3: پیاده‌سازی.** وضعیت پنجره در `HomePage` است، نه در کارت. متن کارت: «نام شما در جدول انار:»، نام، «بعداً در فهرست بازیکنان با این نام دیده می‌شوید.»
- [ ] **Step 4: خبر تازه** در ابتدای `WHATS_NEW`:

```ts
{
  date: "2026-12-23", // هنگام انتشار، تاریخ همان روز
  title: "هر بازیکن یک نام دارد",
  body:
    "از این پس هر بازیکن یک نام و شکلک بامزه دارد، حتی بدون ساخت حساب. " +
    "برای عوض‌کردن آن، روی شکلک بالای صفحه و بعد «ویرایش نام» بزنید.",
},
```

- [ ] **Step 5:** `npx vitest run test/profileCard.test.tsx test/appPromo.test.tsx test/whatsNew.test.tsx` → PASS.
- [ ] **Step 6:** `git add app test && git commit -m "Introduce the player name once on the home page"`

---

### Task 7: نام پروفایل در پنل مدیریت

**Files:**
- Modify: `functions/src/stats.ts`، `functions/src/index.ts` (`adminStats`)، `app/admin/StatsSection.tsx` (`UserTable`)
- Test: `functions/src/stats.test.ts`، `test/statsSection.test.tsx` (تازه؛ پاسخ `adminStats` mock می‌شود)

**Interfaces:**
- Produces: `StatsUserInput.nickname?: string | undefined`، `UserRow.nickname: string` (نبود → `""`)

- [ ] **Step 1: آزمون.** در `stats.test.ts` کاربر `b` با `nickname: "پنگوئن خوش‌تیپ ۴۱"` → ردیفش همان را دارد و ردیف `a` مقدار `""`. در `statsSection.test.tsx`: ردیف با `nickname` آن را نشان می‌دهد و با جستجوی «پنگوئن» پیدا می‌شود؛ ردیف بدون فیلد `nickname` (تابع قدیمی) همان نام/«مهمان» قبلی را دارد.
- [ ] **Step 2:** `npm --prefix functions test` و `npx vitest run test/statsSection.test.tsx` هم‌زمان → FAIL.
- [ ] **Step 3: پیاده‌سازی.** نام از همان پیمایش `boards.docs` برای سندهای با شناسهٔ `profile` خوانده می‌شود، فقط اگر رشته باشد و تا ۶۰ نویسه؛ خواندن تازه‌ای اضافه نمی‌شود. در جدول، نام پروفایل اول و نام گوگل، اگر هست، در `bdi.stats-email` زیر آن می‌آید.
- [ ] **Step 4:** هر دو فرمان و `npm --prefix functions run build` → PASS.
- [ ] **Step 5:** `git add functions/src app/admin test && git commit -m "Show player names in admin stats"`

---

### Task 8: حریم خصوصی، مستندات و بررسی نهایی

**Files:**
- Modify: `public/privacy.html`، `CLAUDE.md` (بخش Firebase)

- [ ] **Step 1: حریم خصوصی.** تاریخ هر دو زبان ۲۳ دسامبر ۲۰۲۶. جملهٔ «اگر وارد نشوید، پیشرفت شما فقط به‌صورت محلی…» و معادل انگلیسی‌اش (تا پیش از جملهٔ «تماس با ما») با این جایگزین شود:

> اگر وارد نشوید، با شروع اولین جدول یک حساب مهمان ناشناس برای شما ساخته می‌شود و پیشرفت شما، یک نام مستعار و یک شکلک در Firebase ذخیره می‌شود. تا پیش از اتصال به اینترنت، این اطلاعات فقط روی دستگاه شماست. نام مستعار خودکار انتخاب می‌شود و می‌توانید آن را عوض کنید؛ نام گوگل یا ایمیل شما به‌جای آن استفاده نمی‌شود. در آینده ممکن است نام مستعار و جدول‌های حل‌شدهٔ شما در فهرست بازیکنان دیده شود. با گزینهٔ «مرا در فهرست‌های عمومی نشان نده» می‌توانید از آن خارج شوید.

> If you do not sign in, an anonymous guest account is created when you start your first puzzle, and your progress, a nickname and an emoji are stored in Firebase. Until you are online, this information stays on your device. The nickname is chosen automatically and you can change it; your Google name or email is never used for it. In the future, your nickname and solved puzzles may appear in player lists. You can opt out with the “don't show me in public lists” option.

- [ ] **Step 2: `CLAUDE.md`.** یک بند زیر Progress sync: محل پروفایل در دستگاه و ابر، نقش `mergedFrom`، و اینکه حساب مهمان فقط از `app/guestSession.ts` ساخته می‌شود چون `claimDevice` می‌تواند حروف حساب واقعی را پاک کند.
- [ ] **Step 3: بررسی کامل، هم‌زمان:**

```bash
npm run typecheck & npm --prefix functions test & npx vitest run --pool=threads --shard=1/2 & npx vitest run --pool=threads --shard=2/2 & wait
npm run build
```

انتظار: همه بدون خطا. خروجی هر فرمان را جدا بررسی کنید؛ `wait` شکست را پنهان می‌کند. پیش از این کار ۳۹۳ آزمون برنامه و ۵۸ آزمون Functions می‌گذشتند.
- [ ] **Step 4: بررسی در مرورگر** با `npm run dev` با `VITE_FUNCTIONS_EMULATOR=1` و `npx firebase-tools emulators:start --only firestore,auth,storage`، نه پایگاه واقعی. شبیه‌ساز خالی است؛ اول چند جدول با `puzzles:upload` و متغیرهای شبیه‌ساز (نه `GOOGLE_APPLICATION_CREDENTIALS`) در آن بگذارید:
  1. کاربر تازه: اولین حرف → حساب مهمان؛ برگشت به خانه → کارت؛ تغییر نام؛ بارگذاری دوباره → نام می‌ماند.
  2. آفلاین از ابتدا: نام و ویرایش کار می‌کند؛ پس از آنلاین‌شدن سند `meta/profile` ساخته می‌شود.
  3. مهمان → حساب ایمیلی تازه: نام و حروف می‌مانند و `mergedFrom` ثبت می‌شود.
  4. عرض‌های ۳۲۰، ۳۷۵ و دسکتاپ: سربرگ با «چه خبر؟»، آواتار و «ورود» بیرون نزند؛ کنسول بدون خطا.
- [ ] **Step 5:** `git add public/privacy.html CLAUDE.md && git commit -m "Document player profiles and update the privacy policy"`

## پیش از انتشار (با مالک)

انجام این‌ها بخشی از اجرای برنامه نیست و جداگانه تأیید می‌خواهد:
- `adminStats` پیش یا پس از نسخهٔ وب منتشر شود؛ هر دو ترتیب کار می‌کند.
- کنسول Firebase: ورود Anonymous روشن، پاک‌سازی خودکار مهمان‌ها خاموش، و سقف ساخت حساب از یک IP بررسی شود.
- Google Play: Data safety و حذف حساب.
- آزمایش روی یک گوشی اندروید قدیمی: شکلک‌ها و اولین اجرای آفلاین.
