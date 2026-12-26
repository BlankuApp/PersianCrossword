# Practice Tutorial Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task.

**Goal:** Replace the animated راهنما modal with a five-step practice puzzle and a short tools page.

**Architecture:** `HelpTutorial` renders the real `CrosswordBoard` and `ActiveClue` over an in-memory practice puzzle.
Step data and completion rules are pure and live in `app/tutorialSteps.ts`. Nothing is written to storage except the
existing "seen" key.

**Tech Stack:** React, Vitest + Testing Library. No new dependency.

**Spec:** `docs/superpowers/specs/2026-12-26-practice-tutorial-design.md`

## Global Constraints

- Copy comes from the spec. No timers, no auto-advance.
- Practice letters never reach `localStorage` or the cloud.
- `SolverPage` keeps importing `HelpTutorial` with only `onClose`.

## Review Focus

- The player fills later words early: step 3 still plants its wrong letter, step 4 still has a working lamp.
- The player solves step 4's word by hand instead of using the lamp: the step completes anyway.
- The player selects another word mid-step: the step's square is ringed.
- A tile is dropped outside the dialog: the dialog stays open.
- Android back during practice: closes the help, stays on the puzzle.

### Task 1: Practice puzzle and step rules

**Files:** rewrite `app/tutorialSteps.ts`, `test/tutorialSteps.test.ts`

**Produces:** `PRACTICE_PUZZLE: CrosswordPuzzle`, `PRACTICE_SOLUTION: CrosswordState`,
`PRACTICE_STEPS: readonly PracticeStep[]` with `{ id, message, praise, cell?, start?, isDone(progress) }`,
`PracticeProgress = { state, selection, hintUsed }`, `firstUnsolvedCell(state): Coord | undefined`

- [ ] Tests: the JSON validates and has exactly four slots; each step is not done at its start and done after its action;
  step 3 plants «خ» over a finished word; step 4 clears its word's middle letters and also accepts the solved word.
- [ ] Implement; run `npx vitest run test/tutorialSteps.test.ts`.

### Task 2: The dialog

**Files:** rewrite `app/components/HelpTutorial.tsx`; modify `app/components/CrosswordBoard.tsx` (optional `guideKey`
prop → class `cell-guide`), `app/styles.css` (replace the old tutorial block); create `test/helpTutorial.test.tsx`;
update the first-run test in `test/app.test.tsx`

- [ ] Tests: the whole practice can be completed by tapping; typing works; skip opens the tools page; practising again
  starts over; clicking the backdrop does not close; Escape does; no `persian-crossword:*` key is written.
- [ ] Implement; run the three test files.

### Task 3: Back button and news

**Files:** modify `app/router.ts`, `test/router.test.ts`, `app/whatsNew.ts` (entry dated after the newest one)

- [ ] Test: with the help open, native back sends Escape and leaves the hash alone.
- [ ] Implement; run `npm run test`, `npm run typecheck`, `npm run build`.

### Task 4: Look at it

- [ ] Browser at 360×640 and desktop: every step fits, the ring shows, drag works, the board behind is untouched.
