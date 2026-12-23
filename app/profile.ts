import { useSyncExternalStore } from "react";
import { randomIdentity, type ProfileIdentity } from "./profileNames";

// The player's public nickname. It exists from the first launch, online or not;
// cloudProfile.ts keeps it in step with the account.
export interface LocalProfile extends ProfileIdentity {
  readonly owner: string | null; // uid this profile belongs to; null = signed-out player
  readonly hidden: boolean; // stay out of public lists
  readonly editedAt: number; // ms of the player's last edit; 0 = still the generated name
  readonly dirty: boolean; // edited since the last upload
  readonly adopting: boolean; // just moved to `owner`, whose cloud profile hasn't been checked yet
  readonly cardSeen: boolean; // the home page card was answered
  readonly mergedFrom: readonly string[]; // guest uids whose progress moved into this account
}

// Dash, not the "persian-crossword:" prefix — cloudProgress syncs every such key as a puzzle.
export const PROFILE_KEY = "persian-crossword-profile";

// `raw` is what storage held for `profile`, so an unchanged record keeps its identity (React
// needs that) and a device that can't store anything still keeps its name until it's closed.
let cache: { readonly raw: string | null; readonly profile: LocalProfile } | null = null;
const listeners = new Set<() => void>();

function readRaw(): string | null {
  try {
    return window.localStorage.getItem(PROFILE_KEY);
  } catch {
    return null;
  }
}

function store(profile: LocalProfile): void {
  try {
    window.localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // Private mode or full storage: `cache` still has it.
  }
  cache = { raw: readRaw(), profile };
}

// Stored on the device or in the cloud; null when it isn't a usable profile.
export function parseProfile(value: unknown): LocalProfile | null {
  const p = value as Partial<LocalProfile> | null | undefined;
  if (typeof p?.name !== "string" || !p.name || typeof p.emoji !== "string" || !p.emoji) return null;
  return {
    name: p.name,
    emoji: p.emoji,
    owner: typeof p.owner === "string" ? p.owner : null,
    hidden: p.hidden === true,
    editedAt: typeof p.editedAt === "number" ? p.editedAt : 0,
    dirty: p.dirty === true,
    adopting: p.adopting === true,
    cardSeen: p.cardSeen === true,
    mergedFrom: Array.isArray(p.mergedFrom) ? p.mergedFrom.filter((id) => typeof id === "string") : [],
  };
}

function parseRaw(raw: string | null): LocalProfile | null {
  try {
    return parseProfile(JSON.parse(raw ?? "null"));
  } catch {
    return null;
  }
}

function newProfile(owner: string | null): LocalProfile {
  return {
    ...randomIdentity(), owner, hidden: false, editedAt: 0, dirty: false, adopting: owner !== null, cardSeen: false, mergedFrom: [],
  };
}

export function loadProfile(): LocalProfile {
  const raw = readRaw();
  if (cache?.raw === raw) return cache.profile;
  const profile = parseRaw(raw);
  if (profile) cache = { raw, profile };
  else store(newProfile(null));
  return cache!.profile;
}

export function saveProfile(profile: LocalProfile): void {
  store(profile);
  for (const listener of listeners) listener();
}

export function editProfile(edit: ProfileIdentity & { readonly hidden: boolean }): void {
  const { name, emoji, hidden } = edit;
  const current = loadProfile();
  // The newest edit wins in the cloud, so a device whose clock is behind must still date it later.
  const editedAt = Math.max(Date.now(), current.editedAt + 1);
  saveProfile({ ...current, name, emoji, hidden, editedAt, dirty: true, adopting: false, cardSeen: true });
}

export function markCardSeen(): void {
  saveProfile({ ...loadProfile(), cardSeen: true });
}

// Signing out of a real account: the next player on this device gets a name of their own.
export function resetProfile(): void {
  saveProfile(newProfile(null));
}

// Called with the owner of this device's progress until now, so the profile moves (or doesn't)
// together with the letters: see claimDevice.
export function claimProfile(
  uid: string,
  previous: { readonly owner: string | null; readonly ownerAnonymous: boolean },
): void {
  const profile = loadProfile();
  if (profile.owner === uid) return;
  const guest = previous.owner !== null && previous.owner !== uid && previous.ownerAnonymous ? previous.owner : null;
  const otherAccount = previous.owner !== null && previous.owner !== uid && !previous.ownerAnonymous;
  if (otherAccount || (profile.owner !== null && profile.owner !== guest)) {
    saveProfile(newProfile(uid));
    return;
  }
  const merged = new Set([...profile.mergedFrom, ...(guest ? [guest] : [])]);
  merged.delete(uid);
  saveProfile({ ...profile, owner: uid, adopting: true, mergedFrom: [...merged] });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  window.addEventListener("storage", listener); // another tab changed it
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

export function useProfile(): LocalProfile {
  return useSyncExternalStore(subscribe, loadProfile);
}
