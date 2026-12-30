import { useEffect, useMemo, useState, type ChangeEvent } from "react";
import { ArrowRight, ArrowUpDown, ChartColumn, FileJson, FilePlus2, Files, MessageSquareText, Pencil, Search, Sparkles, Tag, Trash2, Upload } from "lucide-react";
import { useAuth } from "../AuthContext";
import { PuzzleMetaDialog } from "../components/PuzzleMetaDialog";
import { DifficultyBadge, ProgressBar } from "../pages/HomePage";
import { computeProgress, loadProgress } from "../progress";
import { usePuzzleLibrary } from "../puzzleLibrary";
import { refreshPuzzleCatalog } from "../puzzleSync";
import { goHome } from "../router";
import { createDraft, deleteDraft, publishDraft, publishProblems, saveDraftMeta, type Draft } from "./adminApi";
import { DEFAULT_DRAFT_QUERY, DRAFT_LEVELS, DRAFT_SORTS, DRAFT_STATUSES, draftPaper, filterAndSortDrafts, parseDraftQuery, type DraftListQuery } from "./draftListQuery";
import { planImport, type ImportFile, type ImportPlan } from "./importPlan";
import { useDrafts } from "./useDrafts";
import { PhotoImportSection } from "./PhotoImportSection";
import { JsonImportSection } from "./JsonImportSection";
import { PublishConfirmDialog } from "./PublishConfirmDialog";
import { StatsSection } from "./StatsSection";
import { toPersianDigits } from "../persianNumbers";
import { readAdminSettings, saveAdminSettings } from "./adminSettings";
import { SupportSection } from "./SupportSection";

const fa = (n: number) => n.toLocaleString("fa-IR");
const adminTabs = [
  { id: "drafts", label: "پیش‌نویس‌ها", Icon: Files },
  { id: "ai", label: "ساخت با هوش‌واره", Icon: Sparkles },
  { id: "json", label: "افزودن با JSON", Icon: FileJson },
  { id: "stats", label: "آمار", Icon: ChartColumn },
  { id: "support", label: "گزارش‌ها و پیام‌ها", Icon: MessageSquareText },
] as const;

function errorText(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}

export default function AdminPage() {
  const { user, loading, isAdmin } = useAuth();

  return (
    <main className="app-shell home-shell admin-shell" dir="rtl">
      <header className="admin-header">
        <button type="button" className="header-back" onClick={goHome} title="بازگشت به فهرست جدول‌ها" aria-label="بازگشت به فهرست جدول‌ها">
          <ArrowRight size={20} aria-hidden="true" />
        </button>
        <h1>پنل مدیریت</h1>
      </header>
      {loading ? null : isAdmin ? (
        <AdminContent />
      ) : (
        <p className="admin-note">
          {user
            ? "این صفحه فقط برای مدیر است. اگر به‌تازگی دسترسی مدیر گرفته‌اید، یک بار از حساب خارج و دوباره وارد شوید."
            : "برای دیدن این صفحه با حساب مدیر وارد شوید."}
        </p>
      )}
    </main>
  );
}

function AdminContent() {
  const [tab, setTab] = useState<(typeof adminTabs)[number]["id"]>(() => {
    if (new URLSearchParams(window.location.hash.split("?")[1]).get("tab") === "support") return "support";
    const saved = readAdminSettings().tab;
    return adminTabs.find((item) => item.id === saved)?.id ?? "drafts";
  });
  useEffect(() => { saveAdminSettings({ tab }); }, [tab]);
  // Stats cost a read per member: load on first visit, then keep until "refresh".
  const [statsOpened, setStatsOpened] = useState(false);
  if (tab === "stats" && !statsOpened) setStatsOpened(true);
  const tabIndex = adminTabs.findIndex((item) => item.id === tab);
  const { drafts, loaded, error } = useDrafts();
  const { puzzles } = usePuzzleLibrary();
  const takenIds = useMemo(() => new Set([...puzzles.map((p) => p.id), ...drafts.map((d) => d.id)]), [puzzles, drafts]);
  const importTakenIds = useMemo(() => new Set([...puzzles.map((p) => p.id), ...drafts.filter((d) => !d.imagesPending).map((d) => d.id)]), [puzzles, drafts]);

  return (
    <>
      <div className="admin-tabs" role="tablist" aria-label="بخش‌های مدیریت">
        <span className="admin-tab-pill" aria-hidden="true" style={{ width: `calc((100% - 10px - ${(adminTabs.length - 1) * 6}px) / ${adminTabs.length})`, transform: `translateX(calc(-${tabIndex * 100}% - ${tabIndex * 6}px))` }} />
        {adminTabs.map(({ id, label, Icon }, index) => <button key={id} type="button" role="tab" id={`admin-tab-${id}`} aria-controls={`admin-panel-${id}`} aria-selected={tab === id} tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)} onKeyDown={(e) => {
          // The tabs follow RTL visual order; right goes to the preceding tab.
          const next = e.key === "ArrowLeft" ? (index + 1) % adminTabs.length
            : e.key === "ArrowRight" ? (index + adminTabs.length - 1) % adminTabs.length
            : e.key === "Home" ? 0 : e.key === "End" ? adminTabs.length - 1 : null;
          if (next === null) return;
          e.preventDefault(); setTab(adminTabs[next]!.id);
          document.getElementById(`admin-tab-${adminTabs[next]!.id}`)?.focus();
        }}><Icon size={18} aria-hidden="true" />{label}{id === "drafts" && loaded ? <span className="admin-tab-count">{fa(drafts.length)}</span> : null}</button>)}
      </div>
      <div role="tabpanel" id="admin-panel-drafts" aria-labelledby="admin-tab-drafts" hidden={tab !== "drafts"} tabIndex={0}>
        <section className="admin-section" aria-labelledby="admin-drafts-title">
          <h2 id="admin-drafts-title">پیش‌نویس‌ها{loaded ? ` (${fa(drafts.length)})` : ""}</h2>
          {error ? <p className="admin-error">خواندن پیش‌نویس‌ها انجام نشد: {error}</p> : null}
          {!loaded ? (
            <p className="admin-note">در حال بارگذاری…</p>
          ) : drafts.length === 0 ? (
            <p className="admin-note">پیش‌نویسی نیست. از تب «ساخت با هوش‌واره» یا «افزودن با JSON» جدول تازه اضافه کنید.</p>
          ) : (
            <DraftList drafts={drafts} takenIds={takenIds} />
          )}
        </section>
      </div>
      <div role="tabpanel" id="admin-panel-ai" aria-labelledby="admin-tab-ai" hidden={tab !== "ai"} tabIndex={0}>
        <PhotoImportSection takenIds={takenIds} />
      </div>
      <div role="tabpanel" id="admin-panel-json" aria-labelledby="admin-tab-json" hidden={tab !== "json"} tabIndex={0}>
        <JsonImportSection takenIds={importTakenIds} />
        <details className="json-batch">
          <summary>چند جدول با هم؟ (فایل‌های JSON و تصویر با نام‌های هماهنگ)</summary>
          <ImportSection takenIds={importTakenIds} />
        </details>
      </div>
      <div role="tabpanel" id="admin-panel-stats" aria-labelledby="admin-tab-stats" hidden={tab !== "stats"} tabIndex={0}>
        {statsOpened ? <StatsSection /> : null}
      </div>
      <div role="tabpanel" id="admin-panel-support" aria-labelledby="admin-tab-support" hidden={tab !== "support"} tabIndex={0}>
        {tab === "support" ? <SupportSection /> : null}
      </div>
    </>
  );
}

function DraftList({ drafts, takenIds }: { drafts: readonly Draft[]; takenIds: ReadonlySet<string> }) {
  const [saved, setSaved] = useState<DraftListQuery>(() => parseDraftQuery(readAdminSettings().drafts));
  useEffect(() => { saveAdminSettings({ drafts: saved }); }, [saved]);
  const papers = useMemo(() => [...new Set(drafts.map(draftPaper).filter(Boolean))].sort((a, b) => a.localeCompare(b, "fa")), [drafts]);
  // A saved newspaper whose drafts are all gone must not hide the rest.
  const query = papers.includes(saved.paper) ? saved : { ...saved, paper: "" };
  const problems = useMemo(() => new Map(drafts.map((d) => [d.id, d.imagesPending
    ? ["بارگذاری تصاویر کامل نشده؛ همان فایل‌ها را دوباره وارد کنید."] : publishProblems(d.json)])), [drafts]);
  const shown = filterAndSortDrafts(drafts, (d) => !problems.get(d.id)?.length, query);
  const change = (patch: Partial<DraftListQuery>) => setSaved((q) => ({ ...q, ...patch }));
  const filtered = Boolean(query.q.trim() || query.paper || query.level || query.status);
  const select = <K extends "paper" | "level" | "status" | "sort">(key: K, label: string, options: readonly (readonly [DraftListQuery[K], string])[]) => (
    <label className="list-select">
      {key === "sort" ? <ArrowUpDown size={15} aria-hidden="true" /> : null}
      <select aria-label={label} value={query[key]} onChange={(e) => change({ [key]: e.target.value })}>
        {options.map(([value, text]) => <option key={value} value={value}>{text}</option>)}
      </select>
    </label>
  );

  return (
    <>
      <div className="filter-panel admin-draft-filters">
        <label className="list-search">
          <Search size={18} aria-hidden="true" />
          <input type="search" placeholder="شماره، عنوان یا روزنامه" aria-label="جستجوی پیش‌نویس" value={query.q} onChange={(e) => change({ q: e.target.value })} />
        </label>
        {select("paper", "روزنامه", [["", "همهٔ روزنامه‌ها"], ...papers.map((paper) => [paper, paper] as const)])}
        {select("level", "سطح", DRAFT_LEVELS)}
        {select("status", "وضعیت", DRAFT_STATUSES)}
        {select("sort", "ترتیب", DRAFT_SORTS)}
        {filtered ? <>
          <span className="admin-draft-count" role="status">{fa(shown.length)} از {fa(drafts.length)}</span>
          <button type="button" className="list-clear" onClick={() => setSaved({ ...DEFAULT_DRAFT_QUERY, sort: query.sort })}>پاک کردن</button>
        </> : null}
      </div>
      {shown.length ? (
        <ul className="admin-drafts" aria-label="پیش‌نویس‌ها">
          {shown.map((draft) => <DraftRow key={draft.id} draft={draft} problems={problems.get(draft.id) ?? []} takenIds={takenIds} />)}
        </ul>
      ) : <p className="admin-note">پیش‌نویسی با این مشخصات پیدا نشد.</p>}
    </>
  );
}

function DraftRow({ draft, problems, takenIds }: { draft: Draft; problems: readonly string[]; takenIds: ReadonlySet<string> }) {
  // The admin's own letters on this device (drafts save progress like any puzzle).
  const { syncVersion } = useAuth();
  const percent = useMemo(
    () => computeProgress(draft.json, loadProgress(draft.id)).percent,
    [draft.id, draft.json, syncVersion],
  );
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [dialog, setDialog] = useState<"meta" | "publish" | null>(null);
  const title = draft.json.meta?.title ?? draft.id;

  async function run(action: () => Promise<void>): Promise<void> {
    setBusy(true);
    setMessage(null);
    try {
      await action();
    } catch (e) {
      setMessage(errorText(e));
    } finally {
      setBusy(false);
    }
  }

  function remove(): void {
    if (!window.confirm(`پیش‌نویس «${title}» حذف شود؟ این کار قابل بازگشت نیست.`)) return;
    void run(() => deleteDraft(draft.id));
  }

  return (
    <li className="admin-draft">
      <div className="admin-draft-info">
        <strong>{toPersianDigits(title)}</strong>
        <span className="admin-draft-id">شناسه: <bdi>{toPersianDigits(draft.id)}</bdi>{draftPaper(draft) ? ` · ${draftPaper(draft)}` : ""}</span>
        <span className="admin-draft-meta">
          <DifficultyBadge difficulty={draft.json.meta?.difficulty} />
          {percent > 0 ? <ProgressBar percent={percent} /> : <span className="progress-empty">شروع نشده</span>}
        </span>
        {problems.length ? (
          <span className="admin-draft-status admin-draft-status-todo" title={problems.join("\n")}>
            {problems[0]}
            {problems.length > 1 ? ` (و ${fa(problems.length - 1)} مورد دیگر)` : ""}
          </span>
        ) : (
          <span className="admin-draft-status admin-draft-status-ready">آماده انتشار</span>
        )}
        {message && dialog !== "publish" ? <span className="admin-error" role="alert">{toPersianDigits(message)}</span> : null}
      </div>
      <div className="admin-draft-actions">
        {!draft.imagesPending ? <a className="admin-button" href={`#/admin/draft/${encodeURIComponent(draft.id)}`}>
          <Pencil size={16} aria-hidden="true" />
          حل و ویرایش
        </a> : null}
        <button type="button" className="admin-button" onClick={() => setDialog("meta")} disabled={busy || draft.imagesPending}>
          <Tag size={16} aria-hidden="true" />
          مشخصات
        </button>
        <button type="button" className="admin-button admin-button-primary" onClick={() => { setMessage(null); setDialog("publish"); }} disabled={busy || problems.length > 0}>
          <Upload size={16} aria-hidden="true" />
          انتشار
        </button>
        <button type="button" className="admin-button admin-button-danger" onClick={remove} disabled={busy} aria-label={`حذف ${title}`}>
          <Trash2 size={16} aria-hidden="true" />
          حذف
        </button>
      </div>
      {dialog === "meta" ? (
        <PuzzleMetaDialog json={draft.json} id={draft.id} kind="draft" takenIds={takenIds} hasSourceImage={!!draft.images.source}
          onSave={(json, newId) => saveDraftMeta(draft, json, newId)} onClose={() => setDialog(null)} />
      ) : null}
      {dialog === "publish" ? (
        <PublishConfirmDialog draft={draft} problems={problems} busy={busy} error={message}
          onPublish={() => void run(async () => { await publishDraft(draft); await refreshPuzzleCatalog(); setDialog(null); })}
          onEdit={() => { setMessage(null); setDialog("meta"); }} onCancel={() => { setMessage(null); setDialog(null); }} />
      ) : null}
    </li>
  );
}

function ImportSection({ takenIds }: { takenIds: ReadonlySet<string> }) {
  const [files, setFiles] = useState<ImportFile[]>([]);
  const [plan, setPlan] = useState<ImportPlan | null>(null);
  const [progress, setProgress] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function onPick(e: ChangeEvent<HTMLInputElement>): Promise<void> {
    const picked = [...(e.target.files ?? [])];
    e.target.value = "";
    setError(null);
    setProgress(null);
    const read = await Promise.all(picked.map(async (f) => ({ name: f.name, bytes: new Uint8Array(await f.arrayBuffer()) })));
    setFiles(read);
    setPlan(planImport(read, takenIds));
  }

  function cancel(): void {
    setFiles([]);
    setPlan(null);
  }

  async function create(): Promise<void> {
    if (!plan) return;
    setError(null);
    let done = 0;
    try {
      for (const draft of plan.drafts) {
        setProgress(`در حال ساخت پیش‌نویس ${fa(done + 1)} از ${fa(plan.drafts.length)}…`);
        await createDraft(draft);
        done++;
      }
      setProgress(`${fa(done)} پیش‌نویس ساخته شد.`);
      cancel();
    } catch (e) {
      setError(`ساخت پیش‌نویس «${plan.drafts[done]?.id}» انجام نشد: ${errorText(e)}`);
      setProgress(null);
      // Keep the rest for another try; the ones already created are now taken ids.
      setPlan(planImport(files, new Set([...takenIds, ...plan.drafts.slice(0, done).map((d) => d.id)])));
    }
  }

  const creating = progress !== null && plan !== null;

  return (
    <section className="admin-section" aria-labelledby="admin-import-title">
      <h2 id="admin-import-title">افزودن چند جدول با هم</h2>
      <p className="admin-note">
        فایل JSON جدول‌ها را همراه تصویرهایشان انتخاب کنید: تصویر پاسخ با همان نام فایل و پسوند png، و تصویر منبع با نامی
        که در sourceFile آمده است. هر جدول به‌صورت پیش‌نویس ساخته می‌شود تا آن را حل، اصلاح و منتشر کنید.
      </p>
      <label className="admin-button admin-button-primary admin-file-picker">
        <FilePlus2 size={16} aria-hidden="true" />
        انتخاب فایل‌ها
        <input type="file" multiple accept=".json,.png,.jpg,.jpeg,.webp" onChange={(e) => void onPick(e)} disabled={creating} />
      </label>

      {plan ? (
        <div className="admin-import-plan">
          {plan.drafts.length ? (
            <ul>
              {plan.drafts.map((d) => (
                <li key={d.id}>
                  <strong>{d.title}</strong> — شناسه {d.id}، {fa(d.images.length)} تصویر
                </li>
              ))}
            </ul>
          ) : (
            <p className="admin-note">جدولی برای ساخت پیدا نشد.</p>
          )}
          {plan.problems.length ? (
            <ul className="admin-problems">
              {plan.problems.map((p) => (
                <li key={p}>{p}</li>
              ))}
            </ul>
          ) : null}
          <div className="admin-draft-actions">
            <button type="button" className="admin-button admin-button-primary" onClick={() => void create()} disabled={creating || !plan.drafts.length}>
              ساخت {fa(plan.drafts.length)} پیش‌نویس
            </button>
            <button type="button" className="admin-button" onClick={cancel} disabled={creating}>
              انصراف
            </button>
          </div>
        </div>
      ) : null}
      {progress ? <p className="admin-note" role="status">{progress}</p> : null}
      {error ? <p className="admin-error">{error}</p> : null}
    </section>
  );
}
