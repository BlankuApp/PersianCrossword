import { useSyncExternalStore } from "react";
import { isWebApp } from "./appPromo";

/** Chrome and Edge only: fired when the site can be installed. TypeScript's DOM types lack it. */
interface InstallPromptEvent extends Event {
  prompt(): Promise<unknown>;
}

let promptEvent: InstallPromptEvent | null = null;
const listeners = new Set<() => void>();

function setPromptEvent(event: InstallPromptEvent | null): void {
  promptEvent = event;
  for (const listener of listeners) listener();
}

// At import, not in a component: the browser may fire it before the home page is on screen.
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault(); // no browser banner; our own button asks
    setPromptEvent(event as InstallPromptEvent);
  });
  window.addEventListener("appinstalled", () => setPromptEvent(null));
}

function isIos(): boolean {
  // An iPad says it is a Mac, but no Mac has a touch screen.
  return /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
}

function isInstalled(): boolean {
  return (navigator as Navigator & { standalone?: boolean }).standalone === true;
}

/** "prompt": the browser can ask; "ios": the player must do it by hand; null: nothing to offer. */
export function useInstallWay(): "prompt" | "ios" | null {
  const event = useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => promptEvent,
  );
  // Android players get the Google Play app instead.
  if (!isWebApp() || /Android/.test(navigator.userAgent)) return null;
  if (event) return "prompt";
  return isIos() && !isInstalled() ? "ios" : null;
}

export function askToInstall(): void {
  const event = promptEvent;
  setPromptEvent(null); // an event can ask only once; the browser sends another if it may ask again
  event?.prompt().catch((error: unknown) => console.warn("[install] prompt failed", error));
}
