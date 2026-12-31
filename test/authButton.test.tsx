// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

interface MockUser {
  uid: string;
  isAnonymous: boolean;
  displayName: string | null;
  email: string | null;
  providerData: { providerId: string }[];
}

const authState = vi.hoisted(() => ({
  user: null as null | MockUser,
  loading: false,
  isAdmin: false,
  signOut: vi.fn(),
  deleteAccount: vi.fn(),
  syncNow: vi.fn(),
  syncStatus: { kind: "synced", unsent: 0 } as { kind: "synced" | "pending" | "offline" | "error"; unsent: number },
}));

const platform = vi.hoisted(() => ({ native: false }));

const firebaseMocks = vi.hoisted(() => ({
  createUser: vi.fn(),
  googleCredential: vi.fn(() => ({ providerId: "google.com" })),
  resetPassword: vi.fn(),
  signInAnonymously: vi.fn(),
  signInWithCredential: vi.fn(),
  signInWithEmail: vi.fn(),
  signInWithPopup: vi.fn(),
}));

const nativeAuthMocks = vi.hoisted(() => ({ signInWithGoogle: vi.fn() }));

vi.mock("../app/AuthContext", () => ({
  useAuth: () => ({
    user: authState.user,
    loading: authState.loading,
    isAdmin: authState.isAdmin,
    signOut: authState.signOut,
    deleteAccount: authState.deleteAccount,
    syncNow: authState.syncNow,
    syncStatus: authState.syncStatus,
    syncVersion: 0,
  }),
}));

const fakeAuth = vi.hoisted(() => ({ name: "test-auth", currentUser: null, authStateReady: async () => {} }));
vi.mock("../app/firebase", () => ({ auth: fakeAuth, functions: {} }));
vi.mock("../app/support/supportApi", () => ({
  isRealUser: (user: MockUser | null) => user !== null && !user.isAnonymous,
  subscribeOwnThreads: () => () => {},
}));

const redirect = vi.hoisted(() => ({ needed: false, start: vi.fn() }));
vi.mock("../app/googleRedirect", () => ({
  needsGoogleRedirect: () => redirect.needed,
  startGoogleRedirect: redirect.start,
}));

vi.mock("@capacitor/core", () => ({
  Capacitor: { isNativePlatform: () => platform.native },
}));

vi.mock("@capacitor-firebase/authentication", () => ({
  FirebaseAuthentication: { signInWithGoogle: nativeAuthMocks.signInWithGoogle },
}));

vi.mock("firebase/auth", () => ({
  GoogleAuthProvider: class GoogleAuthProvider {
    static credential = firebaseMocks.googleCredential;
  },
  createUserWithEmailAndPassword: firebaseMocks.createUser,
  sendPasswordResetEmail: firebaseMocks.resetPassword,
  signInAnonymously: firebaseMocks.signInAnonymously,
  signInWithCredential: firebaseMocks.signInWithCredential,
  signInWithEmailAndPassword: firebaseMocks.signInWithEmail,
  signInWithPopup: firebaseMocks.signInWithPopup,
}));

import { AuthButton, UserMenu } from "../app/components/AuthButton";
import { ensureGuest } from "../app/guestSession";
import { saveProfile } from "../app/profile";
import { saveMirror } from "../app/progress";

const ACCOUNT = "حساب کاربری: پنگوئن خوش‌تیپ ۴۱";
const GUEST_ACCOUNT = `${ACCOUNT}، مهمان`;

async function openDialog() {
  const user = userEvent.setup();
  render(<AuthButton />);
  await user.click(screen.getByRole("button", { name: "ورود" }));
  return user;
}

const EMAIL_TOGGLE = "ورود یا ساخت حساب با ایمیل";

async function openEmailForm() {
  const user = await openDialog();
  await user.click(screen.getByRole("button", { name: EMAIL_TOGGLE }));
  return user;
}

async function fillEmailForm(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText("ایمیل"), "reader@example.com");
  await user.type(screen.getByLabelText("رمز عبور"), "secret12");
}

describe("AuthButton", () => {
  beforeEach(() => {
    localStorage.clear();
    saveProfile({
      name: "پنگوئن خوش‌تیپ ۴۱", emoji: "🐧", owner: null, hidden: false, editedAt: 0,
      dirty: false, adopting: false, cardSeen: false, mergedFrom: [],
    });
    authState.user = null;
    authState.loading = false;
    authState.isAdmin = false;
    authState.syncStatus = { kind: "synced", unsent: 0 };
    platform.native = false;
    redirect.needed = false;
    vi.clearAllMocks();
    authState.signOut.mockResolvedValue(true);
    firebaseMocks.createUser.mockResolvedValue({});
    firebaseMocks.resetPassword.mockResolvedValue(undefined);
    firebaseMocks.signInAnonymously.mockResolvedValue({});
    firebaseMocks.signInWithCredential.mockResolvedValue({});
    firebaseMocks.signInWithEmail.mockResolvedValue({});
    firebaseMocks.signInWithPopup.mockResolvedValue({});
    nativeAuthMocks.signInWithGoogle.mockResolvedValue({ credential: { idToken: "native-token" } });
  });

  it("explains that signing in syncs progress across devices", async () => {
    await openDialog();

    expect(screen.getByText(/ادامهٔ حل روی هر دستگاه/)).toBeInTheDocument();
    expect(screen.getByText(/پیشرفت شما با تعویض گوشی گم نمی‌شود/)).toBeInTheDocument();
  });

  it("starts with short benefits and swaps them for the email form on request", async () => {
    const user = await openDialog();
    expect(screen.queryByLabelText("ایمیل")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: EMAIL_TOGGLE }));

    expect(screen.getByLabelText("ایمیل")).toHaveFocus();
    expect(screen.queryByText(/ادامهٔ حل روی هر دستگاه/)).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ورود با گوگل" })).toBeInTheDocument();
  });

  it("uses the Firebase popup flow for Google sign-in on the web", async () => {
    const user = await openDialog();
    await user.click(screen.getByRole("button", { name: "ورود با گوگل" }));

    await waitFor(() => expect(firebaseMocks.signInWithPopup).toHaveBeenCalledOnce());
    expect(nativeAuthMocks.signInWithGoogle).not.toHaveBeenCalled();
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("leaves for Google instead of opening a popup in an iPhone home-screen app", async () => {
    redirect.needed = true;
    const user = await openDialog();
    await user.click(screen.getByRole("button", { name: "ورود با گوگل" }));

    expect(redirect.start).toHaveBeenCalledOnce();
    expect(firebaseMocks.signInWithPopup).not.toHaveBeenCalled();
  });

  it("bridges the native Google ID token into Firebase JS Auth", async () => {
    platform.native = true;
    const user = await openDialog();
    await user.click(screen.getByRole("button", { name: "ورود با گوگل" }));

    await waitFor(() => expect(nativeAuthMocks.signInWithGoogle).toHaveBeenCalledWith({ skipNativeAuth: true }));
    expect(firebaseMocks.googleCredential).toHaveBeenCalledWith("native-token");
    expect(firebaseMocks.signInWithCredential).toHaveBeenCalledWith(
      fakeAuth,
      { providerId: "google.com" },
    );
  });

  it("signs in with email and password", async () => {
    const user = await openEmailForm();
    await fillEmailForm(user);
    await user.click(screen.getByRole("button", { name: "ورود با ایمیل" }));

    await waitFor(() => expect(firebaseMocks.signInWithEmail).toHaveBeenCalledWith(
      fakeAuth,
      "reader@example.com",
      "secret12",
    ));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("creates an email account", async () => {
    const user = await openEmailForm();
    await user.click(screen.getByRole("button", { name: "ساخت حساب" }));
    await fillEmailForm(user);
    await user.click(screen.getByRole("button", { name: "ساخت حساب" }));

    await waitFor(() => expect(firebaseMocks.createUser).toHaveBeenCalledWith(
      fakeAuth,
      "reader@example.com",
      "secret12",
    ));
  });

  it("can open directly in sign-up mode with a custom label", async () => {
    const user = userEvent.setup();
    render(<AuthButton initialMode="signup" label="ثبت‌نام و دریافت لینک" />);

    await user.click(screen.getByRole("button", { name: "ثبت‌نام و دریافت لینک" }));

    expect(screen.getByRole("heading", { name: "ساخت حساب" })).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: EMAIL_TOGGLE }));
    expect(screen.getByRole("button", { name: "ورود" })).toBeInTheDocument();
  });

  it("sends a password reset email and keeps the confirmation visible", async () => {
    const user = await openEmailForm();
    await user.click(screen.getByRole("button", { name: "رمز را فراموش کرده‌ام" }));
    await user.type(screen.getByLabelText("ایمیل"), "reader@example.com");
    await user.click(screen.getByRole("button", { name: "ارسال پیوند بازنشانی" }));

    await waitFor(() => expect(firebaseMocks.resetPassword).toHaveBeenCalledWith(
      fakeAuth,
      "reader@example.com",
    ));
    expect(screen.getByRole("status")).toHaveTextContent("پیوند بازنشانی");
  });

  it("supports anonymous guest sign-in", async () => {
    const user = await openDialog();
    await user.click(screen.getByRole("button", { name: "ادامه به‌عنوان مهمان" }));

    await waitFor(() => expect(firebaseMocks.signInAnonymously).toHaveBeenCalledWith(fakeAuth));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("waits for a background guest attempt before offering to sign in", async () => {
    let finish = () => {};
    firebaseMocks.signInAnonymously.mockImplementation(() => new Promise<void>((resolve) => (finish = resolve)));
    const attempt = ensureGuest();
    await openEmailForm();
    expect(screen.getByRole("button", { name: "ورود با گوگل" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "ورود با ایمیل" })).toBeDisabled();
    expect(screen.getByRole("status")).toHaveTextContent("لطفاً صبر کنید…");
    await act(async () => {
      finish();
      await attempt;
    });
    expect(screen.getByRole("button", { name: "ورود با گوگل" })).toBeEnabled();
    expect(screen.queryByRole("status")).not.toBeInTheDocument();
  });

  it("starts no guest attempt while the dialog is open or a sign-in is still running", async () => {
    let finish = () => {};
    firebaseMocks.signInWithPopup.mockImplementation(() => new Promise<void>((resolve) => (finish = resolve)));
    const user = userEvent.setup();
    const { unmount } = render(<AuthButton />);
    await user.click(screen.getByRole("button", { name: "ورود" }));
    expect(await ensureGuest()).toBe(false);
    await user.click(screen.getByRole("button", { name: "ورود با گوگل" }));
    unmount();
    expect(await ensureGuest()).toBe(false);
    await act(async () => finish());
    expect(await ensureGuest()).toBe(true);
  });

  it("offers no guest account over a real account's letters", async () => {
    saveMirror({ owner: "u1", ownerAnonymous: false, entries: {} });
    await openDialog();
    expect(screen.queryByRole("button", { name: "ادامه به‌عنوان مهمان" })).not.toBeInTheDocument();
  });

  it("offers no guest account to a guest", async () => {
    authState.user = { uid: "g1", isAnonymous: true, displayName: null, email: null, providerData: [] };
    const user = userEvent.setup();
    render(<AuthButton label="ورود یا ساخت حساب" />);
    await user.click(screen.getByRole("button", { name: "ورود یا ساخت حساب" }));
    expect(screen.queryByRole("button", { name: "ادامه به‌عنوان مهمان" })).not.toBeInTheDocument();
  });

  it("shows a localized authentication error without closing", async () => {
    firebaseMocks.signInWithEmail.mockRejectedValueOnce({ code: "auth/invalid-credential" });
    const user = await openEmailForm();
    await fillEmailForm(user);
    await user.click(screen.getByRole("button", { name: "ورود با ایمیل" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("ایمیل یا رمز عبور نادرست است");
    expect(screen.getByRole("dialog")).toBeInTheDocument();
  });

  it("shows the player's own name and emoji, never the Google name or an outside avatar", async () => {
    authState.user = {
      uid: "u1", isAnonymous: false, displayName: "نام واقعی", email: "reader@example.com",
      providerData: [{ providerId: "google.com" }],
    };
    const user = userEvent.setup();
    render(<UserMenu />);
    await user.click(screen.getByRole("button", { name: ACCOUNT }));
    const menu = screen.getByRole("dialog", { name: "حساب کاربری" });
    expect(menu.querySelector("strong")).toHaveTextContent("پنگوئن خوش‌تیپ ۴۱");
    expect(menu).toHaveTextContent("🐧");
    expect(menu).toHaveTextContent("reader@example.com");
    expect(menu).not.toHaveTextContent("نام واقعی");
    expect(document.querySelector("img")).toBeNull();
  });

  it("gives a signed-out player a name, stats and a way to sign in from the menu", async () => {
    const user = userEvent.setup();
    render(<UserMenu />);
    expect(screen.getAllByRole("button")).toHaveLength(1);
    await user.click(screen.getByRole("button", { name: GUEST_ACCOUNT }));
    const menu = screen.getByRole("dialog", { name: "حساب کاربری" });
    expect(menu).toHaveTextContent("بدون حساب");
    expect(within(menu).getByRole("button", { name: "ورود یا ساخت حساب" })).toBeInTheDocument();
    expect(menu).toHaveTextContent("حل‌شده");
    expect(screen.queryByRole("button", { name: "خروج از حساب" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "گزارش‌ها و پیام‌های من" })).not.toBeInTheDocument();
  });

  it("offers a guest an account instead of a way to lose theirs", async () => {
    authState.user = { uid: "g1", isAnonymous: true, displayName: null, email: null, providerData: [] };
    const user = userEvent.setup();
    render(<UserMenu />);
    await user.click(screen.getByRole("button", { name: GUEST_ACCOUNT }));
    expect(screen.queryByRole("button", { name: "خروج از حساب" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "ورود یا ساخت حساب" }));
    expect(screen.getByRole("dialog", { name: "ورود" })).toBeInTheDocument();
  });

  it("keeps the name being typed when the background guest account arrives", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<UserMenu />);
    await user.click(screen.getByRole("button", { name: GUEST_ACCOUNT }));
    await user.click(screen.getByRole("button", { name: "ویرایش نام" }));
    const input = within(screen.getByRole("dialog", { name: "نام شما" })).getByRole("textbox", { name: "نام" });
    await user.clear(input);
    await user.type(input, "سارا");
    authState.user = { uid: "g1", isAnonymous: true, displayName: null, email: null, providerData: [] };
    rerender(<UserMenu />);
    expect(screen.getByRole("textbox", { name: "نام" })).toHaveValue("سارا");
  });

  it("keeps an open sign-in dialog and what was typed when the background guest account arrives", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<AuthButton />);
    await user.click(screen.getByRole("button", { name: "ورود" }));
    await user.click(screen.getByRole("button", { name: EMAIL_TOGGLE }));
    await fillEmailForm(user);
    authState.user = { uid: "g1", isAnonymous: true, displayName: null, email: null, providerData: [] };
    rerender(<AuthButton />);
    expect(screen.getByLabelText("ایمیل")).toHaveValue("reader@example.com");
    expect(screen.getByLabelText("رمز عبور")).toHaveValue("secret12");
    await user.click(screen.getByRole("button", { name: "ورود با ایمیل" }));
    await waitFor(() => expect(firebaseMocks.signInWithEmail).toHaveBeenCalledOnce());
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("never shows a real account as a guest while its session is being restored", () => {
    authState.loading = true;
    saveMirror({ owner: "u1", ownerAnonymous: false, entries: {} });
    const { rerender } = render(<UserMenu />);
    expect(screen.getByRole("button", { name: ACCOUNT })).toBeInTheDocument();
    authState.loading = false; // the session ended by itself: the player has to sign in again
    rerender(<UserMenu />);
    expect(screen.getByRole("button", { name: GUEST_ACCOUNT })).toBeInTheDocument();
  });

  it("keeps the account button unchanged when the background guest account arrives", () => {
    const { container, rerender } = render(<UserMenu />);
    const before = container.innerHTML;
    authState.user = { uid: "g1", isAnonymous: true, displayName: null, email: null, providerData: [] };
    rerender(<UserMenu />);
    expect(container.innerHTML).toBe(before);
  });

  it("forgets an open sign-in dialog once a real account arrives", async () => {
    const user = userEvent.setup();
    const { rerender } = render(<AuthButton />);
    await user.click(screen.getByRole("button", { name: "ورود" }));
    await user.click(screen.getByRole("button", { name: EMAIL_TOGGLE }));
    await fillEmailForm(user);
    authState.user = { uid: "u1", isAnonymous: false, displayName: null, email: null, providerData: [] };
    rerender(<AuthButton />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "ورود" })).not.toBeInTheDocument();
    authState.user = null;
    rerender(<AuthButton />);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "ورود" }));
    await user.click(screen.getByRole("button", { name: EMAIL_TOGGLE }));
    expect(screen.getByLabelText("رمز عبور")).toHaveValue("");
  });

  it("signs out the current user", async () => {
    authState.user = { uid: "u1", isAnonymous: false, displayName: "کاربر آزمایشی", email: null, providerData: [] };
    const user = userEvent.setup();
    render(<UserMenu />);
    await user.click(screen.getByRole("button", { name: ACCOUNT }));
    await user.click(screen.getByRole("button", { name: "خروج از حساب" }));
    expect(authState.signOut).toHaveBeenCalledOnce();
    await waitFor(() => expect(screen.queryByRole("dialog", { name: "حساب کاربری" })).not.toBeInTheDocument());
  });

  it("keeps the menu open when the player cancels signing out", async () => {
    authState.user = { uid: "u1", isAnonymous: false, displayName: "کاربر", email: null, providerData: [] };
    authState.signOut.mockResolvedValue(false);
    const user = userEvent.setup();
    render(<UserMenu />);
    await user.click(screen.getByRole("button", { name: ACCOUNT }));
    await user.click(screen.getByRole("button", { name: "خروج از حساب" }));
    expect(screen.getByRole("dialog", { name: "حساب کاربری" })).toBeInTheDocument();
  });

  it("shows sync status, a dot for lasting problems, and a retry button", async () => {
    authState.user = { uid: "u1", isAnonymous: false, displayName: "کاربر", email: null, providerData: [] };
    authState.syncStatus = { kind: "error", unsent: 2 };
    const user = userEvent.setup();
    const { container } = render(<UserMenu />);
    expect(container.querySelector(".auth-sync-dot")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: ACCOUNT }));
    expect(screen.getByRole("status")).toHaveTextContent("۲ جدول هنوز در فضای ابری ذخیره نشده است");
    await user.click(screen.getByRole("button", { name: "همین حالا تلاش کن" }));
    expect(authState.syncNow).toHaveBeenCalledOnce();
  });

  it("hides sync status when everything is saved", async () => {
    authState.user = { uid: "u1", isAnonymous: false, displayName: "کاربر", email: null, providerData: [] };
    const user = userEvent.setup();
    const { container } = render(<UserMenu />);
    expect(container.querySelector(".auth-sync-dot")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: ACCOUNT }));
    expect(screen.queryByText("همهٔ پیشرفت‌ها در فضای ابری ذخیره شده است.")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "همین حالا تلاش کن" })).not.toBeInTheDocument();
  });

  it("chooses the crossword keyboard in the settings tab and remembers it on the device", async () => {
    localStorage.removeItem("persian-crossword-keyboard");
    authState.user = { uid: "u1", isAnonymous: false, displayName: "کاربر", email: null, providerData: [] };
    const user = userEvent.setup();
    render(<UserMenu />);
    await user.click(screen.getByRole("button", { name: ACCOUNT }));
    await user.click(screen.getByRole("tab", { name: "تنظیمات حساب" }));
    expect(screen.getByRole("radio", { name: /حرف‌های پاسخ/ })).toBeChecked();

    await user.click(screen.getByRole("radio", { name: /صفحه‌کلید کامل/ }));
    expect(screen.getByRole("radio", { name: /صفحه‌کلید کامل/ })).toBeChecked();
    expect(localStorage.getItem("persian-crossword-keyboard")).toBe("full");
  });

  it("keeps key edits local until save and reopens on the activity tab", async () => {
    localStorage.setItem("persian-crossword-gemini-key", "saved-key");
    authState.user = { uid: "u1", isAnonymous: false, displayName: "کاربر", email: null, providerData: [] };
    const user = userEvent.setup();
    render(<UserMenu />);

    const accountButton = screen.getByRole("button", { name: ACCOUNT });
    await user.click(accountButton);
    expect(screen.getByRole("tab", { name: "فعالیت من" })).toHaveAttribute("aria-selected", "true");

    await user.click(screen.getByRole("tab", { name: "تنظیمات حساب" }));
    const keyInput = screen.getByLabelText("کلید هوشواره (Gemini)");
    await user.clear(keyInput);
    await user.type(keyInput, "new-key");
    expect(localStorage.getItem("persian-crossword-gemini-key")).toBe("saved-key");

    await user.click(screen.getByRole("button", { name: "ذخیره کلید" }));
    expect(localStorage.getItem("persian-crossword-gemini-key")).toBe("new-key");
    expect(screen.getByText("کلید هوشواره ذخیره شد.")).toBeInTheDocument();

    await user.click(accountButton);
    await user.click(accountButton);
    expect(screen.getByRole("tab", { name: "فعالیت من" })).toHaveAttribute("aria-selected", "true");
  });

  it("keeps a saved key when clearing is cancelled and removes it after confirmation", async () => {
    localStorage.setItem("persian-crossword-gemini-key", "saved-key");
    authState.user = { uid: "u1", isAnonymous: false, displayName: "کاربر", email: null, providerData: [] };
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    const user = userEvent.setup();
    render(<UserMenu />);

    await user.click(screen.getByRole("button", { name: ACCOUNT }));
    await user.click(screen.getByRole("tab", { name: "تنظیمات حساب" }));
    const keyInput = screen.getByLabelText("کلید هوشواره (Gemini)");

    await user.click(screen.getByRole("button", { name: "پاک کردن کلید" }));
    expect(localStorage.getItem("persian-crossword-gemini-key")).toBe("saved-key");
    expect(keyInput).toHaveValue("saved-key");

    await user.click(screen.getByRole("button", { name: "پاک کردن کلید" }));
    expect(localStorage.getItem("persian-crossword-gemini-key")).toBeNull();
    expect(keyInput).toHaveValue("");
    expect(screen.queryByRole("button", { name: "پاک کردن کلید" })).not.toBeInTheDocument();
    expect(screen.getByText("کلید هوشواره پاک شد.")).toBeInTheDocument();
    confirmSpy.mockRestore();
  });

  it("deletes the account only after confirmation, and says when it did not work", async () => {
    authState.user = { uid: "u1", isAnonymous: false, displayName: null, email: null, providerData: [] };
    const confirmSpy = vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValue(true);
    authState.deleteAccount.mockRejectedValueOnce(new Error("offline")).mockResolvedValueOnce(undefined);
    const user = userEvent.setup();
    render(<UserMenu />);
    await user.click(screen.getByRole("button", { name: ACCOUNT }));
    await user.click(screen.getByRole("tab", { name: "تنظیمات حساب" }));
    const button = screen.getByRole("button", { name: "حذف حساب" });

    await user.click(button);
    expect(authState.deleteAccount).not.toHaveBeenCalled();

    await user.click(button);
    expect(await screen.findByRole("alert")).toHaveTextContent("حذف حساب کامل نشد");

    await user.click(button);
    expect(await screen.findByText("حساب و اطلاعات شما پاک شد.")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    confirmSpy.mockRestore();
  });

  it("switches the accessible account panels with RTL arrow keys and keeps account actions available", async () => {
    authState.user = { uid: "u1", isAnonymous: false, displayName: "مدیر", email: null, providerData: [] };
    authState.isAdmin = true;
    const user = userEvent.setup();
    render(<UserMenu />);

    await user.click(screen.getByRole("button", { name: ACCOUNT }));
    expect(screen.getByRole("tablist", { name: "بخش حساب کاربری" })).toBeInTheDocument();
    expect(screen.getByRole("tabpanel", { name: "فعالیت من" })).toBeVisible();
    expect(screen.getByRole("link", { name: "گزارش‌ها و پیام‌های من" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "پنل مدیریت" })).toBeInTheDocument();

    screen.getByRole("tab", { name: "فعالیت من" }).focus();
    await user.keyboard("{ArrowLeft}");
    expect(screen.getByRole("tab", { name: "تنظیمات حساب" })).toHaveFocus();
    expect(screen.getByRole("tabpanel", { name: "تنظیمات حساب" })).toBeVisible();
    expect(screen.getByRole("button", { name: "خروج از حساب" })).toBeInTheDocument();

    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "فعالیت من" })).toHaveFocus();

    await user.keyboard("{ArrowRight}");
    expect(screen.getByRole("tab", { name: "تنظیمات حساب" })).toHaveFocus();
  });

  it("lets an anonymous guest open sign-in", async () => {
    authState.user = { uid: "g1", isAnonymous: true, displayName: null, email: null, providerData: [] };
    const user = userEvent.setup();
    render(<AuthButton initialMode="signup" label="ساخت حساب" />);
    await user.click(screen.getByRole("button", { name: "ساخت حساب" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("روزی ۱۰۰ پرسش رایگان");
  });

  it("renders nothing for a full account", () => {
    authState.user = { uid: "u1", isAnonymous: false, displayName: "کاربر", email: null, providerData: [] };
    const { container } = render(<AuthButton label="ساخت حساب" />);
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the account upsell in a guest's user menu", async () => {
    authState.user = { uid: "g1", isAnonymous: true, displayName: null, email: null, providerData: [] };
    const user = userEvent.setup();
    render(<UserMenu />);
    await user.click(screen.getByRole("button", { name: GUEST_ACCOUNT }));
    expect(screen.getByText(/ساخت حساب = ۱۰۰ پرسش در روز/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "ساخت حساب" })).toBeInTheDocument();
  });
});
