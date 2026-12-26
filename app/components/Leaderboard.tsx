import { useMemo } from "react";
import { useAuth } from "../AuthContext";
import type { Board, OwnRow, PlayerContext } from "../community";
import { useProfile } from "../profile";
import type { ProfileIdentity } from "../profileNames";
import { loadMirror } from "../progress";
import { Emoji } from "./Emoji";

const fa = (n: number) => n.toLocaleString("fa-IR");

export function usePlayerContext(): PlayerContext {
  const { user, syncVersion } = useAuth();
  const { hidden } = useProfile();
  return useMemo(() => {
    // The mirror knows the account at once, before Firebase has signed in.
    const { owner, entries } = loadMirror();
    const played = Object.values(entries).filter((entry) => entry.status !== "new").map((entry) => entry.playedAt);
    return { uid: owner, hidden, lastPlayedAt: Math.max(0, ...played) };
  }, [hidden, syncVersion, user]);
}

function Row({ rank, emoji, name, points }: { rank: number | null; emoji: string; name: string; points: number }) {
  return (
    <>
      <span className="leader-rank">{rank === null ? "" : fa(rank)}</span>
      <span className="auth-avatar" aria-hidden="true"><Emoji>{emoji}</Emoji></span>
      <span className="leader-name">{name}</span>
      <span className="leader-points">{fa(points)} امتیاز</span>
    </>
  );
}

function Own({ own, emoji }: { own: OwnRow; emoji: string }) {
  if (!("points" in own)) {
    return (
      <p className="leader-note">
        {own.kind === "pending" ? "امتیاز شما در به‌روزرسانی بعدی حساب می‌شود." : "یک جدول را شروع کنید تا نامتان اینجا بیاید."}
      </p>
    );
  }
  return (
    <>
      <div className="leader-row leader-own">
        <Row rank={own.kind === "rank" ? own.rank : null} emoji={emoji} name="شما" points={own.points} />
      </div>
      {own.kind === "hidden" && <p className="leader-note">در فهرست پنهان هستید</p>}
    </>
  );
}

interface LeaderboardProps {
  readonly board: Board;
  readonly profile: ProfileIdentity;
  readonly podium?: boolean; // the first three side by side
}

export function Leaderboard({ board, profile, podium = false }: LeaderboardProps) {
  return (
    <>
      {board.rows.length > 0 && (
        <ol className={`leader-list${podium && board.rows.length >= 3 ? " leader-podium" : ""}`}>
          {board.rows.map((row, i) => {
            const own = i === board.ownIndex;
            return (
              <li key={i} className={`leader-row${own ? " leader-own" : ""}`} aria-current={own || undefined}>
                <Row rank={i + 1} emoji={row.emoji} name={own ? `${row.name} (شما)` : row.name} points={row.points} />
              </li>
            );
          })}
        </ol>
      )}
      {board.own && <Own own={board.own} emoji={profile.emoji} />}
    </>
  );
}
