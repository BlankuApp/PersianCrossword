import { useEffect, useState } from "react";
import { ChevronLeft } from "lucide-react";
import { useAuth } from "../AuthContext";
import { refreshCommunity } from "../cloudCommunity";
import { boardFor, homeRange, useCommunity } from "../community";
import { useProfile } from "../profile";
import { Leaderboard, usePlayerContext } from "./Leaderboard";

const HOME_ROWS = 3;

// The home page's glimpse of the Anar garden (pages/GardenPage.tsx).
export function CommunityStrip() {
  const community = useCommunity();
  const { user, loading } = useAuth();
  const uid = user?.uid ?? null;
  const player = usePlayerContext();
  const profile = useProfile();
  // A card that arrives late waits for the next visit instead of pushing the puzzle list down
  // under the player's finger.
  const [room] = useState(() => community !== null && homeRange(community.summary, Date.now()) !== null);

  useEffect(() => {
    if (!loading) void refreshCommunity(uid);
  }, [uid, loading]);

  if (!community || !room) return null;
  const now = Date.now();
  const range = homeRange(community.summary, now);
  if (!range) return null;

  return (
    <section className="community-card community-strip" aria-labelledby="leaders-title">
      <div className="community-card-head">
        <h2 id="leaders-title">{range === "week" ? "برترین‌های این هفته" : "برترین‌های همیشه"}</h2>
        <a className="community-more" href="#/garden">همه<ChevronLeft size={16} aria-hidden="true" /></a>
      </div>
      <Leaderboard board={boardFor(community, range, HOME_ROWS, player, now)} profile={profile} />
    </section>
  );
}
