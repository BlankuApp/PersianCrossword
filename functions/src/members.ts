import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";
import type { ScoreboardEntry } from "./stats.js";

export interface Member {
  readonly uid: string;
  readonly email: string | undefined;
  readonly name: string | undefined; // Google or sign-up name; never public
  readonly provider: string; // "anonymous", "google.com", "password", …
  readonly createdAt: number;
  readonly lastActiveAt: number;
  readonly profile: unknown; // meta/profile; players write it themselves
  readonly board: Readonly<Record<string, ScoreboardEntry>> | null; // null = no scoreboard document
}

// The Auth user list plus every users/{uid}/meta document: about two reads per player.
export async function loadMembers(): Promise<Member[]> {
  const meta = getFirestore().collectionGroup("meta").get();
  meta.catch(() => {}); // awaited below; a failing user list must not leave it unhandled
  const users: Omit<Member, "profile" | "board">[] = [];
  let pageToken: string | undefined;
  do {
    const page = await getAuth().listUsers(1000, pageToken);
    for (const u of page.users) {
      const created = Date.parse(u.metadata.creationTime);
      const active = Date.parse(u.metadata.lastRefreshTime ?? u.metadata.lastSignInTime ?? "") || created;
      users.push({
        uid: u.uid, email: u.email, name: u.displayName,
        provider: u.providerData[0]?.providerId ?? "anonymous",
        createdAt: created, lastActiveAt: active,
      });
    }
    pageToken = page.pageToken;
  } while (pageToken);

  const boards = new Map<string, Record<string, ScoreboardEntry>>();
  const profiles = new Map<string, unknown>();
  for (const doc of (await meta).docs) {
    const uid = doc.ref.parent.parent?.id;
    if (!uid) continue;
    if (doc.id === "scoreboard") boards.set(uid, (doc.get("puzzles") ?? {}) as Record<string, ScoreboardEntry>);
    if (doc.id === "profile") profiles.set(uid, doc.data());
  }
  return users.map((u) => ({ ...u, profile: profiles.get(u.uid), board: boards.get(u.uid) ?? null }));
}
