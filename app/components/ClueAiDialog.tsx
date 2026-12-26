import { Fragment, useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { Sparkles, X } from "lucide-react";
import { useAuth } from "../AuthContext";
import { auth } from "../firebase";
import {
  AI_GENERIC_ERROR,
  buildAskPrompt,
  buildExplainPrompt,
  FREE_AI_LIMITS,
  freeAiUsageText,
  loadFreeAiUsed,
  QuotaError,
  streamFreeAi,
  streamGemini,
  type QuotaInfo,
} from "../gemini";
import { canBeGuest, ensureGuest } from "../guestSession";
import { loadGeminiKey, saveGeminiKey } from "../progress";
import { AuthButton } from "./AuthButton";

function renderInline(line: string): ReactNode {
  const parts = line.split(/(\*\*.+?\*\*|`.+?`)/g).filter(Boolean);
  return parts.map((part, i) => {
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={i}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("`") && part.endsWith("`")) return <code key={i}>{part.slice(1, -1)}</code>;
    return <Fragment key={i}>{part}</Fragment>;
  });
}

// Minimal renderer for the markdown Gemini tends to reply with (bold, code, bullet/numbered lists,
// headings). Not a full markdown parser — no nested lists, links, tables, etc.
function renderMarkdown(text: string): ReactNode {
  const blocks = text.split(/\n{2,}/);
  return blocks.map((block, i) => {
    const lines = block.split("\n").filter((l) => l.trim());
    if (lines.length === 0) return null;

    if (lines.every((l) => /^[-*]\s/.test(l))) {
      return (
        <ul key={i}>
          {lines.map((l, j) => <li key={j}>{renderInline(l.replace(/^[-*]\s/, ""))}</li>)}
        </ul>
      );
    }
    if (lines.every((l) => /^\d+[.)]\s/.test(l))) {
      return (
        <ol key={i}>
          {lines.map((l, j) => <li key={j}>{renderInline(l.replace(/^\d+[.)]\s/, ""))}</li>)}
        </ol>
      );
    }
    if (/^#{1,6}\s/.test(lines[0] ?? "")) {
      return <h3 key={i}>{renderInline((lines[0] ?? "").replace(/^#{1,6}\s/, ""))}</h3>;
    }
    return (
      <p key={i}>
        {lines.map((l, j) => <Fragment key={j}>{j > 0 ? <br /> : null}{renderInline(l)}</Fragment>)}
      </p>
    );
  });
}

const fa = (n: number) => n.toLocaleString("fa-IR");

function quotaMessage(q: QuotaInfo): string {
  if (q.reason === "shared") return "سهمیهٔ رایگانِ مشترکِ امروز برای همهٔ کاربران تمام شده.";
  const used = `سهمیهٔ رایگان امروز شما (${fa(q.limit)} پرسش) تمام شد.`;
  return q.tier === "guest"
    ? `${used} با ساخت حساب، روزانه ${fa(FREE_AI_LIMITS.account)} پرسش رایگان دارید.`
    : `${used} فردا دوباره شارژ می‌شود؛ یا کلید خودتان را وارد کنید.`;
}

interface ClueAiButtonProps {
  readonly clue: string;
  readonly isSolved: boolean;
  readonly cellValues: readonly (string | undefined)[];
  readonly answer: string;
  readonly trayLetters?: readonly string[];
  readonly onStart?: () => void;
}

export function ClueAiButton({ clue, isSolved, cellValues, answer, trayLetters = [], onStart }: ClueAiButtonProps) {
  const [open, setOpen] = useState(false);
  const [text, setText] = useState("");
  const [status, setStatus] = useState<"idle" | "loading" | "done" | "error" | "quota" | "signin">("idle");
  const [quota, setQuota] = useState<QuotaInfo | null>(null);
  const [usageText, setUsageText] = useState("");
  const [controller, setController] = useState<AbortController | null>(null);
  const [keyInput, setKeyInput] = useState(loadGeminiKey);
  const { user } = useAuth();

  const label = isSolved ? "توضیح با هوشواره" : "از هوشواره بپرس";
  const title = isSolved ? `توضیح هوشواره دربارهٔ «${answer}»` : "پاسخ پیشنهادی هوشواره";

  function close(): void {
    controller?.abort();
    setOpen(false);
  }

  // Empty apiKey → free tier via the askAi proxy.
  async function runRequest(apiKey: string): Promise<void> {
    setText("");
    setUsageText("");
    const prompt = isSolved ? buildExplainPrompt(clue, answer) : buildAskPrompt(clue, cellValues, trayLetters);
    const ac = new AbortController();
    setController(ac);
    setStatus("loading");
    const onChunk = (chunk: string) => setText((t) => t + chunk);
    try {
      if (apiKey) {
        await streamGemini(prompt, apiKey, onChunk, ac.signal);
      } else {
        if (!(await ensureGuest())) {
          if (canBeGuest()) throw new Error(AI_GENERIC_ERROR);
          if (!ac.signal.aborted) setStatus("signin");
          return;
        }
        await streamFreeAi(prompt, onChunk, ac.signal);
        const me = auth.currentUser;
        if (me) {
          void loadFreeAiUsed(me.uid).then((used) => {
            if (used !== null && !ac.signal.aborted) setUsageText(freeAiUsageText(used, me.isAnonymous));
          });
        }
      }
      setStatus("done");
    } catch (e) {
      if (ac.signal.aborted) return;
      if (e instanceof QuotaError) {
        setQuota(e.info);
        setStatus("quota");
        return;
      }
      setText(e instanceof Error ? e.message : "خطایی رخ داد.");
      setStatus("error");
    }
  }

  // A guest who signs up from the quota message gets the account tier; retry without making them ask again.
  const upgradedGuest =
    status === "quota" && quota?.reason === "user" && quota.tier === "guest" && user !== null && !user.isAnonymous;
  // Likewise once a player whose session had ended is back in.
  const signedBackIn = status === "signin" && user !== null;
  useEffect(() => {
    if (upgradedGuest || signedBackIn) void runRequest("");
  }, [upgradedGuest, signedBackIn]);

  function start(): void {
    setOpen(true);
    onStart?.();
    const apiKey = loadGeminiKey();
    setKeyInput(apiKey);
    void runRequest(apiKey);
  }

  function submitKey(): void {
    const apiKey = keyInput.trim();
    if (!apiKey) return;
    saveGeminiKey(apiKey);
    void runRequest(apiKey);
  }

  return (
    <>
      <button type="button" onClick={start} title={label} aria-label={label}>
        <Sparkles size={18} aria-hidden="true" />
        <span>{label}</span>
      </button>

      {open ? createPortal(
        <div className="solution-modal-backdrop" role="dialog" aria-modal="true" aria-label={title} onClick={close}>
          <div className="solution-modal clue-ai-modal" onClick={(e) => e.stopPropagation()}>
            <div className="solution-modal-header">
              <h2>{title}</h2>
              <div className="solution-modal-actions">
                <button type="button" className="solution-close-button" onClick={close} title="بستن" aria-label="بستن">
                  <X size={20} aria-hidden="true" />
                </button>
              </div>
            </div>
            {status === "quota" && quota ? (
              <div className="clue-ai-key-form" dir="rtl">
                <p>{quotaMessage(quota)}</p>
                {quota.reason === "user" && quota.tier === "guest" ? (
                  <AuthButton allowGuestUpgrade initialMode="signup" label="ساخت حساب" />
                ) : null}
                <label htmlFor="clue-ai-key">کلید هوشواره (Gemini)</label>
                <input
                  id="clue-ai-key"
                  type="password"
                  value={keyInput}
                  onChange={(e) => setKeyInput(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && submitKey()}
                  placeholder="کلید API خود را این‌جا وارد کنید"
                  dir="ltr"
                />
                <p className="auth-gemini-hint">
                  یا کلید Gemini خودتان را وارد کنید تا بدون محدودیت استفاده کنید. یک کلید رایگان از{" "}
                  <a href="https://aistudio.google.com/apikey" target="_blank" rel="noreferrer">
                    Google AI Studio
                  </a>{" "}
                  بسازید. این کلید فقط در همین مرورگر شما ذخیره می‌شود و به هیچ سروری ارسال نمی‌شود.
                </p>
                <button type="button" className="auth-btn" onClick={submitKey} disabled={!keyInput.trim()}>
                  ذخیره و دریافت پاسخ
                </button>
              </div>
            ) : (
              <div className="clue-ai-text" dir="rtl">
                {status === "signin" ? (
                  <>
                    <p>نشست حساب شما تمام شده است. لطفاً دوباره وارد شوید.</p>
                    <AuthButton allowGuestUpgrade label="ورود" />
                  </>
                ) : null}
                {renderMarkdown(text)}
                {status === "loading" && !text ? <p className="shimmer-text">در حال دریافت پاسخ…</p> : null}
                {usageText ? <p className="auth-gemini-hint">{usageText}</p> : null}
              </div>
            )}
          </div>
        </div>
      , document.body) : null}
    </>
  );
}
