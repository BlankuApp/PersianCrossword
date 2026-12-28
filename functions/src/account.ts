import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { HttpsError, onCall } from "firebase-functions/v2/https";

// Guest accounts whose letters moved into this one hold the same person's data. Players write that
// list themselves, so it must never reach anything but a guest account.
async function mergedGuests(uid: string): Promise<string[]> {
  const listed: unknown = (await getFirestore().doc(`users/${uid}/meta/profile`).get()).get("mergedFrom");
  if (!Array.isArray(listed)) return [];
  const ids = listed.filter((id): id is string => typeof id === "string" && /^[A-Za-z0-9]{1,128}$/.test(id) && id !== uid);
  // shortcut: the 100 most recent guests, the most one lookup allows; page through them if anyone ever has more.
  const { users } = await getAuth().getUsers(ids.slice(-100).map((id) => ({ uid: id })));
  return users.filter((user) => user.providerData.length === 0 && !user.email).map((user) => user.uid);
}

// The sign-in record goes last: until then a run that stopped halfway can simply be repeated.
async function deleteUserData(uid: string): Promise<void> {
  const db = getFirestore();
  const threads = await db.collection("supportThreads").where("ownerUid", "==", uid).get();
  await Promise.all([
    ...threads.docs.map((thread) => db.recursiveDelete(thread.ref)),
    getStorage().bucket().deleteFiles({ prefix: `support/${uid}/` }),
    db.doc(`supportUsage/threads_${uid}`).delete(),
    db.doc(`supportUsage/replies_${uid}`).delete(),
    db.doc(`aiUsage/${uid}`).delete(),
  ]);
  await db.recursiveDelete(db.doc(`users/${uid}`));
  try {
    await getAuth().deleteUser(uid);
  } catch (error) {
    if ((error as { code?: unknown }).code !== "auth/user-not-found") throw error;
  }
}

// Google Play requires this for every app that lets people make an account.
// shortcut: another device that is still signed in can write for up to an hour, until its token expires;
// check for the Auth user in a scheduled clean-up if such leftovers ever matter.
export const deleteAccount = onCall({ region: "us-central1", timeoutSeconds: 120 }, async (request): Promise<{ ok: true }> => {
  if (!request.auth) throw new HttpsError("unauthenticated", "Sign-in required.");
  const { uid } = request.auth;
  // Guests first: the list of them is part of this account's own data.
  for (const guest of await mergedGuests(uid)) await deleteUserData(guest);
  await deleteUserData(uid);
  return { ok: true };
});
