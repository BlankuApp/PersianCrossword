import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { Dices } from "lucide-react";
import { useAuth } from "../AuthContext";
import { editProfile, useProfile } from "../profile";
import { PROFILE_NOUNS, randomIdentity, validateName, type ProfileIdentity } from "../profileNames";
import { Emoji } from "./Emoji";

export function ProfileDialog({ onClose }: { readonly onClose: () => void }) {
  const profile = useProfile();
  const { syncNow } = useAuth();
  const [draft, setDraft] = useState<ProfileIdentity>(profile);
  const [hidden, setHidden] = useState(profile.hidden);
  const [error, setError] = useState<string | null>(null);
  const dialogRef = useRef<HTMLFormElement>(null);

  // Not the text box: focusing that would cover half a phone's screen with the keyboard.
  useEffect(() => dialogRef.current?.focus(), []);

  function change(next: ProfileIdentity): void {
    setDraft(next);
    setError(null);
  }

  function save(event: FormEvent): void {
    event.preventDefault();
    const check = validateName(draft.name);
    if (!check.ok) {
      setError(check.error);
      return;
    }
    editProfile({ name: check.name, emoji: draft.emoji, hidden });
    void syncNow();
    onClose();
  }

  return createPortal(
    <div className="auth-modal-backdrop" onClick={onClose}>
      <form
        ref={dialogRef}
        className="auth-modal profile-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-dialog-title"
        dir="rtl"
        tabIndex={-1}
        noValidate
        onSubmit={save}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => {
          if (event.key !== "Escape") return;
          event.stopPropagation(); // the account menu behind closes on Escape too
          onClose();
        }}
      >
        <h2 id="profile-dialog-title">نام شما</h2>
        <span className="auth-avatar auth-avatar-lg" aria-hidden="true"><Emoji>{draft.emoji}</Emoji></span>

        <label htmlFor="profile-name">نام</label>
        <input
          id="profile-name"
          type="text"
          autoComplete="off"
          value={draft.name}
          onChange={(event) => change({ ...draft, name: event.target.value })}
          aria-invalid={error !== null}
          aria-describedby="profile-name-note"
        />
        {error ? (
          <p id="profile-name-note" className="auth-error" role="alert">{error}</p>
        ) : (
          <p id="profile-name-note" className="profile-note">نام و نام خانوادگی یا شمارهٔ تلفن ننویسید.</p>
        )}
        <button type="button" className="auth-btn auth-btn-block" onClick={() => change(randomIdentity())}>
          <Dices size={18} aria-hidden="true" />
          یک نام دیگر
        </button>

        <fieldset className="profile-emoji">
          <legend>شکلک</legend>
          <div>
            {PROFILE_NOUNS.map(({ emoji, noun }) => (
              <label key={emoji}>
                <input
                  type="radio"
                  name="profile-emoji"
                  aria-label={noun}
                  checked={draft.emoji === emoji}
                  onChange={() => setDraft({ ...draft, emoji })}
                />
                <span aria-hidden="true"><Emoji>{emoji}</Emoji></span>
              </label>
            ))}
          </div>
        </fieldset>

        <label className="profile-hidden">
          <input type="checkbox" checked={hidden} onChange={(event) => setHidden(event.target.checked)} aria-describedby="profile-hidden-note" />
          مرا در فهرست‌های عمومی نشان نده
        </label>
        <p id="profile-hidden-note" className="profile-note">چند ساعت طول می‌کشد تا از فهرست‌ها حذف شوید.</p>

        <div className="profile-actions">
          <button type="submit" className="auth-btn auth-primary-btn">ذخیره</button>
          <button type="button" className="auth-btn" onClick={onClose}>انصراف</button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
