// Writes app-dist/sw.js: the service worker (scripts/serviceWorker.js) plus the list of files the
// web app needs to open without internet. Runs after `vite build` (npm run build).
import { createHash } from "node:crypto";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";

const OUT_DIR = "app-dist";

// Admin tools need the internet anyway, and the old-browser bundle would double the download.
const SKIP = /-legacy-|^(AdminPage|DraftPage|adminApi|useDrafts|pdf)\b|\.wasm$/;

export function offlineFiles(assetNames: readonly string[]): string[] {
  return assetNames.filter((name) => !SKIP.test(name)).sort().map((name) => `./assets/${name}`);
}

export function serviceWorkerSource(page: string, files: readonly string[]): string {
  const version = createHash("sha256").update(JSON.stringify([page, files])).digest("hex").slice(0, 12);
  const template = readFileSync(new URL("./serviceWorker.js", import.meta.url), "utf8");
  return [
    `const VERSION = ${JSON.stringify(version)};`,
    `const FILES = ${JSON.stringify(files)};`,
    `const PAGE = ${JSON.stringify(page)};`,
    template,
  ].join("\n");
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const files = offlineFiles(readdirSync(`${OUT_DIR}/assets`));
  writeFileSync(`${OUT_DIR}/sw.js`, serviceWorkerSource(readFileSync(`${OUT_DIR}/index.html`, "utf8"), files));
  console.log(`Wrote ${OUT_DIR}/sw.js (${files.length} files for offline use).`);
}
