import { useEffect, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { useAuth } from "../AuthContext";
import { refreshCommunity } from "../cloudCommunity";
import { boardFor, homeRange, useCommunity, weekIsCurrent, type StoredCommunity } from "../community";
import { DifficultyBadge } from "../pages/HomePage";
import { useProfile } from "../profile";
import { usePuzzleLibrary } from "../puzzleLibrary";
import { puzzleHash } from "../router";
import { Leaderboard, usePlayerContext } from "./Leaderboard";

const HOME_ROWS = 3;

function cardsIn(community: StoredCommunity | null): { readonly leaders: boolean; readonly popular: boolean } {
  if (!community) return { leaders: false, popular: false };
  const { summary } = community;
  const now = Date.now();
  return { leaders: homeRange(summary, now) !== null, popular: weekIsCurrent(summary, now) && summary.popular.length > 0 };
}

// The home page's glimpse of the Anar garden (pages/GardenPage.tsx).
export function CommunityStrip() {
  const community = useCommunity();
  const { user, loading } = useAuth();
  const uid = user?.uid ?? null;
  const player = usePlayerContext();
  const profile = useProfile();
  const { puzzles } = usePuzzleLibrary();
  // A card that arrives late waits for the next visit instead of pushing the puzzle list down
  // under the player's finger.
  const [room] = useState(() => cardsIn(community));

  useEffect(() => {
    if (!loading) void refreshCommunity(uid);
  }, [uid, loading]);

  if (!community) return null;
  const now = Date.now();
  const cards = cardsIn(community);
  const range = room.leaders && cards.leaders ? homeRange(community.summary, now) : null;
  const popular = room.popular && cards.popular
    ? community.summary.popular.flatMap(({ id }) => puzzles.find((p) => p.id === id && !p.error) ?? [])[0]
    : undefined;
  if (!range && !popular) return null;

  return (
    <div className="community-strip">
      {range && (
        <section className="community-card" aria-labelledby="leaders-title">
          <div className="community-card-head">
            <h2 id="leaders-title">{range === "week" ? "برترین‌های این هفته" : "برترین‌های همیشه"}</h2>
            <a className="community-more" href="#/garden">همه<ChevronLeft size={16} aria-hidden="true" /></a>
          </div>
          <Leaderboard board={boardFor(community, range, HOME_ROWS, player, now)} profile={profile} />
        </section>
      )}
      {popular && (
        <section className="community-card community-popular" aria-labelledby="popular-title">
          <h2 id="popular-title">محبوب‌ترین جدول هفته</h2>
          <div className="community-puzzle">
            <span className="puzzle-title">{popular.title}</span>
            <DifficultyBadge difficulty={popular.difficulty} />
            <a className="auth-btn" href={puzzleHash(popular.id)} aria-label={`باز کردن ${popular.title}`}>باز کردن</a>
          </div>
        </section>
      )}
    </div>
  );
}
