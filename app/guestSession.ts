import { useSyncExternalStore } from "react";
import { signInAnonymously } from "firebase/auth";
import { auth } from "./firebase";
import { loadMirror } from "./progress";

// The one place that makes guest accounts in the background. Two things make that delicate:
// - Signing in as a guest over a real account's letters wipes them (claimDevice), so a real
//   session that ended by itself is left for its owner to sign back into.
// - A guest reply that arrives after a Google/email sign-in would replace that account, so
//   nothing starts while a sign-in is open, and a sign-in waits for an attempt under way.
let attempt: Promise<boolean> | null = null;
let holds = 0;
const listeners = new Set<() => void>();

function setAttempt(next: Promise<boolean> | null): void {
  attempt = next;
  for (const listener of listeners) listener();
}

export function canBeGuest(): boolean {
  const { owner, ownerAnonymous } = loadMirror();
  return owner === null || ownerAnonymous;
}

// Resolves true when someone is signed in, as a guest or not. Never rejects: offline, the next
// sync point simply tries again.
export async function ensureGuest(): Promise<boolean> {
  // Asked before waiting too: signing out clears the real owner's record a moment later.
  const allowed = canBeGuest();
  await auth.authStateReady(); // currentUser is null until the saved session is restored
  if (auth.currentUser) return true;
  if (attempt) return attempt;
  if (!allowed || !canBeGuest() || holds > 0) return false;
  const run = signInAnonymously(auth).then(
    () => true,
    () => false,
  );
  setAttempt(run);
  void run.then(() => setAttempt(null));
  return run;
}

// No new attempt starts until the returned function is called.
export function holdGuest(): () => void {
  holds++;
  let held = true;
  return () => {
    if (held) holds--;
    held = false;
  };
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useGuestPending(): boolean {
  return useSyncExternalStore(subscribe, () => attempt !== null);
}
