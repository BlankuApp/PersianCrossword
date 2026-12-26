import { doc, getDoc, runTransaction } from "firebase/firestore";
import { db } from "./firebase";
import { loadProfile, parseProfile, saveProfile, type LocalProfile } from "./profile";

// users/{uid}/meta/profile: private to its owner like everything under users/{uid}, except that admins may read it.
export type CloudProfile = Pick<LocalProfile, "name" | "emoji" | "hidden" | "editedAt" | "cardSeen" | "mergedFrom">;

function cloudFields({ name, emoji, hidden, editedAt, cardSeen, mergedFrom }: CloudProfile): CloudProfile {
  return { name, emoji, hidden, editedAt, cardSeen, mergedFrom };
}

export function mergeProfile(local: LocalProfile, cloud: CloudProfile | null): CloudProfile {
  if (!cloud) return cloudFields(local);
  // A name that came along from a guest never replaces the one this account already has.
  const newerEdit = local.dirty && !local.adopting && local.editedAt > cloud.editedAt;
  return {
    ...cloudFields(newerEdit ? local : cloud),
    // Staying out of public lists does come along, so signing in never exposes a hidden guest.
    ...(local.adopting ? { hidden: local.hidden || cloud.hidden } : {}),
    cardSeen: local.cardSeen || cloud.cardSeen,
    mergedFrom: [...new Set([...cloud.mergedFrom, ...local.mergedFrom])],
  };
}

const same = (a: CloudProfile, b: CloudProfile | null) =>
  b !== null && JSON.stringify(cloudFields(a)) === JSON.stringify(cloudFields(b));

// For the admin inbox. Players write this document themselves, so don't trust its size.
export async function loadPlayerName(uid: string): Promise<string | null> {
  const profile = parseProfile((await getDoc(doc(db, "users", uid, "meta", "profile"))).data());
  return profile?.name.slice(0, 60) ?? null;
}

export async function syncProfile(uid: string): Promise<void> {
  const local = loadProfile();
  if (local.owner !== uid) return;
  const ref = doc(db, "users", uid, "meta", "profile");
  const cloud = parseProfile((await getDoc(ref)).data());
  let merged = mergeProfile(local, cloud);
  if (!same(merged, cloud)) {
    merged = await runTransaction(db, async (tx) => {
      const latest = parseProfile((await tx.get(ref)).data());
      const next = mergeProfile(local, latest);
      if (!same(next, latest)) tx.set(ref, { schema: 1, ...next });
      return next;
    });
  }
  // Edited or handed to another account meanwhile: that copy stays, the next sync takes it from there.
  if (loadProfile() !== local) return;
  if (local.dirty || local.adopting || !same(merged, local)) {
    saveProfile({ ...local, ...merged, dirty: false, adopting: false });
  }
}
