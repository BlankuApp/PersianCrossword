import { CloudUpload, EllipsisVertical, Eye, Keyboard, Move, X, type LucideIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { cellKey, createState, splitPersianGraphemes, type Coord, type SlotId } from "../../src/index";
import {
  getActiveSlot,
  handleCellSelection,
  isTouchDevice,
  moveByArrow,
  nextCoordInSlot,
  type Selection,
} from "../crosswordUi";
import { PRACTICE_PUZZLE, PRACTICE_SOLUTION, PRACTICE_STEPS, guideCell } from "../tutorialSteps";
import { ActiveClue } from "./CluePanel";
import { CrosswordBoard, slotCellKeys } from "./CrosswordBoard";

const fa = (n: number) => n.toLocaleString("fa-IR");

interface Tool {
  readonly icon: LucideIcon;
  readonly title: string;
  readonly body: string;
  readonly keyboardOnly?: boolean;
}

const TOOLS: readonly Tool[] = [
  {
    icon: EllipsisVertical,
    title: "سه‌نقطهٔ کنار پرسش",
    body: "جستجو در گوگل، پرسیدن از هوشواره، جایگذاری پاسخ همان کلمه و گزارش خطای پرسش.",
  },
  {
    icon: Eye,
    title: "بالای صفحهٔ جدول",
    body: "«نمایش پاسخ» کل پاسخ جدول را نشان می‌دهد. «بررسی خودکار» را هر وقت خواستید خاموش یا روشن کنید.",
  },
  {
    icon: Move,
    title: "جابه‌جا کردن حرف‌ها",
    body: "حرف را بکشید و در هر خانه‌ای رها کنید. دکمهٔ ⌫ آخرین حرف همان پاسخ را پاک می‌کند.",
  },
  {
    icon: Keyboard,
    title: "کیبورد",
    body: "حرف‌ها را تایپ کنید، با کلیدهای جهت‌نما حرکت کنید و با Space بین افقی و عمودی جابه‌جا شوید.",
    keyboardOnly: true,
  },
  {
    icon: CloudUpload,
    title: "ذخیرهٔ پیشرفت",
    body: "پاسخ‌ها خودکار ذخیره می‌شوند. با ورود به حساب، در دستگاه‌های دیگر هم از همان‌جا ادامه می‌دهید.",
  },
];

interface HelpTutorialProps {
  readonly onClose: () => void;
}

export function HelpTutorial({ onClose }: HelpTutorialProps) {
  const [isTouch] = useState(isTouchDevice);
  const [showTools, setShowTools] = useState(false);

  // Close with the Escape key (same pattern as the solution modal); Android's back button sends it too.
  useEffect(() => {
    function onKey(e: KeyboardEvent): void {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    // No close on a backdrop click: a letter dropped outside the dialog must not end the practice.
    <div className="solution-modal-backdrop" role="dialog" aria-modal="true" aria-label="راهنمای استفاده">
      <div className="solution-modal tutorial-modal" dir="rtl">
        {showTools ? (
          <>
            <Header title="ابزارهای دیگر" onClose={onClose} />
            <ul className="tutorial-tools">
              {TOOLS.filter((tool) => !tool.keyboardOnly || !isTouch).map(({ icon: Icon, title, body }) => (
                <li key={title}>
                  <Icon size={20} aria-hidden="true" />
                  <div>
                    <strong>{title}</strong>
                    <p>{body}</p>
                  </div>
                </li>
              ))}
            </ul>
            <div className="tutorial-actions">
              <button type="button" className="tutorial-primary" onClick={onClose}>
                شروع حل جدول
              </button>
              <button type="button" onClick={() => setShowTools(false)}>
                تمرین دوباره
              </button>
            </div>
          </>
        ) : (
          <Practice isTouch={isTouch} onFinish={() => setShowTools(true)} onClose={onClose} />
        )}
      </div>
    </div>
  );
}

function Header({ title, step, onClose }: { readonly title: string; readonly step?: string; readonly onClose: () => void }) {
  return (
    <div className="solution-modal-header">
      <h2>{title}</h2>
      {step ? <span className="tutorial-step">{step}</span> : null}
      <div className="solution-modal-actions">
        <button type="button" className="solution-close-button" onClick={onClose} title="بستن" aria-label="بستن">
          <X size={20} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}

interface PracticeProps {
  readonly isTouch: boolean;
  readonly onFinish: () => void;
  readonly onClose: () => void;
}

// The real board and clue panel over a tiny puzzle. Its letters live only in this component.
function Practice({ isTouch, onFinish, onClose }: PracticeProps) {
  const [stepIndex, setStepIndex] = useState(0);
  const [done, setDone] = useState(false);
  const [saved, setSaved] = useState(() => createState(PRACTICE_PUZZLE).toJSON());
  const [selection, setSelection] = useState<Selection | undefined>(undefined);
  const [removedTiles, setRemovedTiles] = useState<ReadonlyMap<SlotId, readonly string[]>>(() => new Map());
  const boardRef = useRef<HTMLDivElement>(null);

  const state = useMemo(() => createState(PRACTICE_PUZZLE, saved), [saved]);
  const step = PRACTICE_STEPS[stepIndex]!;
  const progress = { state, selection, hintUsed: removedTiles.size > 0 };
  const isDone = step.isDone(progress);
  const guide = done ? undefined : guideCell(step, progress);
  const slots = selection ? PRACTICE_PUZZLE.getSlotsForCell(selection.coord) : {};

  // Once done, a step stays done, even if the player then erases a letter or moves on.
  useEffect(() => {
    if (isDone) setDone(true);
  }, [isDone, stepIndex]);

  function setCells(cells: Readonly<Record<string, string | null>>): void {
    setSaved((current) => {
      const next: Record<string, string> = { ...current.cells };
      for (const [key, letter] of Object.entries(cells)) {
        if (letter) next[key] = letter;
        else delete next[key];
      }
      return { cells: next };
    });
  }

  function changeCell(coord: Coord, letter: string | null, clearCoord?: Coord): void {
    setCells({ [cellKey(coord)]: letter, ...(clearCoord ? { [cellKey(clearCoord)]: null } : {}) });
  }

  function nextStep(): void {
    const next = PRACTICE_STEPS[stepIndex + 1];
    if (!next) {
      onFinish();
      return;
    }
    setStepIndex(stepIndex + 1);
    setDone(false);
    if (next.start) setCells(next.start);
    // The lamp step counts only its own presses.
    if (next.id === "hint") setRemovedTiles(new Map());
    if (next.cell) {
      const slot = PRACTICE_PUZZLE.getSlotsForCell(next.cell);
      setSelection({ coord: next.cell, direction: slot.across ? "across" : "down" });
    }
    if (!isTouch) boardRef.current?.focus();
  }

  function selectCell(coord: Coord): void {
    setSelection((current) => handleCellSelection(PRACTICE_PUZZLE, coord, current));
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLElement>): void {
    if (!selection || event.ctrlKey || event.metaKey || event.altKey) return;
    const { coord } = selection;
    const active = getActiveSlot(PRACTICE_PUZZLE, selection);

    if (event.key === "Backspace") {
      event.preventDefault();
      const target = state.getCell(coord) || !active ? coord : nextCoordInSlot(active, coord, -1);
      changeCell(target, null);
      setSelection({ ...selection, coord: target });
    } else if (event.key.startsWith("Arrow")) {
      event.preventDefault();
      setSelection({ ...selection, coord: moveByArrow(PRACTICE_PUZZLE, coord, event.key) });
    } else if (event.key === " ") {
      event.preventDefault();
      // Selecting the same square again switches between its two words.
      selectCell(coord);
    } else {
      const letters = splitPersianGraphemes(event.key);
      if (letters.length !== 1) return;
      event.preventDefault();
      changeCell(coord, letters[0]!);
      if (active) setSelection({ ...selection, coord: nextCoordInSlot(active, coord, 1) });
    }
  }

  return (
    <>
      <Header
        title="راهنمای استفاده"
        step={`مرحلهٔ ${fa(stepIndex + 1)} از ${fa(PRACTICE_STEPS.length)}`}
        onClose={onClose}
      />
      <p className={`tutorial-message${done ? " tutorial-message-done" : ""}`} aria-live="polite">
        {done ? step.praise : step.message}
      </p>
      <CrosswordBoard
        boardRef={boardRef}
        puzzle={PRACTICE_PUZZLE}
        state={state}
        selection={selection}
        activeKeys={slotCellKeys(slots.across)}
        crossKeys={slotCellKeys(slots.down)}
        onCellClick={selectCell}
        onKeyDown={handleKeyDown}
        checkMode
        solutionState={PRACTICE_SOLUTION}
        guideKey={guide && cellKey(guide)}
      />
      <ActiveClue
        slots={slots}
        activeDirection={selection?.direction}
        showTray
        getCellValue={(coord) => state.getCell(coord)}
        onCellChange={changeCell}
        checkMode
        getSolutionValue={(coord) => PRACTICE_SOLUTION.getCell(coord)}
        getRemovedHintTileIds={(slotId) => removedTiles.get(slotId)}
        onRemoveHintTile={(slotId, tileId) =>
          setRemovedTiles((current) => new Map(current).set(slotId, [...(current.get(slotId) ?? []), tileId]))
        }
      />
      <div className="tutorial-actions">
        {done ? (
          <button type="button" className="tutorial-primary" onClick={nextStep}>
            ادامه
          </button>
        ) : null}
        <button type="button" onClick={onFinish}>
          رد کردن تمرین
        </button>
      </div>
    </>
  );
}
