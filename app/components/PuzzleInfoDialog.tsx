import { useEffect, useRef, useState } from "react";
import type { CrosswordJson } from "../../src/index";
import { formatDate } from "../pages/HomePage";
import { toPersianDigits } from "../persianNumbers";
import { useProfile } from "../profile";
import { loadMirror } from "../progress";
import { loadSolvers, refreshSolvers } from "../puzzleSolvers";
import { Emoji } from "./Emoji";

const fa = (n: number) => n.toLocaleString("fa-IR");

function cardText(solved: number): string {
  // "Before this" and not "others": someone solving a puzzle again is already in the count.
  return solved > 0
    ? `پیش از این، ${fa(solved)} نفر این جدول را کامل کرده‌اند.`
    : "تا آخرین به‌روزرسانی، کسی پیش از شما این جدول را کامل نکرده بود.";
}

function aboutText(players: number, solved: number): string {
  if (players === 0) return "تا آخرین به‌روزرسانی، کسی این جدول را شروع نکرده بود.";
  if (solved === 0) return `تا آخرین به‌روزرسانی، ${fa(players)} نفر شروع کرده بودند و کسی کاملش نکرده بود.`;
  return `${fa(players)} نفر شروع کرده‌اند، ${fa(solved)} نفر کامل.`;
}

interface PuzzleInfoDialogProps {
  readonly id: string;
  readonly json: CrosswordJson;
  readonly solvedNow: boolean; // the card right after solving; otherwise "about this puzzle"
  readonly onClose: () => void;
  readonly onHome: () => void;
}

export function PuzzleInfoDialog({ id, json, solvedNow, onClose, onHome }: PuzzleInfoDialogProps) {
  const [data, setData] = useState(loadSolvers);
  const [loading, setLoading] = useState(true);
  const profile = useProfile();
  const dialogRef = useRef<HTMLDivElement>(null);
  const pressedRef = useRef(false);

  useEffect(() => dialogRef.current?.focus(), []);
  useEffect(() => {
    let open = true;
    void refreshSolvers().then((fresh) => {
      if (!open) return;
      setData(fresh);
      setLoading(false);
    });
    return () => {
      open = false;
    };
  }, []);

  const { players, solved, names } = data?.puzzles[id] ?? { players: 0, solved: 0, names: [] };
  // Names aren't unique: unless this solve was counted under this name, the same name is somebody else.
  const entry = loadMirror().entries[id];
  const counted = data !== null && entry?.solvedAt !== undefined && !entry.dirty && !profile.hidden
    && Math.max(entry.solvedAt, profile.editedAt) <= data.generatedAt;
  const ownIndex = counted ? names.findIndex(({ name, emoji }) => name === profile.name && emoji === profile.emoji) : -1;
  const uncounted = solved - names.length;

  const { newspaper, publishedAt, difficulty, author } = json.meta ?? {};
  const details = [
    ["روزنامه", newspaper], ["تاریخ", publishedAt && formatDate(publishedAt)], ["سطح", difficulty], ["طراح", author],
  ].filter((row): row is [string, string] => !!row[1]);

  return (
    <div
      className="solution-modal-backdrop"
      onClick={onClose}
      // The letter tray acts on pointerup, so the click of the tap that solved the puzzle lands here:
      // take only clicks pressed here, or made by the keyboard (detail 0).
      onPointerDownCapture={() => {
        pressedRef.current = true;
      }}
      onClickCapture={(event) => {
        if (event.detail > 0 && !pressedRef.current) event.stopPropagation();
      }}
    >
      <div
        ref={dialogRef}
        className="solution-modal confirm-modal puzzle-info"
        role="dialog"
        aria-modal="true"
        aria-labelledby="puzzle-info-title"
        dir="rtl"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key === "Escape") onClose();
        }}
      >
        <h2 id="puzzle-info-title">{solvedNow ? "آفرین، جدول کامل شد!" : "دربارهٔ این جدول"}</h2>
        {!solvedNow && details.length > 0 && (
          <dl className="meta-summary">
            {details.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{toPersianDigits(value)}</dd></div>)}
          </dl>
        )}
        {data ? (
          <p>{solvedNow ? cardText(solved) : aboutText(players, solved)}</p>
        ) : !solvedNow && (
          <p role="status">{loading ? "در حال دریافت آمار…" : "آمار این جدول الان در دسترس نیست."}</p>
        )}
        {names.length > 0 && (
          <ul className="garden-newcomers">
            {names.map(({ name, emoji }, i) => (
              <li key={i}>
                <span className="auth-avatar" aria-hidden="true"><Emoji>{emoji}</Emoji></span>
                {i === ownIndex ? `${name} (شما)` : name}
              </li>
            ))}
            {uncounted > 0 && <li>و {fa(uncounted)} نفر دیگر</li>}
          </ul>
        )}
        <div className="solution-modal-actions">
          <button type="button" className="confirm-modal-primary" onClick={onClose}>{solvedNow ? "دیدن جدول" : "بستن"}</button>
          {solvedNow && <button type="button" onClick={onHome}>فهرست جدول‌ها</button>}
        </div>
      </div>
    </div>
  );
}
