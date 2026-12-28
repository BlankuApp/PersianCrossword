import { GoogleAuthProvider, signInWithCredential } from "firebase/auth";
import { auth } from "./firebase";
import { holdGuest } from "./guestSession";

// Google sign-in for the web app on an iPhone's home screen. iOS gives that app no popup window
// (signInWithPopup would wait forever), and Firebase's own redirect loses its result there because
// Safari blocks storage for its firebaseapp.com helper page. So the whole page goes to Google and
// comes back with an ID token in the address. The app's address must be an authorized redirect URI
// of this OAuth client (Google Cloud Console → Credentials).
const CLIENT_ID = "649464156880-c1altmii8omtkrjoqnf54i7h3sjs05qj.apps.googleusercontent.com";
const PENDING_KEY = "persian-crossword-google-redirect";

interface PendingRedirect {
  readonly state: string;
  readonly nonce: string;
  readonly hash: string;
}

// Only Safari has this property, and only a home-screen app sets it to true.
export function needsGoogleRedirect(): boolean {
  return (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

function randomHex(): string {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function startGoogleRedirect(go: (url: string) => void = (url) => window.location.assign(url)): void {
  const pending: PendingRedirect = { state: randomHex(), nonce: randomHex(), hash: window.location.hash };
  window.localStorage.setItem(PENDING_KEY, JSON.stringify(pending));
  const query = new URLSearchParams({
    client_id: CLIENT_ID,
    redirect_uri: new URL("./", window.location.href).href,
    response_type: "id_token",
    scope: "openid email profile",
    prompt: "select_account",
    state: pending.state,
    nonce: pending.nonce,
  });
  go(`https://accounts.google.com/o/oauth2/v2/auth?${query}`);
}

function tokenNonce(idToken: string): unknown {
  try {
    const payload = (idToken.split(".")[1] ?? "").replace(/-/g, "+").replace(/_/g, "/");
    return (JSON.parse(atob(payload)) as { nonce?: unknown }).nonce;
  } catch {
    return undefined;
  }
}

// Call before the first render: it puts the page the player left back into the address at once.
export async function finishGoogleRedirect(): Promise<void> {
  const reply = new URLSearchParams(window.location.hash.slice(1));
  const idToken = reply.get("id_token");
  if (!reply.has("state") || (!idToken && !reply.has("error"))) return;

  const pending = JSON.parse(window.localStorage.getItem(PENDING_KEY) ?? "null") as PendingRedirect | null;
  window.localStorage.removeItem(PENDING_KEY);
  window.history.replaceState(null, "", pending?.hash || "#/");

  if (reply.get("error") === "access_denied") return; // the player changed their mind
  // Anyone can make a link with a token in it; only a reply to our own request may sign in.
  if (!idToken || !pending || reply.get("state") !== pending.state || tokenNonce(idToken) !== pending.nonce) {
    throw new Error("ورود با گوگل کامل نشد. دوباره امتحان کنید.");
  }

  const release = holdGuest();
  try {
    await signInWithCredential(auth, GoogleAuthProvider.credential(idToken));
  } finally {
    release();
  }
}
