import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { onAuthStateChanged, signOut as firebaseSignOut, type User } from "firebase/auth";
import { httpsCallable } from "firebase/functions";
import { auth, functions } from "./firebase";
import { claimDevice, isOfflineError, pushDirty, syncProgress } from "./cloudProgress";
import { syncProfile } from "./cloudProfile";
import { canBeGuest, ensureGuest } from "./guestSession";
import { loadProfile, resetProfile } from "./profile";
import { clearLocalProgress, countUnsent, hasStartedPuzzle, loadMirror } from "./progress";

export interface SyncStatus {
  // synced: nothing waiting; pending: changes queued for upload; offline/error: the last try failed.
  readonly kind: "synced" | "pending" | "offline" | "error";
  readonly unsent: number;
}

interface AuthContextValue {
  user: User | null;
  loading: boolean;
  // Signed in with the `admin` claim (scripts/grantAdmin.ts): admin panel and editing tools.
  isAdmin: boolean;
  // Bumped whenever sync changed letters on this device, so open views reload them.
  syncVersion: number;
  // False until this device's progress was checked against the cloud once after sign-in (or the
  // check failed): until then a puzzle with no local progress may still have some.
  progressReady: boolean;
  syncStatus: SyncStatus;
  syncNow: () => Promise<void>;
  pushChanges: () => void;
  // Resolves false when the player chose to stay signed in (unsent changes).
  signOut: () => Promise<boolean>;
  // Erases the account and its cloud data for good; rejects when the server could not finish.
  deleteAccount: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue>({
  user: null,
  loading: true,
  isAdmin: false,
  syncVersion: 0,
  progressReady: true,
  syncStatus: { kind: "synced", unsent: 0 },
  syncNow: async () => {},
  pushChanges: () => {},
  signOut: async () => true,
  deleteAccount: async () => {},
});

async function syncAll(uid: string): Promise<boolean> {
  // The name is a nicety: its problems must not look like, or hold back, unsaved letters.
  const profile = syncProfile(uid).catch(() => {});
  const changed = await syncProgress(uid);
  await profile;
  return changed;
}

const fa = (n: number) => n.toLocaleString("fa-IR");

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(true);
  const [isAdmin, setIsAdmin] = useState(false);
  const [syncVersion, setSyncVersion] = useState(0);
  const [progressReady, setProgressReady] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>({ kind: "synced", unsent: 0 });
  const userRef = useRef<User | null>(null);

  const run = useCallback(async (task: (uid: string) => Promise<boolean>) => {
    const current = userRef.current;
    if (!current) {
      // Signing in calls the listener below, which syncs. A failed try waits for the next call here.
      if (hasStartedPuzzle()) void ensureGuest();
      return;
    }
    let kind: SyncStatus["kind"] = "synced";
    try {
      if (await task(current.uid)) setSyncVersion((v) => v + 1);
    } catch (error) {
      kind = isOfflineError(error) ? "offline" : "error";
    }
    if (userRef.current !== current) return; // signed out meanwhile
    const unsent = countUnsent();
    setSyncStatus({ kind: kind === "synced" && unsent > 0 ? "pending" : kind, unsent });
  }, []);

  const syncNow = useCallback(() => run(syncAll), [run]);
  const pushChanges = useCallback(() => void run(pushDirty), [run]);

  useEffect(() => {
    return onAuthStateChanged(auth, (nextUser) => {
      // Another tab's slow guest attempt landed on top of a real sign-in. Claiming the device for
      // it would wipe that account's letters; the player signs in again instead.
      if (nextUser?.isAnonymous && !canBeGuest() && loadMirror().owner !== nextUser.uid) {
        void firebaseSignOut(auth);
        return;
      }
      userRef.current = nextUser;
      // A guest account made just now has nothing in the cloud to wait for.
      const newGuest = nextUser?.isAnonymous === true && loadMirror().owner !== nextUser.uid;
      if (nextUser) claimDevice(nextUser.uid, nextUser.isAnonymous);
      setUser(nextUser);
      setIsAdmin(false);
      setLoading(false);
      setProgressReady(!nextUser || newGuest);
      void syncNow().then(() => {
        if (userRef.current === nextUser) setProgressReady(true);
      });
      if (nextUser && !nextUser.isAnonymous) {
        // A fresh token picks up a claim granted since the last sign-in; offline, the cached one.
        nextUser
          .getIdTokenResult(true)
          .catch(() => nextUser.getIdTokenResult())
          .then((token) => {
            if (userRef.current === nextUser) setIsAdmin(token.claims.admin === true);
          })
          .catch(() => {});
      }
    });
  }, [syncNow]);

  // Leaving the app uploads what's queued; coming back (or back online) checks for news.
  useEffect(() => {
    function onVisibility() {
      if (document.visibilityState === "hidden") pushChanges();
      else void syncNow();
    }
    function onOnline() {
      void syncNow();
    }
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", onOnline);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", onOnline);
    };
  }, [syncNow, pushChanges]);

  async function signOut(): Promise<boolean> {
    const current = userRef.current;
    const { dirty, adopting } = loadProfile();
    // A guest's progress stays on the device (the guest account can't be signed back into);
    // a real account's is uploaded first, then removed so the next player starts clean.
    if (current && !current.isAnonymous) {
      // Offline, an upload attempt would only stall the button for its retries.
      if (navigator.onLine) {
        await Promise.all([
          pushDirty(current.uid).catch(() => false),
          dirty || adopting ? syncProfile(current.uid).catch(() => {}) : undefined,
        ]);
      }
      const unsent = countUnsent();
      const warnings = [
        ...(unsent > 0
          ? [`${fa(unsent)} جدول هنوز در فضای ابری ذخیره نشده است و با خروج، پیشرفت آن‌ها از این دستگاه پاک می‌شود.`]
          : []),
        ...(loadProfile().dirty ? ["تغییر نام شما هنوز در فضای ابری ذخیره نشده است."] : []),
      ];
      if (warnings.length && !window.confirm([...warnings, "با این حال خارج می‌شوید؟"].join(" "))) return false;
    }
    await firebaseSignOut(auth);
    if (current && !current.isAnonymous) {
      clearLocalProgress();
      resetProfile();
    }
    setSyncStatus({ kind: "synced", unsent: 0 });
    setSyncVersion((v) => v + 1);
    return true;
  }

  async function deleteAccount(): Promise<void> {
    const current = userRef.current;
    if (!current) return;
    userRef.current = null; // no upload may bring data back while the server deletes it
    try {
      await httpsCallable(functions, "deleteAccount")();
    } catch (error) {
      userRef.current = current;
      throw error;
    }
    // Before signing out: letters left behind would start a new guest account.
    clearLocalProgress();
    resetProfile();
    await firebaseSignOut(auth);
    setSyncStatus({ kind: "synced", unsent: 0 });
    setSyncVersion((v) => v + 1);
  }

  return (
    <AuthContext.Provider value={{ user, loading, isAdmin, syncVersion, progressReady, syncStatus, syncNow, pushChanges, signOut, deleteAccount }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  return useContext(AuthContext);
}
