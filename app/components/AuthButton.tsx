import { useEffect, useMemo, useRef, useState, type FormEvent, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import {
  createUserWithEmailAndPassword,
  GoogleAuthProvider,
  sendPasswordResetEmail,
  signInAnonymously,
  signInWithCredential,
  signInWithEmailAndPassword,
  signInWithPopup,
} from "firebase/auth";
import { Capacitor } from "@capacitor/core";
import { FirebaseAuthentication } from "@capacitor-firebase/authentication";
import { ChevronDown, CloudCheck, LogOut, Mail, MessageCircleQuestion, MonitorSmartphone, PencilLine, ShieldCheck } from "lucide-react";
import { auth } from "../firebase";
import { useAuth, type SyncStatus } from "../AuthContext";
import { useProfile } from "../profile";
import { listPuzzles } from "../puzzleLibrary";
import { loadGeminiKey, loadKeyboardMode, loadMirror, saveGeminiKey, saveKeyboardMode, type KeyboardMode } from "../progress";
import { levelRank, puzzleStatus } from "../puzzleListQuery";
import { FREE_AI_LIMITS, freeAiUsageText, loadFreeAiUsed } from "../gemini";
import { needsGoogleRedirect, startGoogleRedirect } from "../googleRedirect";
import { canBeGuest, holdGuest, useGuestPending } from "../guestSession";
import { isRealUser, subscribeOwnThreads } from "../support/supportApi";
import { Emoji } from "./Emoji";
import { ProfileDialog } from "./ProfileDialog";

type EmailMode = "signin" | "signup" | "reset";
type UserMenuTab = "activity" | "settings";

const KEYBOARD_OPTIONS: readonly { readonly mode: KeyboardMode; readonly label: string; readonly note: string }[] = [
  { mode: "tray", label: "حرف‌های پاسخ", note: "حرف‌های هر پاسخ با سه حرف اضافه" },
  { mode: "full", label: "صفحه‌کلید کامل", note: "همهٔ حرف‌های الفبا؛ سخت‌تر" },
];

const NO_DIFFICULTY = "بدون سطح";
const fa = (n: number) => n.toLocaleString("fa-IR");

interface DifficultyStats {
  readonly label: string;
  readonly solved: number;
  readonly inProgress: number;
  readonly untouched: number;
  readonly total: number;
}

function GoogleIcon({ size = 16 }: { size?: number }) {
  return (
    <svg viewBox="0 0 48 48" width={size} height={size} aria-hidden="true">
      <path fill="#4285f4" d="M45.1 24.5c0-1.6-.1-2.8-.4-4H24v7.3h12.1c-.2 2-1.6 5-4.5 7l-.1.3 6.5 5 .5.1c4.1-3.8 6.6-9.4 6.6-15.7Z" />
      <path fill="#34a853" d="M24 46c5.9 0 10.9-2 14.5-5.3l-6.9-5.3c-1.8 1.3-4.3 2.2-7.6 2.2-5.8 0-10.7-3.8-12.5-9l-.3.1-6.7 5.2-.1.3C8 41.3 15.4 46 24 46Z" />
      <path fill="#fbbc05" d="M11.5 28.6a13.6 13.6 0 0 1 0-9.2l-.1-.3-6.8-5.3-.2.1a22 22 0 0 0 0 20l7.1-5.3Z" />
      <path fill="#ea4335" d="M24 9.5c4.1 0 6.9 1.8 8.5 3.3l6.2-6C34.9 3.3 29.9 1 24 1 15.4 1 8 5.7 4.4 12.6l7.1 5.5C13.3 13 18.2 9.5 24 9.5Z" />
    </svg>
  );
}

// The fruit of assets/favicon.svg without its red square.
function PomegranateArt() {
  return (
    <svg className="auth-login-art" viewBox="30 10 196 240" fill="currentColor" aria-hidden="true">
      <path d="M104,62 L96,18 L115,38 L128,12 L141,38 L160,18 L152,62 Z" />
      <path fillRule="evenodd" d="M128,52 A96,96 0 1 1 127.99,52 Z M86,98 H114 A8,8 0 0 1 122,106 V134 A8,8 0 0 1 114,142 H86 A8,8 0 0 1 78,134 V106 A8,8 0 0 1 86,98 Z M86,154 H114 A8,8 0 0 1 122,162 V190 A8,8 0 0 1 114,198 H86 A8,8 0 0 1 78,190 V162 A8,8 0 0 1 86,154 Z M142,154 H170 A8,8 0 0 1 178,162 V190 A8,8 0 0 1 170,198 H142 A8,8 0 0 1 134,190 V162 A8,8 0 0 1 142,154 Z" />
    </svg>
  );
}

function computeDifficultyStats(): readonly DifficultyStats[] {
  const byLabel = new Map<string, { solved: number; inProgress: number; untouched: number }>();
  const entries = loadMirror().entries;
  for (const puzzle of listPuzzles()) {
    const label = puzzle.difficulty?.trim() || NO_DIFFICULTY;
    const row = byLabel.get(label) ?? { solved: 0, inProgress: 0, untouched: 0 };
    const status = puzzleStatus(entries[puzzle.id]);
    if (status === "done") row.solved++;
    else if (status === "progress") row.inProgress++;
    else row.untouched++;
    byLabel.set(label, row);
  }
  return [...byLabel].sort(([a], [b]) => levelRank(a) - levelRank(b)).map(([label, row]) => ({
    label,
    ...row,
    total: row.solved + row.inProgress + row.untouched,
  }));
}

function syncStatusText({ kind, unsent }: SyncStatus): string {
  const queued = unsent > 0 ? `${fa(unsent)} جدول هنوز در فضای ابری ذخیره نشده است.` : "";
  if (kind === "offline") return `اتصال به اینترنت برقرار نیست؛ اگر در ایران هستید، ممکن است به فیلترشکن نیاز داشته باشید. ${queued || "پیشرفت شما روی همین دستگاه ذخیره است."}`;
  if (kind === "error") return `ذخیره در فضای ابری انجام نشد. ${queued}`;
  if (kind === "pending") return queued;
  return "همهٔ پیشرفت‌ها در فضای ابری ذخیره شده است.";
}

// Everyone has one: before the first connection the player has a name but no account yet.
export function UserMenu() {
  const { name, emoji } = useProfile();
  const [editingName, setEditingName] = useState(false);
  const { user, loading, isAdmin, signOut, deleteAccount, syncVersion, syncStatus, syncNow } = useAuth();
  // Until the saved session is restored, the device's own record keeps a real account from looking like a guest.
  const guest = loading ? canBeGuest() : !isRealUser(user);
  const [open, setOpen] = useState(false);
  const [activeTab, setActiveTab] = useState<UserMenuTab>("activity");
  const [signingOut, setSigningOut] = useState(false);
  const [deletion, setDeletion] = useState<"running" | "failed" | "done" | null>(null);
  const [savedGeminiKey, setSavedGeminiKey] = useState(loadGeminiKey);
  const [geminiKey, setGeminiKey] = useState(savedGeminiKey);
  const [keyboardMode, setKeyboardMode] = useState(loadKeyboardMode);
  const [keyNotice, setKeyNotice] = useState<string | null>(null);
  const activityTabRef = useRef<HTMLButtonElement>(null);
  const settingsTabRef = useRef<HTMLButtonElement>(null);
  const [aiUsed, setAiUsed] = useState<number | null>(null);
  const [supportUnread, setSupportUnread] = useState<{ uid: string; count: number } | null>(null);
  const supportUid = isRealUser(user) ? user!.uid : null;
  const unread = supportUnread?.uid === supportUid ? supportUnread.count : 0;

  useEffect(() => {
    if (!supportUid) return;
    return subscribeOwnThreads(supportUid,
      (threads) => setSupportUnread({ uid: supportUid, count: threads.reduce((sum, thread) => sum + thread.userUnread, 0) }),
      () => setSupportUnread(null));
  }, [supportUid]);

  // One read per menu open; the count only changes when the user asks the AI.
  useEffect(() => {
    if (!open || !user) return;
    let live = true;
    void loadFreeAiUsed(user.uid).then((used) => live && setAiUsed(used));
    return () => {
      live = false;
      setAiUsed(null);
    };
  }, [open, user]);

  // Scanning every puzzle isn't free — only do it while the menu is open.
  const stats = useMemo(() => (open ? computeDifficultyStats() : []), [open, syncVersion]);
  // Only problems that keep changes from reaching the cloud earn a dot on the avatar.
  const syncProblem = syncStatus.kind === "error" || (syncStatus.kind === "offline" && syncStatus.unsent > 0);

  async function handleSignOut() {
    setSigningOut(true);
    try {
      if (await signOut()) setOpen(false);
    } finally {
      setSigningOut(false);
    }
  }

  async function handleDeleteAccount() {
    if (!window.confirm("حساب، پیشرفت جدول‌ها، نام مستعار و پیام‌های پشتیبانی شما برای همیشه پاک می‌شود. این کار برگشت‌پذیر نیست. حساب حذف شود؟")) return;
    setDeletion("running");
    try {
      await deleteAccount();
      setDeletion("done");
    } catch {
      setDeletion("failed");
    }
  }

  function handleMenuToggle() {
    if (!open) {
      if (deletion !== "running") setDeletion(null);
      const storedKey = loadGeminiKey();
      setActiveTab("activity");
      setSavedGeminiKey(storedKey);
      setGeminiKey(storedKey);
      setKeyNotice(null);
    }
    setOpen(!open);
  }

  function handleSaveGeminiKey() {
    const key = geminiKey.trim();
    if (!key) return;
    saveGeminiKey(key);
    setGeminiKey(key);
    setSavedGeminiKey(key);
    setKeyNotice("کلید هوشواره ذخیره شد.");
  }

  function handleClearGeminiKey() {
    if (!window.confirm("کلید هوشواره از این دستگاه پاک شود؟")) return;
    saveGeminiKey("");
    setGeminiKey("");
    setSavedGeminiKey("");
    setKeyNotice("کلید هوشواره پاک شد.");
  }

  function handleTabKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const nextTab = activeTab === "activity" ? "settings" : "activity";
    event.preventDefault();
    setActiveTab(nextTab);
    (nextTab === "activity" ? activityTabRef : settingsTabRef).current?.focus();
  }

  const isGoogle = user?.providerData.some((p) => p.providerId === "google.com");
  const totals = stats.reduce(
    (acc, s) => ({
      solved: acc.solved + s.solved,
      inProgress: acc.inProgress + s.inProgress,
      untouched: acc.untouched + s.untouched,
      total: acc.total + s.total,
    }),
    { solved: 0, inProgress: 0, untouched: 0, total: 0 },
  );

  return (
    <div className="auth-user" onKeyDown={(e) => e.key === "Escape" && setOpen(false)}>
      <button
        type="button"
        className="auth-avatar-btn"
        onClick={handleMenuToggle}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`حساب کاربری: ${name}${guest ? "، مهمان" : ""}`}
      >
        <span className="auth-avatar" aria-hidden="true"><Emoji>{emoji}</Emoji></span>
        {guest ? <span>مهمان</span> : null}
        <ChevronDown size={16} strokeWidth={2.2} aria-hidden="true" />
        {syncProblem && <span className="auth-sync-dot" aria-hidden="true" />}
        {unread > 0 ? <span className="auth-support-badge" aria-label={`${fa(unread)} پیام خوانده‌نشده`}>{fa(unread)}</span> : null}
      </button>

      {open && (
        <>
          <div className="auth-menu-backdrop" onClick={() => setOpen(false)} />
          <div className="auth-menu" role="dialog" aria-label="حساب کاربری">
            <div className="auth-menu-head">
              <span className="auth-avatar auth-avatar-lg" aria-hidden="true"><Emoji>{emoji}</Emoji></span>
              <div className="auth-menu-identity">
                <strong>{name}</strong>
                {user?.email && <span className="auth-menu-email">{user.email}</span>}
                <span className="auth-menu-provider">
                  {isGoogle ? <GoogleIcon /> : null}
                  {!user ? (guest ? "بدون حساب" : null) : isGoogle ? "ورود با گوگل" : user.isAnonymous ? "حساب مهمان" : "ورود با ایمیل"}
                </span>
                <button
                  type="button"
                  className="auth-edit-name"
                  onClick={() => {
                    setOpen(false);
                    setEditingName(true);
                  }}
                >
                  <PencilLine size={16} aria-hidden="true" />
                  ویرایش نام
                </button>
              </div>
            </div>

            {guest ? <AuthButton label="ورود یا ساخت حساب" className="auth-signin-btn auth-primary-btn" /> : null}

            {syncStatus.kind !== "synced" ? (
              <p className={`auth-sync-status auth-sync-${syncStatus.kind}`} role="status">
                {syncStatusText(syncStatus)}
                {(syncStatus.kind === "error" || syncStatus.kind === "offline") && (
                  <button type="button" className="auth-sync-retry" onClick={() => void syncNow()}>
                    همین حالا تلاش کن
                  </button>
                )}
              </p>
            ) : null}

            <div className="auth-menu-tabs" role="tablist" aria-label="بخش حساب کاربری">
              <button
                ref={activityTabRef}
                id="auth-activity-tab"
                type="button"
                role="tab"
                aria-selected={activeTab === "activity"}
                aria-controls="auth-activity-panel"
                tabIndex={activeTab === "activity" ? 0 : -1}
                onClick={() => setActiveTab("activity")}
                onKeyDown={handleTabKeyDown}
              >
                فعالیت من
              </button>
              <button
                ref={settingsTabRef}
                id="auth-settings-tab"
                type="button"
                role="tab"
                aria-selected={activeTab === "settings"}
                aria-controls="auth-settings-panel"
                tabIndex={activeTab === "settings" ? 0 : -1}
                onClick={() => setActiveTab("settings")}
                onKeyDown={handleTabKeyDown}
              >
                تنظیمات حساب
              </button>
            </div>

            <div
              id="auth-activity-panel"
              className="auth-menu-panel"
              role="tabpanel"
              aria-labelledby="auth-activity-tab"
              hidden={activeTab !== "activity"}
            >
              <div className="auth-stat-summary" aria-label="خلاصهٔ فعالیت">
                <div><strong>{fa(totals.solved)}</strong><span>حل‌شده</span></div>
                <div><strong>{fa(totals.inProgress)}</strong><span>نیمه‌کاره</span></div>
                <div><strong>{fa(totals.untouched)}</strong><span>حل‌نشده</span></div>
              </div>

              <table className="auth-stats">
                <thead>
                  <tr>
                    <th>سطح</th>
                    <th>حل‌شده</th>
                    <th>نیمه‌کاره</th>
                    <th>حل‌نشده</th>
                  </tr>
                </thead>
                <tbody>
                  {stats.map((s) => (
                    <tr key={s.label}>
                      <th scope="row">{s.label}</th>
                      <td>{fa(s.solved)}</td>
                      <td>{fa(s.inProgress)}</td>
                      <td>{fa(s.untouched)}</td>
                    </tr>
                  ))}
                </tbody>
                <tfoot>
                  <tr>
                    <th scope="row">همه ({fa(totals.total)})</th>
                    <td>{fa(totals.solved)}</td>
                    <td>{fa(totals.inProgress)}</td>
                    <td>{fa(totals.untouched)}</td>
                  </tr>
                </tfoot>
              </table>

              {user?.isAnonymous ? (
                <p className="auth-account-upsell">
                  ساخت حساب = {fa(FREE_AI_LIMITS.account)} پرسش در روز{" "}
                  <AuthButton initialMode="signup" label="ساخت حساب" />
                </p>
              ) : null}

              <div className="auth-menu-links">
                {isRealUser(user) ? <a className="auth-menu-link" href="#/support" onClick={() => setOpen(false)}>
                  <span>گزارش‌ها و پیام‌های من</span>{unread > 0 ? <span className="auth-menu-count">{fa(unread)}</span> : null}
                </a> : null}
                {isAdmin ? (
                  <a className="auth-menu-link" href="#/admin" onClick={() => setOpen(false)}>
                    <ShieldCheck size={18} strokeWidth={2} aria-hidden="true" />
                    <span>پنل مدیریت</span>
                  </a>
                ) : null}
              </div>
            </div>

            <div
              id="auth-settings-panel"
              className="auth-menu-panel"
              role="tabpanel"
              aria-labelledby="auth-settings-tab"
              hidden={activeTab !== "settings"}
            >
              <fieldset className="auth-keyboard-section">
                <legend>صفحه‌کلید جدول</legend>
                {KEYBOARD_OPTIONS.map(({ mode, label, note }) => (
                  <label key={mode}>
                    <input
                      type="radio"
                      name="keyboard-mode"
                      checked={keyboardMode === mode}
                      onChange={() => {
                        saveKeyboardMode(mode);
                        setKeyboardMode(mode);
                      }}
                    />
                    <span>
                      <strong>{label}</strong>
                      <small>{note}</small>
                    </span>
                  </label>
                ))}
              </fieldset>

              <div className="auth-gemini-section">
                <label htmlFor="auth-gemini-key">کلید هوشواره (Gemini)</label>
                <input
                  id="auth-gemini-key"
                  type="password"
                  value={geminiKey}
                  onChange={(event) => {
                    setGeminiKey(event.target.value);
                    setKeyNotice(null);
                  }}
                  placeholder="کلید API خود را این‌جا وارد کنید"
                  dir="ltr"
                />
                <div className="auth-gemini-actions">
                  <button
                    type="button"
                    className="auth-btn auth-primary-btn"
                    onClick={handleSaveGeminiKey}
                    disabled={!geminiKey.trim() || geminiKey.trim() === savedGeminiKey}
                  >
                    ذخیره کلید
                  </button>
                  {savedGeminiKey ? (
                    <button type="button" className="auth-clear-key" onClick={handleClearGeminiKey}>
                      پاک کردن کلید
                    </button>
                  ) : null}
                </div>
                {keyNotice ? <p className="auth-key-notice" role="status">{keyNotice}</p> : null}
                {user && aiUsed !== null ? <p className="auth-gemini-usage">{freeAiUsageText(aiUsed, user.isAnonymous)}</p> : null}
                <p className="auth-gemini-hint">
                  برای استفادهٔ بیشتر از هوشواره، کلید رایگان خود را از{" "}
                  <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">Google AI Studio</a>{" "}
                  وارد کنید. کلید فقط در همین مرورگر ذخیره می‌شود.
                </p>
              </div>

              {user ? (
                <div className="auth-delete-section">
                  <button type="button" className="auth-clear-key" onClick={handleDeleteAccount} disabled={deletion === "running" || signingOut}>
                    {deletion === "running" ? "در حال حذف…" : "حذف حساب"}
                  </button>
                  <p className="auth-gemini-hint">
                    حساب و همهٔ اطلاعات آن برای همیشه پاک می‌شود.{" "}
                    <a href="https://blankuapp.github.io/PersianCrossword/delete-account.html" target="_blank" rel="noopener">چه چیزهایی پاک می‌شود؟</a>
                  </p>
                  {deletion === "failed" ? (
                    <p className="auth-error" role="alert">حذف حساب کامل نشد. اتصال اینترنت را بررسی کنید و دوباره تلاش کنید.</p>
                  ) : null}
                </div>
              ) : null}
              {deletion === "done" ? <div className="auth-delete-section"><p className="auth-key-notice" role="status">حساب و اطلاعات شما پاک شد.</p></div> : null}
            </div>

            {/* A guest account can't be signed back into, so a guest isn't offered a way out of it. */}
            {isRealUser(user) ? (
              <button
                type="button"
                className="auth-btn auth-signout-btn"
                onClick={handleSignOut}
                disabled={signingOut || deletion === "running"}
              >
                <LogOut size={16} strokeWidth={2} aria-hidden="true" />
                {signingOut ? "در حال ذخیره…" : "خروج از حساب"}
              </button>
            ) : null}
          </div>
        </>
      )}

      {editingName ? <ProfileDialog onClose={() => setEditingName(false)} /> : null}
    </div>
  );
}

interface AuthButtonProps {
  className?: string;
  initialMode?: EmailMode;
  label?: string;
}

const MODE_TEXT: Readonly<Record<EmailMode, { name: string; title: string; subtitle: string }>> = {
  signin: { name: "ورود", title: "خوش آمدید", subtitle: "با حساب، پیشرفت شما روی همهٔ دستگاه‌ها همراهتان است." },
  signup: { name: "ساخت حساب", title: "ساخت حساب", subtitle: "با حساب، پیشرفت شما روی همهٔ دستگاه‌ها همراهتان است." },
  reset: { name: "بازیابی رمز عبور", title: "بازیابی رمز عبور", subtitle: "پیوند ساختن رمز تازه را به ایمیل شما می‌فرستیم." },
};

const AUTH_ERRORS: Readonly<Record<string, string>> = {
  "auth/email-already-in-use": "این ایمیل قبلاً ثبت شده است.",
  "auth/invalid-credential": "ایمیل یا رمز عبور نادرست است.",
  "auth/invalid-email": "نشانی ایمیل معتبر نیست.",
  "auth/network-request-failed": "ارتباط با اینترنت برقرار نشد. اگر در ایران هستید، ممکن است برای اتصال به فیلترشکن نیاز داشته باشید.",
  "auth/popup-blocked": "مرورگر پنجرهٔ ورود را مسدود کرد.",
  "auth/popup-closed-by-user": "پنجرهٔ ورود پیش از پایان بسته شد.",
  "auth/too-many-requests": "تلاش‌های زیادی انجام شده است؛ کمی بعد دوباره امتحان کنید.",
  "auth/weak-password": "رمز عبور باید دست‌کم ۶ نویسه باشد.",
};

export function authErrorMessage(error: unknown): string {
  if (typeof error === "object" && error !== null && "code" in error) {
    const message = AUTH_ERRORS[String(error.code)];
    if (message) return message;
  }
  return error instanceof Error ? error.message : "ورود انجام نشد. دوباره امتحان کنید.";
}

// Shown until there is a real account. A guest account arriving in the background must not unmount
// it: that would throw away an open sign-in dialog and what was typed in it.
export function AuthButton(props: AuthButtonProps) {
  const { user } = useAuth();
  return isRealUser(user) ? null : <SignInButton {...props} />;
}

function SignInButton({ className, initialMode = "signin", label = "ورود" }: AuthButtonProps) {
  const { user } = useAuth();
  const [open, setOpen] = useState(false);
  const [mode, setMode] = useState<EmailMode>(initialMode);
  const [emailOpen, setEmailOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const isNative = Capacitor.isNativePlatform();
  const guestPending = useGuestPending();
  const waiting = busy || guestPending;

  // See guestSession.ts: a guest account must not turn up in the middle of a sign-in.
  useEffect(() => {
    if (!open) return;
    return holdGuest();
  }, [open]);

  function chooseMode(nextMode: EmailMode) {
    setMode(nextMode);
    setError(null);
    setNotice(null);
  }

  async function runAuth(action: () => Promise<unknown>, closeOnSuccess = true) {
    setBusy(true);
    setError(null);
    setNotice(null);
    // Held separately: the dialog can be closed while Google's window is still open.
    const release = holdGuest();
    try {
      await action();
      if (closeOnSuccess) setOpen(false);
      return true;
    } catch (authError) {
      setError(authErrorMessage(authError));
      return false;
    } finally {
      release();
      setBusy(false);
    }
  }

  async function handleGoogleSignIn() {
    if (!isNative && needsGoogleRedirect()) {
      startGoogleRedirect(); // finished by finishGoogleRedirect when the app loads again
      return;
    }
    await runAuth(async () => {
      if (!isNative) {
        await signInWithPopup(auth, new GoogleAuthProvider());
        return;
      }

      // Google's popup flow is blocked in embedded WebViews. Obtain a native ID token
      // and bridge it into the same Firebase JS Auth instance used by the web app.
      const result = await FirebaseAuthentication.signInWithGoogle({ skipNativeAuth: true });
      const idToken = result.credential?.idToken;
      if (!idToken) throw new Error("توکن ورود از گوگل دریافت نشد.");
      await signInWithCredential(auth, GoogleAuthProvider.credential(idToken));
    });
  }

  async function handleEmailSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mode === "reset") {
      const sent = await runAuth(() => sendPasswordResetEmail(auth, email), false);
      if (sent) setNotice("پیوند بازنشانی رمز عبور به ایمیل شما فرستاده شد.");
      return;
    }

    await runAuth(() =>
      mode === "signup"
        ? createUserWithEmailAndPassword(auth, email, password)
        : signInWithEmailAndPassword(auth, email, password),
    );
  }

  async function handleGuestSignIn() {
    await runAuth(() => signInAnonymously(auth));
  }

  return (
    <>
      <button
        type="button"
        className={`auth-btn${className ? ` ${className}` : ""}`}
        onClick={() => {
          chooseMode(initialMode);
          setEmailOpen(false);
          setOpen(true);
        }}
      >
        {label}
      </button>

      {open &&
        createPortal(
          <div className="auth-modal-backdrop" onClick={() => setOpen(false)}>
            <div
              className="auth-modal auth-login"
              role="dialog"
              aria-modal="true"
              aria-label={MODE_TEXT[mode].name}
              onClick={(event) => event.stopPropagation()}
            >
              <button
                type="button"
                className="auth-modal-close"
                onClick={() => setOpen(false)}
                aria-label="بستن"
                disabled={busy}
              >
                ✕
              </button>
              <header className="auth-login-head">
                <PomegranateArt />
                <h2>{MODE_TEXT[mode].title}</h2>
                <p>{MODE_TEXT[mode].subtitle}</p>
              </header>

              <div className="auth-login-body">
                {!emailOpen ? (
                  <ul className="auth-login-benefits">
                    <li><MonitorSmartphone size={22} aria-hidden="true" /><span>ادامهٔ حل روی هر دستگاه</span></li>
                    <li><CloudCheck size={22} aria-hidden="true" /><span>پیشرفت شما با تعویض گوشی گم نمی‌شود</span></li>
                    <li><MessageCircleQuestion size={22} aria-hidden="true" /><span>روزی {fa(FREE_AI_LIMITS.account)} پرسش رایگان از هوشواره</span></li>
                  </ul>
                ) : null}

                {mode !== "reset" ? (
                  <button
                    type="button"
                    className={`auth-btn auth-btn-block auth-google-btn${emailOpen ? "" : " auth-primary-btn"}`}
                    onClick={handleGoogleSignIn}
                    disabled={waiting}
                  >
                    <span className="auth-google-mark"><GoogleIcon size={18} /></span>
                    ورود با گوگل
                  </button>
                ) : null}

                {!emailOpen ? (
                  <button type="button" className="auth-btn auth-btn-block" onClick={() => setEmailOpen(true)} disabled={busy}>
                    <Mail size={20} aria-hidden="true" />
                    ورود یا ساخت حساب با ایمیل
                  </button>
                ) : (
                  <>
                    {mode !== "reset" ? <div className="auth-divider" aria-hidden="true"><span>یا با ایمیل</span></div> : null}

                    <form className="auth-form" onSubmit={handleEmailSubmit}>
                      <label htmlFor="auth-email">ایمیل</label>
                      <input
                        id="auth-email"
                        autoFocus
                        type="email"
                        autoComplete="email"
                        value={email}
                        onChange={(event) => setEmail(event.target.value)}
                        disabled={busy}
                        required
                      />

                      {mode !== "reset" && (
                        <>
                          <label htmlFor="auth-password">رمز عبور</label>
                          <input
                            id="auth-password"
                            type="password"
                            autoComplete={mode === "signup" ? "new-password" : "current-password"}
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                            disabled={busy}
                            minLength={6}
                            required
                          />
                        </>
                      )}

                      <button type="submit" className="auth-btn auth-btn-block auth-primary-btn" disabled={waiting}>
                        {busy
                          ? "لطفاً صبر کنید…"
                          : mode === "signup"
                            ? "ساخت حساب"
                            : mode === "reset"
                              ? "ارسال پیوند بازنشانی"
                              : "ورود با ایمیل"}
                      </button>
                    </form>
                  </>
                )}

                {guestPending && !busy ? <p className="auth-notice" role="status">لطفاً صبر کنید…</p> : null}
                {error && <p className="auth-error" role="alert">{error}</p>}
                {notice && <p className="auth-notice" role="status">{notice}</p>}

                {emailOpen ? (
                  <div className="auth-mode-actions">
                    {mode !== "signin" && (
                      <button type="button" onClick={() => chooseMode("signin")} disabled={busy}>ورود</button>
                    )}
                    {mode !== "signup" && (
                      <button type="button" onClick={() => chooseMode("signup")} disabled={busy}>ساخت حساب</button>
                    )}
                    {mode !== "reset" && (
                      <button type="button" onClick={() => chooseMode("reset")} disabled={busy}>
                        رمز را فراموش کرده‌ام
                      </button>
                    )}
                  </div>
                ) : null}

                {!user && canBeGuest() ? (
                  <button
                    type="button"
                    className="auth-btn auth-btn-block auth-guest-btn"
                    onClick={handleGuestSignIn}
                    disabled={waiting}
                  >
                    ادامه به‌عنوان مهمان
                  </button>
                ) : null}
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
