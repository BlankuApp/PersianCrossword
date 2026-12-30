import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpDown,
  ChessKnight,
  ChessPawn,
  ChessQueen,
  ChevronLeft,
  ChevronRight,
  Circle,
  CircleCheck,
  HelpCircle,
  LayoutList,
  Newspaper,
  PencilLine,
  Search,
  type LucideIcon,
} from "lucide-react";
import { usePuzzleLibrary, type PuzzleSummary, type PuzzleSyncState } from "../puzzleLibrary";
import { retryPuzzleSync } from "../puzzleSync";
import { hasStartedPuzzle, loadMirror, type ProgressInfo } from "../progress";
import { markCardSeen, useProfile } from "../profile";
import { navigate, setHomeQuery } from "../router";
import { useAuth } from "../AuthContext";
import { UserMenu } from "../components/AuthButton";
import { loadWhatsNewSeen, markWhatsNewSeen, visibleWhatsNew } from "../whatsNew";
import { AppPromoCard, AppPromoFooter } from "../components/AppPromo";
import { CommunityStrip } from "../components/CommunityStrip";
import { ProfileCard } from "../components/ProfileCard";
import { ProfileDialog } from "../components/ProfileDialog";
import logoUrl from "../../assets/favicon.svg";
import {
  DEFAULT_LIST_QUERY,
  compareIds,
  difficultyLevel,
  filterAndSortPuzzles,
  groupByIssue,
  listQueryToParams,
  pageItems,
  parseListQuery,
  puzzleStatus,
  type DifficultyLevel,
  type LevelFilter,
  type ListQuery,
  type SortKey,
  type StatusFilter,
} from "../puzzleListQuery";

const ITEMS_PER_PAGE = 25;

export const LEVEL_ICONS: Record<DifficultyLevel, LucideIcon> = { easy: ChessPawn, normal: ChessKnight, special: ChessQueen };

const fa = (n: number) => n.toLocaleString("fa-IR");

export function formatDate(iso: string): string {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("fa-IR", { year: "numeric", month: "short", day: "numeric" }).format(
      new Date(iso),
    );
  } catch {
    return iso;
  }
}

function WhatsNewButton() {
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(loadWhatsNewSeen);
  // Marker from before this opening, so new entries stay highlighted while the dialog is open.
  const [seenBeforeOpen, setSeenBeforeOpen] = useState(seen);
  const entries = visibleWhatsNew();
  const unseen = entries.filter((e) => e.date > seen).length;
  const unseenLabel = unseen > 9 ? "۹+" : unseen.toLocaleString("fa-IR");

  function openDialog(): void {
    setSeenBeforeOpen(seen);
    setSeen(markWhatsNewSeen());
    setOpen(true);
  }

  return (
    <>
      <button
        type="button"
        className={`auth-btn whats-new-btn${unseen ? " has-unseen" : ""}`}
        onClick={openDialog}
        aria-label={unseen ? `چه خبر؟ — ${unseenLabel} خبر تازه` : undefined}
      >
        <HelpCircle size={16} strokeWidth={2.2} aria-hidden="true" />
        چه خبر؟
        {unseen > 0 && (
          <span className="whats-new-badge" aria-hidden="true">
            {unseenLabel}
          </span>
        )}
      </button>

      {open && (
        <div className="auth-modal-backdrop" onClick={() => setOpen(false)}>
          <div
            className="auth-modal whats-new-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="whats-new-title"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="auth-modal-close"
              onClick={() => setOpen(false)}
              aria-label="بستن"
            >
              ✕
            </button>
            <h2 id="whats-new-title">چه خبر؟</h2>

            <div className="whats-new-list" tabIndex={0}>
              {entries.map((entry) => {
                const isNew = entry.date > seenBeforeOpen;
                const Icon = entry.icon;
                return (
                  <div
                    key={`${entry.date}-${entry.title}`}
                    className={`auth-sync-info whats-new-entry${isNew ? " whats-new-entry-new" : ""}`}
                  >
                    <p className="whats-new-entry-title">
                      {Icon && <Icon className="whats-new-entry-icon" size={16} aria-hidden="true" />}
                      {formatDate(entry.date)} — {entry.title}
                      {isNew && <span className="whats-new-tag">تازه</span>}
                    </p>
                    <p className="whats-new-entry-body">{entry.body}</p>
                    {entry.link && (
                      <a className="whats-new-link" href={entry.link.href} target="_blank" rel="noopener">
                        {entry.link.label}
                      </a>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function GitHubIcon(props: React.SVGProps<SVGSVGElement>) {
  return (
    <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" {...props}>
      <path d="M12 .5C5.65.5.5 5.65.5 12a11.5 11.5 0 0 0 7.86 10.92c.57.1.78-.25.78-.55v-2.14c-3.2.7-3.88-1.36-3.88-1.36-.52-1.34-1.28-1.7-1.28-1.7-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.2 1.77 1.2 1.03 1.76 2.7 1.25 3.35.96.1-.75.4-1.25.72-1.53-2.55-.29-5.24-1.27-5.24-5.67 0-1.25.45-2.27 1.18-3.07-.12-.29-.5-1.45.11-3.02 0 0 .96-.31 3.15 1.17A10.93 10.93 0 0 1 12 6.04c.97 0 1.95.13 2.86.38 2.18-1.48 3.14-1.17 3.14-1.17.62 1.57.24 2.73.12 3.02.74.8 1.18 1.82 1.18 3.07 0 4.41-2.7 5.38-5.27 5.67.41.36.77 1.06.77 2.14v3.17c0 .3.2.66.79.55A11.5 11.5 0 0 0 23.5 12C23.5 5.65 18.35.5 12 .5Z" />
    </svg>
  );
}

export function DifficultyBadge({ difficulty }: { difficulty: string | undefined }) {
  // String(): an imported draft can hold a number.
  const label = String(difficulty ?? "").trim();

  if (!label) return <span>—</span>;

  const level = difficultyLevel(label);
  const Icon = LEVEL_ICONS[level];

  return (
    <span
      className={`difficulty-badge difficulty-badge-${level}`}
      title={`سطح ${label}`}
    >
      <Icon className="difficulty-badge-icon" size={16} strokeWidth={2.2} aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function ProgressBar({ percent }: { percent: number }) {
  return (
    // Spans, not divs: it also renders inside the continue-card <button>.
    <span className="progress-bar-wrap" title={`${fa(percent)}٪`}>
      <span className="progress-bar-track">
        <span className="progress-bar-fill" style={{ width: `${percent}%` }} />
      </span>
      <span className="progress-pct">{fa(percent)}٪</span>
    </span>
  );
}

function ChipGroup<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: readonly (readonly [value: T, label: string, icon: LucideIcon, count?: number])[];
  onChange: (value: T) => void;
}) {
  // A single highlight "pill" slides under the active chip instead of each chip painting its own.
  const groupRef = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ x: number; width: number } | null>(null);
  useLayoutEffect(() => {
    const group = groupRef.current;
    if (!group) return;
    const measure = () => {
      const active = group.querySelector<HTMLElement>('[aria-pressed="true"]');
      if (active) setPill({ x: active.offsetLeft, width: active.offsetWidth });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(group);
    return () => observer.disconnect();
  }, [value, options]);

  return (
    <div ref={groupRef} className="chip-group" role="group" aria-label={label}>
      {pill && (
        <span
          className="chip-pill"
          data-value={value}
          aria-hidden="true"
          style={{ width: pill.width, transform: `translateX(${pill.x}px)` }}
        />
      )}
      {options.map(([optionValue, optionLabel, Icon, count]) => (
        <button
          key={optionValue}
          type="button"
          className="chip"
          data-value={optionValue}
          aria-pressed={value === optionValue}
          onClick={() => onChange(optionValue)}
        >
          <Icon size={15} strokeWidth={2.2} aria-hidden="true" />
          {optionLabel}
          {count !== undefined && <span className="chip-count">{fa(count)}</span>}
        </button>
      ))}
    </div>
  );
}

const STATUS_OPTIONS = [
  ["", "همه", LayoutList],
  ["new", "شروع نشده", Circle],
  ["progress", "در حال حل", PencilLine],
  ["done", "تکمیل شده", CircleCheck],
] as const satisfies readonly (readonly [StatusFilter, string, LucideIcon])[];

const SORT_OPTIONS = [
  ["suggested", "پیشنهادی"],
  ["new", "جدیدترین"],
  ["old", "قدیمی‌ترین"],
  ["progress", "بیشترین پیشرفت"],
] as const satisfies readonly (readonly [SortKey, string])[];

function openPuzzle(id: string): void {
  navigate(`#/puzzle/${id}`);
}

// No puzzles on the device yet: they arrive with the first successful check (app/puzzleSync.ts).
function EmptyLibrary({ sync }: { sync: PuzzleSyncState }) {
  if (sync === "checking") {
    // The list's own shape, so nothing jumps when the puzzles arrive.
    return (
      <div className="puzzle-table-wrapper" role="status" aria-label="در حال دریافت جدول‌ها">
        <p className="skeleton-caption shimmer-text">در حال دریافت جدول‌ها…</p>
        <table className="puzzle-table" aria-hidden="true">
          <PuzzleTableHead />
          <tbody>
            {Array.from({ length: 8 }, (_, i) => (
              <tr key={i} className="puzzle-row skeleton-row">
                <td className="td-title"><span className="skeleton" style={{ width: 90 + (i % 3) * 20 }} /></td>
                <td className="td-newspaper"><span className="skeleton" style={{ width: 44 }} /></td>
                <td className="td-date"><span className="skeleton" style={{ width: 70 }} /></td>
                <td className="td-levels"><span className="skeleton" style={{ width: 160 }} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  if (sync === "ok") {
    return (
      <div className="empty-state">
        <p>هیچ جدولی یافت نشد.</p>
      </div>
    );
  }
  return (
    <div className="empty-state">
      <p>{sync === "offline" ? "برای دریافت جدول‌ها به اینترنت وصل شوید." : "دریافت جدول‌ها انجام نشد."}</p>
      <p>اگر در ایران هستید، ممکن است برای اتصال به فیلترشکن نیاز داشته باشید.</p>
      <button type="button" className="empty-retry" onClick={retryPuzzleSync}>
        تلاش دوباره
      </button>
    </div>
  );
}

export function HomePage() {
  const { puzzles, sync } = usePuzzleLibrary();
  const { syncVersion, progressReady, syncNow } = useAuth();
  const profile = useProfile();
  const [editingName, setEditingName] = useState(false);
  // Once, after the first puzzle was started; not before the account's own name had a chance to arrive.
  const introduceName = progressReady && !profile.cardSeen && hasStartedPuzzle();
  const [query, setQuery] = useState<ListQuery>(() => parseListQuery(window.location.hash));
  const listTopRef = useRef<HTMLDivElement>(null);

  // Status per puzzle from the device's sync record; re-read whenever a sync or a puzzle
  // update (refreshProgress) changed it.
  const progressMap = useMemo(() => loadMirror().entries, [syncVersion, puzzles]);

  useEffect(() => {
    setHomeQuery(listQueryToParams(query));
  }, [query]);

  const newspapers = useMemo(
    () => [...new Set(puzzles.map((p) => p.newspaper).filter(Boolean))],
    [puzzles],
  );

  const filtered = useMemo(
    () => filterAndSortPuzzles(puzzles, progressMap, query),
    [puzzles, progressMap, query],
  );
  // Counted under the current search and filters, so the tabs show which levels hold the matches.
  const levelOptions = useMemo(() => {
    const matches = filterAndSortPuzzles(puzzles, progressMap, { ...query, level: "" });
    const count = (level: DifficultyLevel) => matches.filter((p) => difficultyLevel(p.difficulty) === level).length;
    return [
      ["", "همه", LayoutList, matches.length],
      ["easy", "ساده", LEVEL_ICONS.easy, count("easy")],
      ["normal", "عادی", LEVEL_ICONS.normal, count("normal")],
      ["special", "ویژه", LEVEL_ICONS.special, count("special")],
    ] as const satisfies readonly (readonly [LevelFilter, string, LucideIcon, number])[];
  }, [puzzles, progressMap, query]);
  const issues = useMemo(() => groupByIssue(filtered), [filtered]);

  // Unfinished puzzles, most recently played (on any device) first.
  const continueList = useMemo(() => {
    const playedAt = (id: string) => progressMap[id]?.playedAt ?? 0;
    return puzzles
      .filter((p) => !p.error && puzzleStatus(progressMap[p.id]) === "progress")
      .sort((a, b) => playedAt(b.id) - playedAt(a.id) || compareIds(b, a))
      .slice(0, 3);
  }, [puzzles, progressMap]);
  // Slide the strip open only when it turns up after the page was shown (e.g. after the cloud
  // check), not on every visit to the home page.
  const [animateContinue] = useState(() => continueList.length === 0);

  const pageCount = Math.max(1, Math.ceil(issues.length / ITEMS_PER_PAGE));
  const page = Math.min(query.page, pageCount);
  const paginated = issues.slice((page - 1) * ITEMS_PER_PAGE, page * ITEMS_PER_PAGE);
  // Shown on the closed filter button, so a hidden search, filter or sort is never a surprise.
  const activeFilters =
    Number(Boolean(query.q.trim())) + Number(Boolean(query.status)) + Number(Boolean(query.paper)) + Number(query.sort !== DEFAULT_LIST_QUERY.sort);
  const [filtersOpen, setFiltersOpen] = useState(false);

  // Any filter change starts again from page 1.
  function updateFilters(patch: Partial<ListQuery>): void {
    setQuery((q) => ({ ...q, ...patch, page: 1 }));
  }

  function goToPage(target: number): void {
    setQuery((q) => ({ ...q, page: target }));
    listTopRef.current?.scrollIntoView({ block: "start" });
  }

  return (
    <main className="app-shell home-shell" dir="rtl">
      <header className="home-header">
        <div className="home-brand">
          <img className="home-logo" src={logoUrl} alt="" width={48} height={48} />
          <h1>جدول انار</h1>
        </div>
        <div className="home-header-actions">
          <WhatsNewButton />
          <UserMenu />
        </div>
      </header>

      {introduceName ? (
        <ProfileCard
          profile={profile}
          onAccept={() => {
            markCardSeen();
            void syncNow();
          }}
          onEdit={() => {
            markCardSeen();
            void syncNow();
            setEditingName(true);
          }}
        />
      ) : (
        <AppPromoCard />
      )}
      {editingName ? <ProfileDialog onClose={() => setEditingName(false)} /> : null}

      {continueList.length > 0 && (
        <section
          className={`continue-strip${animateContinue ? " continue-strip-in" : ""}`}
          aria-labelledby="continue-title"
        >
          <div className="continue-strip-inner">
            <h2 id="continue-title">ادامهٔ حل</h2>
            <div className="continue-list">
              {continueList.map((puzzle) => (
                <button
                  key={puzzle.id}
                  type="button"
                  className="continue-card"
                  onClick={() => openPuzzle(puzzle.id)}
                >
                  <span className="continue-card-head">
                    <span className="puzzle-title">{puzzle.title}</span>
                    <DifficultyBadge difficulty={puzzle.difficulty} />
                  </span>
                  <ProgressBar percent={progressMap[puzzle.id]?.percent ?? 0} />
                </button>
              ))}
            </div>
          </div>
        </section>
      )}

      <CommunityStrip />

      {puzzles.length === 0 ? (
        <EmptyLibrary sync={sync} />
      ) : (
        <>
          <div className="list-controls" ref={listTopRef}>
            <div className="list-filters">
              <ChipGroup
                label="سطح"
                value={query.level}
                options={levelOptions}
                onChange={(level) => updateFilters({ level })}
              />
              <button
                type="button"
                className="filter-toggle"
                aria-label={`جستجو و فیلتر${activeFilters > 0 ? `، ${fa(activeFilters)} مورد فعال` : ""}`}
                aria-expanded={filtersOpen}
                aria-controls="list-filter-panel"
                onClick={() => setFiltersOpen((open) => !open)}
              >
                <Search size={17} strokeWidth={2.2} aria-hidden="true" />
                <span className="filter-toggle-label">جستجو و فیلتر</span>
                {activeFilters > 0 && (
                  <span className="filter-toggle-badge">
                    {fa(activeFilters)}
                  </span>
                )}
              </button>
            </div>

            {filtersOpen && (
              <div className="filter-panel" id="list-filter-panel">
                <label className="list-search">
                  <Search size={18} strokeWidth={2.2} aria-hidden="true" />
                  <input
                    type="search"
                    placeholder="شماره، عنوان یا روزنامه"
                    aria-label="جستجوی جدول"
                    value={query.q}
                    onChange={(e) => updateFilters({ q: e.target.value })}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") e.currentTarget.blur();
                    }}
                  />
                </label>
                <ChipGroup
                  label="وضعیت"
                  value={query.status}
                  options={STATUS_OPTIONS}
                  onChange={(status) => updateFilters({ status })}
                />
                {newspapers.length > 1 && (
                  <label className="list-select">
                    <Newspaper size={15} strokeWidth={2.2} aria-hidden="true" />
                    <select
                      aria-label="روزنامه"
                      value={query.paper}
                      onChange={(e) => updateFilters({ paper: e.target.value })}
                    >
                      <option value="">همهٔ روزنامه‌ها</option>
                      {newspapers.map((paper) => (
                        <option key={paper} value={paper}>
                          {paper}
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <label className="list-select">
                  <ArrowUpDown size={15} strokeWidth={2.2} aria-hidden="true" />
                  <select
                    aria-label="مرتب‌سازی"
                    value={query.sort}
                    onChange={(e) => updateFilters({ sort: e.target.value as SortKey })}
                  >
                    {SORT_OPTIONS.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                </label>
                {/* Resets what the button's badge counts; the level tab stays. */}
                {activeFilters > 0 && (
                  <button
                    type="button"
                    className="list-clear"
                    onClick={() => setQuery({ ...DEFAULT_LIST_QUERY, level: query.level })}
                  >
                    پاک کردن
                  </button>
                )}
              </div>
            )}

          </div>

          {filtered.length === 0 ? (
            <div className="empty-state">
              <p>جدولی با این مشخصات پیدا نشد.</p>
            </div>
          ) : (
            <div className="puzzle-table-wrapper">
              <table className="puzzle-table" aria-label="فهرست جدول‌ها">
                <PuzzleTableHead />
                <tbody>
                  {paginated.map((issue) => (
                    <IssueRow
                      key={issue[0]?.id}
                      issue={issue}
                      progressMap={progressMap}
                      progressReady={progressReady}
                    />
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {pageCount > 1 && (
            <nav className="pagination" aria-label="صفحه‌بندی جدول‌ها">
              <button
                type="button"
                className="pagination-button"
                onClick={() => goToPage(page - 1)}
                disabled={page === 1}
                aria-label="صفحهٔ قبل"
              >
                <ChevronRight size={18} aria-hidden="true" />
              </button>
              {pageItems(page, pageCount).map((item, index) =>
                item === null ? (
                  <span key={`gap-${index}`} className="pagination-gap" aria-hidden="true">
                    …
                  </span>
                ) : (
                  <button
                    key={item}
                    type="button"
                    className={`pagination-button${item === page ? " is-active" : ""}`}
                    onClick={() => goToPage(item)}
                    aria-label={`صفحهٔ ${fa(item)}`}
                    aria-current={item === page ? "page" : undefined}
                  >
                    {fa(item)}
                  </button>
                ),
              )}
              <button
                type="button"
                className="pagination-button"
                onClick={() => goToPage(page + 1)}
                disabled={page === pageCount}
                aria-label="صفحهٔ بعد"
              >
                <ChevronLeft size={18} aria-hidden="true" />
              </button>
            </nav>
          )}
        </>
      )}

      <AppPromoFooter />

      <footer className="home-footer">
        <a href="#/contact">تماس با ما</a>
        <a href="https://blankuapp.github.io/PersianCrossword/privacy.html" target="_blank" rel="noopener">سیاست حریم خصوصی</a>
        <a
          className="home-repo-link"
          href="https://github.com/BlankuApp/PersianCrossword"
          target="_blank"
          rel="noreferrer"
          aria-label="مشاهده مخزن گیت‌هاب پروژه"
        >
          <GitHubIcon width={22} height={22} />
        </a>
      </footer>
    </main>
  );
}

function PuzzleTableHead() {
  return (
    <thead>
      <tr>
        <th>عنوان</th>
        <th>روزنامه</th>
        <th className="th-date">تاریخ</th>
        <th>سطح و پیشرفت</th>
      </tr>
    </thead>
  );
}

// One newspaper issue: its levels (normally normal + special) are the row's buttons.
function IssueRow({
  issue,
  progressMap,
  progressReady,
}: {
  issue: readonly PuzzleSummary[];
  progressMap: Readonly<Record<string, ProgressInfo>>;
  progressReady: boolean;
}) {
  const [first] = issue;
  if (!first) return null;
  // The newest level's day: that is what puts the row in its place in the list.
  const publishedAt = issue.reduce((latest, p) => (p.publishedAt > latest ? p.publishedAt : latest), "");
  const allDone = issue.every((p) => progressMap[p.id]?.status === "done");

  return (
    <tr className={`puzzle-row${allDone ? " puzzle-row-done" : ""}`}>
      <td className="td-title">
        <span className="puzzle-title">{first.title}</span>
      </td>
      <td className="td-newspaper">{first.newspaper || "—"}</td>
      <td className="td-date">{formatDate(publishedAt)}</td>
      <td className="td-levels">
        <div className="level-buttons">
          {issue.map((puzzle) => (
            <LevelButton
              key={puzzle.id}
              puzzle={puzzle}
              progress={progressMap[puzzle.id]}
              progressPending={!progressReady && !progressMap[puzzle.id]}
            />
          ))}
        </div>
      </td>
    </tr>
  );
}

function LevelButton({
  puzzle,
  progress,
  progressPending,
}: {
  puzzle: PuzzleSummary;
  progress: ProgressInfo | undefined;
  // The cloud progress check is still running and this device knows nothing about the puzzle.
  progressPending: boolean;
}) {
  const pct = progress?.percent ?? 0;
  const done = progress?.status === "done";
  const level = difficultyLevel(puzzle.difficulty);
  const Icon = LEVEL_ICONS[level];
  const label = puzzle.difficulty?.trim() || "جدول";
  const state = puzzle.error ? "خطا در داده" : done ? "تکمیل شده" : pct > 0 ? `${fa(pct)}٪` : "شروع نشده";

  return (
    <button
      type="button"
      className={`level-btn level-btn-${level}${done ? " is-done" : ""}${puzzle.error ? " is-error" : ""}`}
      onClick={() => openPuzzle(puzzle.id)}
      title={puzzle.error ?? `شناسه ${puzzle.id}`}
      aria-label={`باز کردن ${puzzle.title}، ${label}، ${state}`}
    >
      <Icon size={16} strokeWidth={2.2} aria-hidden="true" />
      <span>{label}</span>
      <span className="level-btn-state">
        {puzzle.error ? (
          "خطا"
        ) : done ? (
          <CircleCheck size={17} strokeWidth={2.4} aria-hidden="true" />
        ) : pct > 0 ? (
          `${fa(pct)}٪`
        ) : progressPending ? (
          <span className="skeleton" style={{ width: 26 }} />
        ) : null}
      </span>
      {!done && pct > 0 && <span className="level-btn-fill" style={{ width: `${pct}%` }} />}
    </button>
  );
}
