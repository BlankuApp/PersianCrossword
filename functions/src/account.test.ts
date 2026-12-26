import { beforeEach, describe, expect, it, vi } from "vitest";
import { deleteAccount } from "./account.js";

// Only the external persistence boundary is replaced.
const store = vi.hoisted(() => ({
  docs: new Map<string, Record<string, unknown>>(),
  files: new Set<string>(),
  users: new Map<string, { uid: string; email?: string; providerData: unknown[] }>(),
  failTree: null as string | null,
}));
vi.mock("firebase-admin/firestore", () => {
  const ref = (path: string) => ({
    path,
    get: async () => ({ get: (field: string) => store.docs.get(path)?.[field] }),
    delete: async () => void store.docs.delete(path),
  });
  return {
    getFirestore: () => ({
      doc: ref,
      collection: (name: string) => ({ where: (field: string, _op: string, value: unknown) => ({ get: async () => ({
        docs: [...store.docs].filter(([path, data]) => path.split("/").length === 2 && path.startsWith(`${name}/`) && data[field] === value)
          .map(([path]) => ({ ref: ref(path) })),
      }) }) }),
      recursiveDelete: async ({ path }: { path: string }) => {
        if (store.failTree === path) throw new Error("unavailable");
        for (const key of store.docs.keys()) if (key === path || key.startsWith(`${path}/`)) store.docs.delete(key);
      },
    }),
  };
});
vi.mock("firebase-admin/storage", () => ({ getStorage: () => ({ bucket: () => ({
  deleteFiles: async ({ prefix }: { prefix: string }) => {
    for (const path of store.files) if (path.startsWith(prefix)) store.files.delete(path);
  },
}) }) }));
vi.mock("firebase-admin/auth", () => ({ getAuth: () => ({
  getUsers: async (ids: { uid: string }[]) => ({ users: ids.flatMap(({ uid }) => store.users.get(uid) ?? []) }),
  deleteUser: async (uid: string) => {
    if (!store.users.delete(uid)) throw Object.assign(new Error("missing"), { code: "auth/user-not-found" });
  },
}) }));

type Request = Parameters<typeof deleteAccount.run>[0];
const run = (uid?: string) => deleteAccount.run({ data: null, ...(uid ? { auth: { uid, token: {} } } : {}) } as Request);

function seed(uid: string, email?: string, mergedFrom: unknown = []) {
  store.users.set(uid, { uid, ...(email ? { email } : {}), providerData: email ? [{}] : [] });
  store.docs.set(`users/${uid}/meta/profile`, { name: uid, mergedFrom });
  store.docs.set(`users/${uid}/progress/p1`, { v: 1 });
  store.docs.set(`aiUsage/${uid}`, { count: 1 });
  store.docs.set(`supportUsage/threads_${uid}`, { count: 1 });
  store.docs.set(`supportUsage/replies_${uid}`, { count: 1 });
  store.docs.set(`supportThreads/${uid}T`, { ownerUid: uid });
  store.docs.set(`supportThreads/${uid}T/messages/m1`, { text: "hi" });
  store.files.add(`support/${uid}/${uid}T/m1`);
}
const left = (uid: string) => [...store.docs.keys(), ...store.files, ...store.users.keys()].filter((key) => key.includes(uid)).length;

beforeEach(() => {
  store.docs.clear(); store.files.clear(); store.users.clear(); store.failTree = null;
});

describe("deleteAccount", () => {
  it("needs a signed-in caller", async () => {
    await expect(run()).rejects.toMatchObject({ code: "unauthenticated" });
  });

  it("removes everything of the caller and nothing of anyone else", async () => {
    seed("owner", "a@example.com");
    seed("other", "b@example.com");
    const before = left("other");
    await run("owner");
    expect(left("owner")).toBe(0);
    expect(left("other")).toBe(before);
  });

  it("removes guests that were merged in, but never a real account named in that list", async () => {
    seed("owner", "a@example.com", ["guest", "victim", "../x", 7, "gone"]);
    seed("guest");
    seed("victim", "v@example.com");
    const before = left("victim");
    await run("owner");
    expect(left("guest")).toBe(0);
    expect(left("victim")).toBe(before);
  });

  it("keeps the sign-in when a step fails, and finishes on the next try", async () => {
    seed("owner", "a@example.com");
    store.failTree = "users/owner";
    await expect(run("owner")).rejects.toThrow();
    expect(store.users.has("owner")).toBe(true);
    store.failTree = null;
    await run("owner");
    expect(left("owner")).toBe(0);
    await expect(run("owner")).resolves.toEqual({ ok: true });
  });
});
