import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Download, Share, SquarePlus } from "lucide-react";
import { askToInstall, useInstallWay } from "../install";

/** Apple lets no site open its install window, so an iPhone or iPad gets the steps instead. */
function IosInstallDialog({ onClose }: { readonly onClose: () => void }) {
  const dialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => dialogRef.current?.focus(), []);

  return createPortal(
    <div className="auth-modal-backdrop" onClick={onClose}>
      <div
        ref={dialogRef}
        className="auth-modal install-dialog"
        role="dialog"
        aria-modal="true"
        aria-labelledby="install-dialog-title"
        dir="rtl"
        tabIndex={-1}
        onClick={(event) => event.stopPropagation()}
        onKeyDown={(event) => event.key === "Escape" && onClose()}
      >
        <h2 id="install-dialog-title">نصب روی آیفون و آیپد</h2>
        <ol>
          <li>
            در مرورگر سافاری دکمهٔ <bdi>Share</bdi> <Share size={18} aria-hidden="true" /> را بزنید. اگر آن را نمی‌بینید، اول روی سه‌نقطه بزنید.
          </li>
          <li>
            گزینهٔ <bdi>Add to Home Screen</bdi> <SquarePlus size={18} aria-hidden="true" /> را انتخاب کنید.
          </li>
          <li>
            دکمهٔ <bdi>Add</bdi> را بزنید.
          </li>
        </ol>
        <p className="install-dialog-note">
          برنامهٔ نصب‌شده حافظهٔ جدا دارد. برای اینکه پیشرفتتان را آنجا هم ببینید، اول همین‌جا وارد حسابتان شوید و بعد در برنامه هم وارد همان حساب شوید.
        </p>
        <button type="button" className="auth-btn auth-btn-block" onClick={onClose}>
          متوجه شدم
        </button>
      </div>
    </div>,
    document.body,
  );
}

export function InstallAppButton() {
  const way = useInstallWay();
  const [showSteps, setShowSteps] = useState(false);
  if (!way) return null;

  return (
    <>
      <button
        type="button"
        className="auth-btn share-app-btn"
        onClick={() => (way === "prompt" ? askToInstall() : setShowSteps(true))}
      >
        <Download size={16} strokeWidth={2.2} aria-hidden="true" />
        نصب برنامه
      </button>
      {showSteps ? <IosInstallDialog onClose={() => setShowSteps(false)} /> : null}
    </>
  );
}
