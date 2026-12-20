// Writes every published puzzle pack into app-dist/puzzle-seed.json, so the Android app has
// puzzles on a first launch that can't reach Firebase (app/puzzleSync.ts loads it). JSON only:
// images stay in Storage. Run after `vite build` and before `cap sync` (npm run android:build).
//
// Fails rather than write a partial seed: an APK must not ship with stale or missing puzzles.
import { existsSync, writeFileSync } from "node:fs";
import type { CatalogDoc } from "../shared/cloudPuzzles.ts";
import { initAdmin } from "./firebaseAdmin.ts";

const OUT_DIR = "app-dist";

async function main(): Promise<void> {
  if (!existsSync(OUT_DIR)) throw new Error(`${OUT_DIR}/ not found: run the app build first.`);
  const { db } = initAdmin();

  const catalog = (await db.doc("catalog/index").get()).data() as CatalogDoc | undefined;
  if (catalog?.schema !== 2) throw new Error("No published catalog (schema 2) found.");

  const packs: Record<string, unknown> = {};
  let count = 0;
  for (const packId of Object.keys(catalog.packs)) {
    const pack = (await db.doc(`puzzlePacks/${packId}`).get()).data();
    if (!pack) throw new Error(`Pack ${packId} is in the catalog but has no document.`);
    packs[packId] = pack;
    count += Object.keys((pack.puzzles ?? {}) as object).length;
  }
  if (!count) throw new Error("The catalog holds no puzzles.");

  const out = `${OUT_DIR}/puzzle-seed.json`;
  writeFileSync(out, JSON.stringify({ builtAt: Date.now(), packs }));
  console.log(`Wrote ${count} puzzles (${Object.keys(packs).length} packs) to ${out}.`);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exitCode = 1;
});
