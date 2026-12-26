import { useEffect, useLayoutEffect, useState } from "react";
import { ArrowRight } from "lucide-react";
import { useAuth } from "../AuthContext";
import { refreshCommunity } from "../cloudCommunity";
import { boardFor, useCommunity, weekIsCurrent, type Range } from "../community";
import { Emoji } from "../components/Emoji";
import { Leaderboard, usePlayerContext } from "../components/Leaderboard";
import { useProfile } from "../profile";
import { usePuzzleLibrary, type PuzzleSummary } from "../puzzleLibrary";
import { goHome, puzzleHash } from "../router";
import { DifficultyBadge } from "./HomePage";

const LIST_SIZE = 20;
const RANGES = [["week", "این هفته"], ["all", "همیشه"]] as const satisfies readonly (readonly [Range, string])[];
const dateTime = new Intl.DateTimeFormat("fa-IR", { dateStyle: "medium", timeStyle: "short" });
const fa = (n: number) => n.toLocaleString("fa-IR");

function PuzzleLink({ puzzle, note }: { puzzle: PuzzleSummary; note: string }) {
  return (
    <a className="garden-puzzle" href={puzzleHash(puzzle.id)}>
      <span className="puzzle-title">{puzzle.title}</span>
      <DifficultyBadge difficulty={puzzle.difficulty} />
      <span className="leader-points">{note}</span>
    </a>
  );
}

// "Anar garden": the public player lists and puzzle numbers in full.
export function GardenPage() {
  const community = useCommunity();
  const { user, loading } = useAuth();
  const uid = user?.uid ?? null;
  const player = usePlayerContext();
  const profile = useProfile();
  const { puzzles } = usePuzzleLibrary();
  const [range, setRange] = useState<Range>("week");

  useEffect(() => {
    if (!loading) void refreshCommunity(uid);
  }, [uid, loading]);

  // Opened from halfway down the home page.
  useLayoutEffect(() => window.scrollTo(0, 0), []);

  const now = Date.now();
  const summary = community?.summary;
  const find = (id: string) => puzzles.find((p) => p.id === id && !p.error);
  const popular = summary && weekIsCurrent(summary, now)
    ? summary.popular.flatMap(({ id, players }) => {
      const puzzle = find(id);
      return puzzle ? [{ puzzle, players }] : [];
    })
    : [];
  const hardest = summary?.hardest;
  const hardestPuzzle = hardest ? find(hardest.id) : undefined;
  const newcomers = summary?.newcomers ?? [];
  const hasLeaders = summary !== undefined && (summary.week.length > 0 || summary.all.length > 0);
  const board = community && hasLeaders ? boardFor(community, range, LIST_SIZE, player, now) : null;

  return (
    <main className="app-shell home-shell garden-shell" dir="rtl">
      <header className="admin-header">
        <button type="button" className="header-back" onClick={goHome} aria-label="بازگشت به فهرست جدول‌ها">
          <ArrowRight size={20} aria-hidden="true" />
        </button>
        <h1>باغ انار</h1>
      </header>

      {board && (
        <section className="community-card" aria-labelledby="garden-leaders">
          <div className="garden-leaders-head">
            <h2 id="garden-leaders">برترین بازیکنان</h2>
            <div className="garden-tabs" role="group" aria-label="بازهٔ زمانی">
              {RANGES.map(([value, label]) => (
                <button key={value} type="button" aria-pressed={range === value} onClick={() => setRange(value)}>{label}</button>
              ))}
            </div>
          </div>
          {board.rows.length === 0 && <p className="leader-note">این هفته هنوز کسی امتیاز نگرفته است.</p>}
          <Leaderboard board={board} profile={profile} podium />
          <p className="garden-rules">
            هر ۱٪ حروف درست ۱ امتیاز، کامل‌کردن جدول ۵۰ امتیاز دیگر، و جدول ویژه دو برابر.
          </p>
        </section>
      )}

      {popular.length > 0 && (
        <section className="community-card" aria-labelledby="garden-popular">
          <h2 id="garden-popular">جدول‌های محبوب این هفته</h2>
          {popular.map(({ puzzle, players }) => <PuzzleLink key={puzzle.id} puzzle={puzzle} note={`${fa(players)} نفر`} />)}
        </section>
      )}

      {hardest && hardestPuzzle && (
        <section className="community-card" aria-labelledby="garden-hardest">
          <h2 id="garden-hardest">سخت‌ترین جدول</h2>
          <PuzzleLink
            puzzle={hardestPuzzle}
            note={`از ${fa(hardest.players)} نفر، ${hardest.solved ? `${fa(hardest.solved)} نفر حل کردند` : "هنوز کسی حل نکرده است"}`}
          />
        </section>
      )}

      {newcomers.length > 0 && (
        <section className="community-card" aria-labelledby="garden-newcomers">
          <h2 id="garden-newcomers">تازه‌واردها</h2>
          <ul className="garden-newcomers">
            {newcomers.map(({ name, emoji }, i) => (
              <li key={i}><span className="auth-avatar" aria-hidden="true"><Emoji>{emoji}</Emoji></span>{name}</li>
            ))}
          </ul>
        </section>
      )}

      {!board && !popular.length && !hardestPuzzle && !newcomers.length && (
        <div className="empty-state"><p>هنوز آماری آماده نیست.</p></div>
      )}
      {summary && <p className="garden-updated">به‌روزشده: {dateTime.format(summary.generatedAt)}</p>}
    </main>
  );
}
