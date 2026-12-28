import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it, vi } from "vitest";
import { offlineFiles, serviceWorkerSource } from "../scripts/buildServiceWorker.ts";

const HOME = "https://blankuapp.github.io/PersianCrossword/";
const FILE = `${HOME}assets/index-abc.js`;

/** Runs the built worker against an in-memory cache storage. */
function startWorker(fetchMock: (request: { url: string }) => Promise<Response>) {
  const stores = new Map<string, Map<string, Response>>([["persian-crossword-app-old", new Map()], ["another-site", new Map()]]);
  const handlers: Record<string, (event: unknown) => void> = {};
  const caches = {
    open: async (name: string) => {
      const store = stores.get(name) ?? new Map<string, Response>();
      stores.set(name, store);
      return {
        addAll: async (urls: string[]) => urls.forEach((url) => store.set(url, new Response("saved file"))),
        put: async (url: string, response: Response) => void store.set(url, response),
      };
    },
    keys: async () => [...stores.keys()],
    delete: async (name: string) => stores.delete(name),
    match: async (url: string, { cacheName }: { cacheName: string }) => stores.get(cacheName)?.get(url)?.clone(),
  };
  const self = {
    location: { href: `${HOME}sw.js` },
    addEventListener: (type: string, handler: (event: unknown) => void) => (handlers[type] = handler),
    skipWaiting: async () => {},
  };
  runInNewContext(serviceWorkerSource("saved page", ["./assets/index-abc.js"]), {
    self, caches, fetch: fetchMock, Response, URL, setTimeout: (run: () => void, ms: number) => setTimeout(run, ms),
  });
  return {
    stores,
    async run(type: "install" | "activate") {
      let work: Promise<unknown> | undefined;
      handlers[type]!({ waitUntil: (promise: Promise<unknown>) => (work = promise) });
      await work;
    },
    fetch(url: string, mode = "cors", method = "GET"): Promise<Response> | undefined {
      let reply: Promise<Response> | undefined;
      handlers.fetch!({ request: { url, mode, method }, respondWith: (promise: Promise<Response>) => (reply = promise) });
      return reply;
    },
  };
}

const offline = async () => { throw new TypeError("Failed to fetch"); };

describe("service worker", () => {
  afterEach(() => vi.useRealTimers());

  it("opens the saved page and files without internet", async () => {
    const worker = startWorker(offline);
    await worker.run("install");
    expect(await (await worker.fetch(HOME, "navigate"))!.text()).toBe("saved page");
    expect(await (await worker.fetch(FILE))!.text()).toBe("saved file");
  });

  it("prefers the page from the network, but not a server error", async () => {
    const reply = vi.fn(async () => new Response("new page"));
    const worker = startWorker(reply);
    await worker.run("install");
    expect(await (await worker.fetch(HOME, "navigate"))!.text()).toBe("new page");
    reply.mockResolvedValue(new Response("down", { status: 503 }));
    expect(await (await worker.fetch(HOME, "navigate"))!.text()).toBe("saved page");
  });

  it("stops waiting for a network that hangs", async () => {
    vi.useFakeTimers();
    const worker = startWorker(() => new Promise(() => {}));
    await worker.run("install");
    const reply = worker.fetch(HOME, "navigate")!;
    await vi.advanceTimersByTimeAsync(4000);
    expect(await (await reply).text()).toBe("saved page");
  });

  it("leaves other pages, other sites and uploads to the browser", () => {
    const worker = startWorker(offline);
    expect(worker.fetch(`${HOME}privacy.html`, "navigate")).toBeUndefined();
    expect(worker.fetch("https://firestore.googleapis.com/x")).toBeUndefined();
    expect(worker.fetch(HOME, "navigate", "POST")).toBeUndefined();
  });

  it("deletes only this app's old caches", async () => {
    const worker = startWorker(offline);
    await worker.run("install");
    await worker.run("activate");
    const names = [...worker.stores.keys()];
    expect(names).toContain("another-site");
    expect(names.filter((name) => name.startsWith("persian-crossword-app-"))).toHaveLength(1);
    expect(names).not.toContain("persian-crossword-app-old");
  });

  it("skips admin and old-browser files", () => {
    expect(
      offlineFiles(["index-a.js", "vazirmatn-a.woff2", "index-legacy-a.js", "AdminPage-a.js", "pdf.worker.min-a.mjs", "pdf-a.js", "jbig2-a.wasm"]),
    ).toEqual(["./assets/index-a.js", "./assets/vazirmatn-a.woff2"]);
  });
});
