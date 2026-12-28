# Puzzle Solvers Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Show who has completed a puzzle, right after solving it and from the puzzle's ⋮ menu.

**Architecture:** `buildCommunity` already has every player's marks; it also returns per-puzzle counts and names. The
3-hour job writes them as one public document, `community/puzzles`. The app reads that document only when a card or
dialog opens, and keeps the last copy on the device.

**Tech Stack:** TypeScript, React 19, Firebase Functions v2, Firestore, Vitest.

**Spec:** `docs/superpowers/specs/2026-12-26-puzzle-solvers-design.md`

## Global Constraints

- No uid, email or Google name in the public document; hidden and unnamed players are only counted.
- At most 10 names per puzzle, latest solve first, never numbered.
- Never shown on drafts; admins see it on published puzzles. Nothing new on screen while solving.
- No sentence that can be false: the count sentence is «پیش از این، ۳ نفر این جدول را کامل کرده‌اند» instead of the spec's
  «۳ نفر دیگر هم…», because someone who cleared a puzzle and solved it again is already in the count.
- `community/puzzles` is written after the state, so its failure can't stop the weekly points.

## Review Focus

- Clearing and solving a puzzle again: the server already counts this player.
- Letters arriving from the cloud can complete a puzzle: confetti as today, no card.
- A player writes their own `solvedAt`: a future or non-numeric value must not break or win the order.
- A stored or downloaded copy that is damaged, old or missing: the card still opens.
- A name the player shares with someone else must not be marked «(شما)» before their own solve was counted.

### Task 1: Server document

**Files:** `functions/src/community.ts`, `functions/src/communityJob.ts` and their tests.

**Produces:** `PuzzleSolvers { players: number; solved: number; names: PublicName[] }`,
`PublicName { name: string; emoji: string }`, `buildCommunity(...).solvers: Record<puzzleId, PuzzleSolvers>` (only
puzzles with a player), `CommunityIo.writeSolvers(solvers, now)`. Document:
`{ schema: 1, generatedAt: number, puzzles: string }`, where `puzzles` is the JSON text of `solvers`.

- [ ] Failing tests: counts and order; ten-name limit; hidden and unnamed counted but not named; merged guest counted
  once; cleared puzzle still solved; hostile `solvedAt`; no uid; job order `writeStandings, writeSummary, writeState, writeSolvers`.
- [ ] Implement; `npm --prefix functions test` and `run build` pass; commit.

### Task 2: App data

**Files:** create `app/puzzleSolvers.ts`, `test/puzzleSolvers.test.ts`.

**Produces:** `StoredSolvers { fetchedAt; generatedAt; puzzles: Record<string, PuzzleSolvers> }`,
`loadSolvers(): StoredSolvers | null`, `refreshSolvers(): Promise<StoredSolvers | null>`.
Storage key `persian-crossword-solvers`; a copy younger than one hour is not downloaded again; any failure returns the old copy.

- [ ] Failing tests: download and keep; skip under an hour; old copy when offline, missing or damaged; damaged storage.
- [ ] Implement; tests pass; commit.

### Task 3: Card, dialog and texts

**Files:** create `app/components/PuzzleInfoDialog.tsx`, `test/puzzleInfoDialog.test.tsx`; change `app/pages/SolverPage.tsx`,
`app/pages/HomePage.tsx` (export `formatDate`), `app/styles.css`, `app/whatsNew.ts`, `public/privacy.html`, `CLAUDE.md`,
`test/app.test.tsx`.

**Produces:** `PuzzleInfoDialog({ id, json, solvedNow, onClose, onHome })`.

- [ ] Failing tests for each sentence in the spec, the own name, offline, Escape; in `app.test.tsx`: the last letter opens
  the card, opening a solved puzzle or a cloud update doesn't, the menu opens the dialog, a draft has neither.
- [ ] Implement; full suite, typecheck, build pass; commit.
- [ ] Look at 375 and 1280 px against the emulators.
