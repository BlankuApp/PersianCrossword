import { useEffect, useRef, useState } from "react";

const MAX_SEEDS = 5;

/** A word the player just got right; a new `key` each time. */
export interface WordBurst {
  readonly key: number;
  readonly cellKeys: readonly string[];
}

interface PuzzleScoreProps {
  /** This puzzle's points right now (percent of right letters, doubled for a special puzzle). */
  readonly points: number;
  readonly burst: WordBurst | null;
  /** The last change was the player's own letter: keep new points for the next finished word. */
  readonly waitForWord: boolean;
  readonly boardRef: React.RefObject<HTMLDivElement | null>;
}

// The number waits for a finished word: seeds then fly from the word to the counter, which
// counts up as they land. Points lost (a letter removed) show at once, and so does any change
// when `waitForWord` is off (a cloud update, another puzzle, the solved puzzle).
export function PuzzleScore({ points, burst, waitForWord, boardRef }: PuzzleScoreProps) {
  const [shown, setShown] = useState(points);
  const dotRef = useRef<HTMLSpanElement>(null);
  const burstKeyRef = useRef(burst?.key);
  const shownRef = useRef(shown);
  shownRef.current = shown;
  const pointsRef = useRef(points);
  pointsRef.current = points;

  useEffect(() => {
    const isNewWord = burst !== null && burst.key !== burstKeyRef.current;
    burstKeyRef.current = burst?.key;
    if (!isNewWord) {
      setShown((s) => (waitForWord ? Math.min(s, points) : points));
      return;
    }
    const dot = dotRef.current;
    const cells = burst.cellKeys
      .map((key) => boardRef.current?.querySelector<HTMLElement>(`[data-cell-key="${key}"]`))
      .filter((cell) => cell != null);
    const seeds = Math.min(points - shownRef.current, MAX_SEEDS, cells.length);
    // jsdom (tests) has neither matchMedia nor Element.animate.
    if (seeds <= 0 || !dot?.animate || window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      setShown(points);
      return;
    }
    cells.forEach((cell, i) =>
      cell.animate([{ transform: "scale(1)" }, { transform: "scale(1.12)" }, { transform: "scale(1)" }], { duration: 420, delay: i * 50 }),
    );
    const to = dot.getBoundingClientRect();
    for (let i = 0; i < seeds; i++) {
      const from = cells[Math.floor((i * cells.length) / seeds)]!.getBoundingClientRect();
      const x = from.left + from.width / 2;
      const y = from.top + from.height / 2;
      const seed = document.createElement("span");
      seed.className = "score-seed";
      seed.style.left = `${x}px`;
      seed.style.top = `${y}px`;
      document.body.append(seed);
      const dx = to.left + to.width / 2 - x;
      const dy = to.top + to.height / 2 - y;
      seed.animate(
        [
          { transform: "translate(-50%, -50%) scale(0.4)", opacity: 0 },
          { transform: "translate(-50%, calc(-50% - 12px)) scale(1.25)", opacity: 1, offset: 0.3 },
          { transform: `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px)) scale(0.8)`, opacity: 1 },
        ],
        { duration: 700, delay: 300 + i * 220, easing: "ease-in", fill: "backwards" },
      ).onfinish = () => {
        seed.remove();
        setShown((s) => (i === seeds - 1 ? pointsRef.current : Math.min(pointsRef.current, s + 1)));
        dot.animate([{ transform: "scale(1)" }, { transform: "scale(1.5)" }, { transform: "scale(1)" }], { duration: 220 });
      };
    }
  }, [points, burst, waitForWord, boardRef]);

  const text = shown.toLocaleString("fa-IR");
  return (
    <span className="puzzle-score" title="امتیاز این جدول" aria-label={`امتیاز این جدول: ${text}`}>
      <span ref={dotRef} className="puzzle-score-dot" aria-hidden="true" />
      {text}
    </span>
  );
}
