import type { ProfileIdentity } from "../profileNames";
import { Emoji } from "./Emoji";

interface ProfileCardProps {
  readonly profile: ProfileIdentity;
  readonly onAccept: () => void;
  readonly onEdit: () => void;
}

// Shown once; ignoring it costs the player nothing, the name already works.
export function ProfileCard({ profile, onAccept, onEdit }: ProfileCardProps) {
  return (
    <section className="app-promo profile-card" aria-label="نام شما در جدول انار">
      <span className="auth-avatar auth-avatar-lg" aria-hidden="true"><Emoji>{profile.emoji}</Emoji></span>
      <div className="app-promo-text">
        <p>نام شما در جدول انار:</p>
        <h2>{profile.name}</h2>
        <p>بعداً در فهرست بازیکنان با این نام دیده می‌شوید.</p>
      </div>
      <div className="app-promo-actions">
        <button type="button" className="auth-btn profile-card-accept" onClick={onAccept}>خوب است</button>
        <button type="button" className="auth-btn" onClick={onEdit}>عوضش می‌کنم</button>
      </div>
    </section>
  );
}
