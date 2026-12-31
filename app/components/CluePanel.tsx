import { ArrowDown, ArrowLeft, Delete, EllipsisVertical, Flag, Lightbulb, Pencil, Search, WandSparkles, X } from "lucide-react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { normalizePersianText, splitPersianGraphemes, type Coord, type Direction, type Slot } from "../../src/index";
import { buildLetterTray, sameCoord, type TrayTile } from "../crosswordUi";
import { ClueAiButton } from "./ClueAiDialog";
import { SHAKE_FRAMES } from "./CrosswordBoard";
import { LetterGlyph } from "./LetterGlyph";

interface ActiveClueProps {
  readonly slots: { readonly across?: Slot | undefined; readonly down?: Slot | undefined };
  readonly activeDirection?: Direction | undefined;
  readonly showTray?: boolean;
  readonly getCellValue?: (coord: Coord) => string | undefined;
  readonly onCellChange?: (coord: Coord, value: string | null, clearCoord?: Coord) => void;
  readonly isDebugMode?: boolean;
  readonly onSaveClue?: (slot: Slot, newClue: string, newAnswer?: readonly string[]) => Promise<void>;
  readonly onReportClue?: (slot: Slot) => void;
  readonly onFillAnswer?: (slot: Slot) => void;
  readonly checkMode?: boolean;
  readonly getSolutionValue?: (coord: Coord) => string | undefined;
  readonly getRemovedHintTileIds?: (slotId: Slot["id"]) => readonly string[] | undefined;
  readonly onRemoveHintTile?: (slotId: Slot["id"], tileId: string) => void;
  /** Tapping anywhere on a clue, its letters and the space around them too, makes its word the active one. */
  readonly onSelectDirection?: ((direction: Direction) => void) | undefined;
  /** Also the full keyboard: the box that gets the next letter; tapping a box asks for it, erasing its letter. */
  readonly typingCoord?: Coord | undefined;
  readonly onSelectBox?: ((coord: Coord, direction: Direction) => void) | undefined;
}
interface ClueBlockProps {
  readonly slot: Slot;
  readonly isActive: boolean;
  readonly showTray?: boolean | undefined;
  readonly getCellValue?: ((coord: Coord) => string | undefined) | undefined;
  readonly onCellChange?: ((coord: Coord, value: string | null, clearCoord?: Coord) => void) | undefined;
  readonly isDebugMode?: boolean | undefined;
  readonly onSaveClue?: ((slot: Slot, newClue: string, newAnswer?: readonly string[]) => Promise<void>) | undefined;
  readonly onReportClue?: ((slot: Slot) => void) | undefined;
  readonly onFillAnswer?: ((slot: Slot) => void) | undefined;
  readonly checkMode?: boolean | undefined;
  readonly getSolutionValue?: ((coord: Coord) => string | undefined) | undefined;
  readonly removedHintTileIds?: readonly string[] | undefined;
  readonly onRemoveHintTile?: ActiveClueProps["onRemoveHintTile"];
  readonly onSelectDirection?: ActiveClueProps["onSelectDirection"];
  readonly typingCoord?: Coord | undefined;
  readonly onSelectBox?: ActiveClueProps["onSelectBox"];
}

interface DragState {
  readonly letter: string;
  readonly sourceCoord?: Coord | undefined;
  readonly x: number;
  readonly y: number;
  readonly hoverKey: string | null;
}

function coordKey(coord: Coord): string {
  return `${coord.row},${coord.col}`;
}

const BLANK_LETTER = "_";

// Pointer travel under this is a tap, not a drag.
const TAP_SLOP_PX = 6;

export const POP_FRAMES: Keyframe[] = [
  { transform: "scale(1)" },
  { transform: "scale(1.18)" },
  { transform: "scale(1)" },
];

export function play(el: Element | null | undefined, frames: Keyframe[], duration: number): void {
  // Optional calls: jsdom (tests) has neither matchMedia nor Element.animate.
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
  el?.animate?.(frames, { duration, easing: "ease-out" });
}

const GLIDE_MS = 260;

/** Carries the active clue's colour from one clue to the other. It is only seen on the way: the block
 *  paints its own background, which stays clear until the colour arrives. */
function ClueGlide({ direction }: { readonly direction: Direction | undefined }) {
  const ref = useRef<HTMLSpanElement>(null);
  const last = useRef<{ direction: Direction | undefined; top: number; height: number } | null>(null);
  const running = useRef<Animation[]>([]);

  // On every render, because the clues' heights change with their text.
  useLayoutEffect(() => {
    const mark = ref.current;
    const block = mark?.parentElement?.querySelector<HTMLElement>(".active-clue-block-active");
    if (!mark || !block) {
      last.current = null;
      return;
    }
    const from = last.current;
    const to = { direction, top: block.offsetTop - 4, height: block.offsetHeight + 8 };
    last.current = to;
    if (!from || from.direction === direction) return;
    // Switched again on the way: go on from where the colour is now.
    const moving = running.current.some((a) => a.playState === "running");
    const start = moving ? { top: mark.offsetTop, height: mark.offsetHeight } : from;
    running.current.forEach((a) => a.cancel());
    running.current = [];
    if (!mark.animate || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    const frame = (box: { top: number; height: number }) => ({ top: `${box.top}px`, height: `${box.height}px`, opacity: 1 });
    const clear = { backgroundColor: "transparent", boxShadow: "none" };
    running.current = [
      mark.animate([frame(start), frame(to)], { duration: GLIDE_MS, easing: "cubic-bezier(0.3, 0, 0.2, 1)" }),
      block.animate([clear, clear], { duration: GLIDE_MS }),
    ];
  });

  return <span ref={ref} className="active-clue-glide" aria-hidden="true" />;
}

export function ActiveClue({
  slots,
  activeDirection,
  showTray,
  getCellValue,
  onCellChange,
  isDebugMode,
  onSaveClue,
  onReportClue,
  onFillAnswer,
  checkMode,
  getSolutionValue,
  getRemovedHintTileIds,
  onRemoveHintTile,
  onSelectDirection,
  typingCoord,
  onSelectBox,
}: ActiveClueProps) {
  if (!slots.across && !slots.down) {
    return (
      <section className="active-clue" aria-label="پرسش فعال" aria-live="polite">
        <p>یک خانه سفید را انتخاب کنید.</p>
      </section>
    );
  }

  function handleClick(event: React.MouseEvent<HTMLElement>): void {
    const target = event.target as Element;
    // Not the clue's menu, nor a dialog opened from it (React events bubble out of portals too);
    // the full keyboard's boxes choose the word themselves, in onSelectBox.
    if (!event.currentTarget.contains(target) || target.closest(".active-clue-head-actions, .solution-modal-backdrop")) return;
    if (onSelectBox && target.closest(".word-cell")) return;
    // The panel's own padding belongs to the nearest clue.
    const blocks = [...event.currentTarget.querySelectorAll<HTMLElement>(".active-clue-block")];
    const block = target.closest<HTMLElement>(".active-clue-block")
      ?? blocks.find((el) => event.clientY < el.getBoundingClientRect().bottom + 2)
      ?? blocks[blocks.length - 1];
    const direction = block?.dataset.direction as Direction | undefined;
    if (direction && direction !== activeDirection) onSelectDirection?.(direction);
  }

  return (
    <section
      className={`active-clue${onSelectBox ? " active-clue-painted" : ""}${onSelectDirection ? " active-clue-pickable" : ""}`}
      aria-label="پرسش فعال"
      aria-live="polite"
      onClick={handleClick}
    >
      {onSelectBox ? <ClueGlide direction={activeDirection} /> : null}
      {slots.across ? (
        <ClueBlock
          slot={slots.across}
          isActive={activeDirection === "across"}
          showTray={showTray}
          getCellValue={getCellValue}
          onCellChange={onCellChange}
          isDebugMode={isDebugMode}
          onSaveClue={onSaveClue}
          onReportClue={onReportClue}
          onFillAnswer={onFillAnswer}
          checkMode={checkMode}
          getSolutionValue={getSolutionValue}
          removedHintTileIds={getRemovedHintTileIds?.(slots.across.id)}
          onRemoveHintTile={onRemoveHintTile}
          onSelectDirection={onSelectDirection}
          typingCoord={typingCoord}
          onSelectBox={onSelectBox}
        />
      ) : null}
      {slots.down ? (
        <ClueBlock
          slot={slots.down}
          isActive={activeDirection === "down"}
          showTray={showTray}
          getCellValue={getCellValue}
          onCellChange={onCellChange}
          isDebugMode={isDebugMode}
          onSaveClue={onSaveClue}
          onReportClue={onReportClue}
          onFillAnswer={onFillAnswer}
          checkMode={checkMode}
          getSolutionValue={getSolutionValue}
          removedHintTileIds={getRemovedHintTileIds?.(slots.down.id)}
          onRemoveHintTile={onRemoveHintTile}
          onSelectDirection={onSelectDirection}
          typingCoord={typingCoord}
          onSelectBox={onSelectBox}
        />
      ) : null}
    </section>
  );
}

function ClueBlock({
  slot,
  isActive,
  showTray,
  getCellValue,
  onCellChange,
  isDebugMode,
  onSaveClue,
  onReportClue,
  onFillAnswer,
  checkMode,
  getSolutionValue,
  removedHintTileIds,
  onRemoveHintTile,
  onSelectDirection,
  typingCoord,
  onSelectBox,
}: ClueBlockProps) {
  const trayTiles = useMemo(() => (showTray ? buildLetterTray(slot) : []), [slot, showTray]);
  const cellValues = useMemo(
    () => slot.cells.map((c) => getCellValue?.(c)),
    [slot, getCellValue],
  );
  // A real tile is used up once every box that needs its letter already holds it.
  const answerLetters = slot.answer ? splitPersianGraphemes(slot.answer) : [];
  const isUsedUp = (letter: string) =>
    answerLetters.every((l, i) => l !== letter || normalizePersianText(cellValues[i] ?? "") === normalizePersianText(l));
  const isTileDisabled = (tile: TrayTile) =>
    tile.isDecoy ? !!removedHintTileIds?.includes(tile.id) : isUsedUp(tile.letter);
  const remainingDecoys = trayTiles.filter((tile) => tile.isDecoy && !isTileDisabled(tile));
  const correctness = useMemo(
    () =>
      slot.cells.map((coord, i) => {
        const value = cellValues[i];
        if (!checkMode || !getSolutionValue || !value) return undefined;
        return normalizePersianText(value) === normalizePersianText(getSolutionValue(coord) ?? "")
          ? "correct"
          : "incorrect";
      }),
    [slot, cellValues, checkMode, getSolutionValue],
  );
  // Letters the AI may rely on: wrong ones (when the solution is known) are sent as unknown,
  // so "solved" means filled in correctly and the explained answer is never empty.
  const aiLetters = useMemo(() => {
    const solution = slot.cells.map((c) => getSolutionValue?.(c));
    const hasSolution = solution.every(Boolean);
    return cellValues.map((v, i) =>
      v && (!hasSolution || normalizePersianText(v) === normalizePersianText(solution[i]!)) ? v : undefined,
    );
  }, [slot, cellValues, getSolutionValue]);
  const [isEditOpen, setIsEditOpen] = useState(false);
  const [draftClue, setDraftClue] = useState("");
  const [draftAnswer, setDraftAnswer] = useState("");
  const [isSavingClue, setIsSavingClue] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [drag, setDrag] = useState<DragState | null>(null);
  const rowRef = useRef<HTMLDivElement>(null);
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    function outside(event: PointerEvent) {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    }
    function escape(event: KeyboardEvent) {
      if (event.key === "Escape") { setMenuOpen(false); menuButtonRef.current?.focus(); }
    }
    document.addEventListener("pointerdown", outside);
    window.addEventListener("keydown", escape);
    return () => { document.removeEventListener("pointerdown", outside); window.removeEventListener("keydown", escape); };
  }, [menuOpen]);

  // A tapped tile lands in the first empty box at or after `from` (wrapping around), so boxes
  // already filled — by this word or a crossing one — are skipped. The grid selection never
  // moves: moving it would swap the crossing clue and shift the panel under the finger.
  const [targetFrom, setTargetFrom] = useState({ slotId: slot.id, index: 0 });
  const from = targetFrom.slotId === slot.id ? targetFrom.index : 0;
  const emptyIndexes = cellValues.flatMap((v, i) => (v ? [] : [i]));
  const targetIndex = emptyIndexes.find((i) => i >= from) ?? emptyIndexes[0];
  const firstEmptyIndex = emptyIndexes[0];
  const hintCoord = firstEmptyIndex === undefined ? undefined : slot.cells[firstEmptyIndex];
  const hintLetter = hintCoord ? getSolutionValue?.(hintCoord) : undefined;

  function placeTile(letter: string): void {
    if (targetIndex === undefined) {
      play(rowRef.current, SHAKE_FRAMES, 320);
      return;
    }
    const coord = slot.cells[targetIndex]!;
    onCellChange?.(coord, letter);
    setTargetFrom({ slotId: slot.id, index: targetIndex + 1 });
    play(rowRef.current?.children[targetIndex], POP_FRAMES, 220);
    play(document.querySelector(`[data-cell-key="${coordKey(coord)}"]`), POP_FRAMES, 220);
  }

  // Tapping a box aims the next tile at it, clearing it first if it holds a letter.
  function aimAt(index: number): void {
    if (cellValues[index]) onCellChange?.(slot.cells[index]!, null);
    setTargetFrom({ slotId: slot.id, index });
  }

  function clearLastLetter(): void {
    const last = cellValues.map(Boolean).lastIndexOf(true);
    if (last >= 0) aimAt(last);
  }

  function giveHint(): void {
    if (remainingDecoys.length > 0) {
      const decoy = remainingDecoys[Math.floor(Math.random() * remainingDecoys.length)]!;
      onRemoveHintTile?.(slot.id, decoy.id);
      return;
    }
    if (hintCoord && hintLetter) onCellChange?.(hintCoord, hintLetter);
  }

  function startTileDrag(event: React.PointerEvent, letter: string, onTap: () => void, sourceCoord?: Coord): void {
    event.preventDefault();
    const startX = event.clientX;
    const startY = event.clientY;
    let moved = false;

    function hoveredCell(ev: PointerEvent): HTMLElement | null {
      return (ev.target as Element | null)?.closest<HTMLElement>("[data-coord]") ??
        (document.elementFromPoint(ev.clientX, ev.clientY)?.closest<HTMLElement>("[data-coord]") ?? null);
    }

    function onMove(ev: PointerEvent): void {
      if (!moved && Math.hypot(ev.clientX - startX, ev.clientY - startY) < TAP_SLOP_PX) return;
      moved = true;
      const cell = hoveredCell(ev);
      setDrag({ letter, sourceCoord, x: ev.clientX, y: ev.clientY, hoverKey: cell?.dataset.coord ?? null });
    }

    function onEnd(ev: PointerEvent): void {
      if (!moved) {
        cleanup();
        onTap();
        // The tapped letter goes away or is switched off, so a mouse sends no click for the panel to see.
        if (showTray && !isActive) onSelectDirection?.(slot.direction);
        return;
      }
      const cell = hoveredCell(ev);
      const targetKey = cell?.dataset.coord ?? null;
      const sourceKey = sourceCoord ? coordKey(sourceCoord) : null;
      if (targetKey && targetKey !== sourceKey) {
        const [row, col] = targetKey.split(",").map(Number);
        onCellChange?.({ row: row!, col: col! }, letter, sourceCoord);
      } else if (!targetKey && sourceCoord) {
        onCellChange?.(sourceCoord, null);
      }
      cleanup();
    }

    function cleanup(): void {
      document.removeEventListener("pointermove", onMove);
      document.removeEventListener("pointerup", onEnd);
      document.removeEventListener("pointercancel", cleanup);
      setDrag(null);
    }

    document.addEventListener("pointermove", onMove);
    document.addEventListener("pointerup", onEnd);
    document.addEventListener("pointercancel", cleanup);
  }

  const handleGoogleSearch = () => {
    const searchQuery = `${slot.clue} در جدول`;
    const googleUrl = `https://www.google.com/search?q=${encodeURIComponent(searchQuery)}`;
    window.open(googleUrl, "_blank");
  };

  // The answer as the admin edits it: one letter per cell, "_" for a cell without one.
  function currentAnswer(): string {
    return slot.cells.map((c) => getSolutionValue?.(c) || BLANK_LETTER).join("");
  }

  function openEditModal(): void {
    setDraftClue(slot.clue);
    setDraftAnswer(currentAnswer());
    setSaveError(null);
    setIsEditOpen(true);
  }

  function closeEditModal(): void {
    setIsEditOpen(false);
  }

  async function handleSaveClick(): Promise<void> {
    if (!onSaveClue) return;
    // ZWNJ would glue itself to a letter as one grapheme; spaces aren't letters.
    const letters = splitPersianGraphemes(draftAnswer.replace(/[\s\u200C]/g, ""));
    if (letters.length !== slot.cells.length) {
      setSaveError(`پاسخ باید ${slot.cells.length.toLocaleString("fa-IR")} حرف باشد.`);
      return;
    }
    const answerChanged = letters.join("") !== splitPersianGraphemes(currentAnswer()).join("");
    setIsSavingClue(true);
    setSaveError(null);
    try {
      await onSaveClue(slot, draftClue, answerChanged ? letters.map((l) => (l === BLANK_LETTER ? "" : l)) : undefined);
      setIsEditOpen(false);
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : String(e));
    } finally {
      setIsSavingClue(false);
    }
  }

  useEffect(() => {
    if (!isEditOpen) return;
    function onKey(e: KeyboardEvent): void {
      if (e.key === "Escape") closeEditModal();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isEditOpen]);

  const isSolved = aiLetters.every(Boolean);
  // Solved against a known answer, not merely full: only then are the tray's letters done with.
  const isAnswered = isSolved && slot.cells.every((c) => getSolutionValue?.(c));
  const canGiveHint = !isAnswered && (remainingDecoys.length > 0
    ? !!onRemoveHintTile
    : !!hintLetter && !!onCellChange);

  return (
    <div
      className={`active-clue-block${isActive ? ` active-clue-block-active active-clue-block-active-${slot.direction}` : ""}`}
      data-direction={slot.direction}
    >
      <div className="active-clue-head">
        <p
          className={onSelectDirection ? "active-clue-pick" : undefined}
          {...(onSelectDirection
            ? {
                role: "button",
                tabIndex: 0,
                "aria-pressed": isActive,
                onKeyDown: (event: React.KeyboardEvent) => {
                  if (event.key !== "Enter" && event.key !== " ") return;
                  event.preventDefault();
                  onSelectDirection(slot.direction);
                },
              }
            : {})}
        >
          <span className={`active-clue-label active-clue-label-${slot.direction}`}>
            {slot.direction === "across" ? <ArrowLeft aria-hidden="true" /> : <ArrowDown aria-hidden="true" />}
            {slot.groupNum.toLocaleString("fa-IR")} {slot.direction === "across" ? "افقی" : "عمودی"}
          </span>{" "}
          <span>{slot.clue}</span>
        </p>
        <div className="active-clue-head-actions" ref={menuRef}>
          <button ref={menuButtonRef} type="button" className="clue-icon-btn" onClick={() => setMenuOpen((open) => !open)} aria-label="گزینه‌های پرسش" aria-expanded={menuOpen} aria-haspopup="true">
            <EllipsisVertical size={20} aria-hidden="true" />
          </button>
          <div hidden={!menuOpen} className={`toolbar-menu clue-actions-menu${menuOpen ? " toolbar-menu-open" : ""}`}>
            {!isSolved ? <button type="button" onClick={() => { handleGoogleSearch(); setMenuOpen(false); }}><Search size={18} aria-hidden="true" /><span>جستجو در گوگل</span></button> : null}
            {isSolved ? <button type="button" onClick={() => { window.open(`https://vajehyab.com/?q=${encodeURIComponent(aiLetters.join(""))}&d=`, "_blank", "noopener,noreferrer"); setMenuOpen(false); }}><Search size={18} aria-hidden="true" /><span>جستجو در واژه‌یاب</span></button> : null}
            <ClueAiButton clue={slot.clue} isSolved={isSolved} cellValues={aiLetters} answer={aiLetters.join("")} trayLetters={trayTiles.map((t) => t.letter)} onStart={() => setMenuOpen(false)} />
            {onFillAnswer && !isAnswered && slot.cells.every((c) => getSolutionValue?.(c)) ? <button type="button" onClick={() => { setMenuOpen(false); onFillAnswer(slot); }}><WandSparkles size={18} aria-hidden="true" /><span>جایگذاری پاسخ</span></button> : null}
            {onReportClue ? <button type="button" aria-label="گزارش خطای این پرسش" onClick={() => { setMenuOpen(false); onReportClue(slot); }}><Flag size={18} aria-hidden="true" /><span>گزارش خطای پرسش</span></button> : null}
            {isDebugMode ? <button type="button" title="ویرایش متن پرسش (دیباگ)" onClick={() => { setMenuOpen(false); openEditModal(); }}><Pencil size={18} aria-hidden="true" /><span>ویرایش پرسش</span></button> : null}
          </div>
        </div>
      </div>
      {isDebugMode && isEditOpen ? (
        <div
          className="solution-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="ویرایش متن پرسش"
          onClick={closeEditModal}
        >
          <div className="solution-modal clue-edit-modal" onClick={(e) => e.stopPropagation()}>
            <div className="solution-modal-header">
              <h2>ویرایش متن پرسش</h2>
              <div className="solution-modal-actions">
                <button
                  type="button"
                  className="solution-close-button"
                  onClick={closeEditModal}
                  title="بستن"
                  aria-label="بستن"
                >
                  <X size={20} aria-hidden="true" />
                </button>
              </div>
            </div>
            <textarea
              className="clue-edit-textarea"
              value={draftClue}
              onChange={(e) => setDraftClue(e.target.value)}
              rows={3}
              autoFocus
              dir="rtl"
            />
            <label className="clue-edit-answer">
              <span>پاسخ ({slot.cells.length.toLocaleString("fa-IR")} حرف، «{BLANK_LETTER}» برای خانه خالی)</span>
              <input
                className="clue-edit-textarea"
                value={draftAnswer}
                onChange={(e) => setDraftAnswer(e.target.value)}
                dir="rtl"
              />
            </label>
            {saveError ? <p className="clue-edit-error">{saveError}</p> : null}
            <div className="clue-edit-modal-footer">
              <button
                type="button"
                onClick={() => { void handleSaveClick(); }}
                disabled={isSavingClue}
              >
                {isSavingClue ? "در حال ذخیره..." : "ذخیره"}
              </button>
            </div>
          </div>
        </div>
      ) : null}
      {(showTray || onSelectBox) && slot.cells.length > 0 ? (
        <div ref={rowRef} className={`word-cells-row${onSelectBox ? " word-cells-row-fit" : ""}`} role="group" aria-label="خانه‌های کلمه انتخاب شده" data-no-back-gesture>
          {slot.cells.map((coord, i) => {
            const key = coordKey(coord);
            const value = cellValues?.[i];
            const isTarget = onSelectBox
              ? isActive && !!typingCoord && sameCoord(coord, typingCoord)
              : i === targetIndex;
            const tap = () => (onSelectBox ? onSelectBox(coord, slot.direction) : aimAt(i));
            return (
              <div
                key={key}
                className={[
                  "word-cell",
                  value ? "word-cell-filled" : "",
                  isTarget ? "word-cell-target" : "",
                  drag?.hoverKey === key ? "word-cell-drop-hover" : "",
                  correctness[i] === "correct" ? "word-cell-correct" : "",
                  correctness[i] === "incorrect" ? "word-cell-incorrect" : "",
                ].join(" ")}
                data-coord={key}
                onPointerDown={value ? (e) => startTileDrag(e, value, tap, coord) : undefined}
                onClick={value ? undefined : tap}
                style={value ? { touchAction: "none" } : undefined}
              >
                <LetterGlyph letter={value} />
              </div>
            );
          })}
          {onSelectBox ? null : (
            <div className="word-cell-actions">
              <button
                type="button"
                onClick={clearLastLetter}
                className="clue-backspace-btn"
                title="پاک کردن حرف"
                aria-label="پاک کردن آخرین حرف این پاسخ"
              >
                <Delete size={20} aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={giveHint}
                disabled={!canGiveHint}
                className="clue-hint-btn"
                title="راهنمای این پاسخ"
                aria-label="راهنمای این پاسخ"
              >
                <Lightbulb size={20} aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      ) : null}
      {showTray && !isAnswered && trayTiles.length > 0 ? (
        <div className="letter-tray" role="group" aria-label="کاشی‌های حرف" data-no-back-gesture>
          {trayTiles.map((tile) => (
            <button
              key={tile.id}
              type="button"
              className="tray-tile"
              disabled={isTileDisabled(tile)}
              aria-label={`حرف ${tile.letter}`}
              // Disabled buttons can still get pointer events, so the drag needs its own guard.
              onPointerDown={isTileDisabled(tile) ? undefined : (e) => startTileDrag(e, tile.letter, () => placeTile(tile.letter))}
              // Pointer taps are handled on pointerup; this is Enter/Space (detail 0).
              onClick={(e) => { if (e.detail === 0) placeTile(tile.letter); }}
              style={{ touchAction: "none" }}
            >
              <LetterGlyph letter={tile.letter} />
            </button>
          ))}
        </div>
      ) : null}
      {drag ? (
        <div
          className="tile-ghost tray-tile"
          aria-hidden="true"
          style={{ left: drag.x, top: drag.y }}
        >
          <LetterGlyph letter={drag.letter} />
        </div>
      ) : null}
    </div>
  );
}
