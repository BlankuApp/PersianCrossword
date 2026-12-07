import { useCallback, useId, useMemo, useState, type DragEvent, type KeyboardEvent } from "react";
import { FilePlus2 } from "lucide-react";
import { normalizePersianText, splitPersianGraphemes, type CrosswordJson } from "../../src/index";
import { countMissingLetters } from "../../shared/cloudPuzzles";
import { PuzzleMetaEditor } from "../components/PuzzleMetaEditor";
import { applyMetaForm, metaFormOf, metaIdProblem } from "../components/puzzleMeta";
import { toPersianDigits } from "../persianNumbers";
import { createDraft } from "./adminApi";
import { AdminHelp } from "./AdminHelp";
import { ImageCropper } from "./ImageCropper";
import { newPuzzleId, planImport, type ImportFile } from "./importPlan";
import { CheckItem, ClueList, PicturePane, StepHead, readClueDoc } from "./PhotoImportSection";
import { validateStoredPuzzleJson } from "./puzzleValidation";

type Json = Record<string, unknown> & { meta?: Record<string, unknown> };
const errorText = (e: unknown) => e instanceof Error ? e.message : String(e);
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === "object" && value !== null && !Array.isArray(value);
const isGrid = (value: unknown): value is string[][] => Array.isArray(value) && value.length > 0 && value.every((r) => Array.isArray(r) && r.every((c) => typeof c === "string"));
const imageFile = (name: string, image: string): ImportFile => ({ name, bytes: Uint8Array.from(atob(image.split(",")[1]!), (c) => c.charCodeAt(0)) });

// One puzzle at a time: the full JSON (pasted, picked or dropped), plus the source and answer images cut
// from a picture the way the AI build does, previewed side by side before the draft is made.
export function JsonImportSection({ takenIds }: { takenIds: ReadonlySet<string> }) {
  const fieldId = useId();
  const [jsonText, setJsonText] = useState("");
  const [sourceImage, setSourceImage] = useState<string | null>(null);
  const [solutionImage, setSolutionImage] = useState<string | null>(null);
  const [tab, setTab] = useState<"source" | "solution">("source");
  const [focusCell, setFocusCell] = useState<readonly [number, number] | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [savedId, setSavedId] = useState("");
  // Bumped per loaded puzzle: remounts the croppers so one puzzle's images never ride along with the next.
  const [puzzleKey, setPuzzleKey] = useState(0);
  const changeSource = useCallback((image: string | null) => { setSourceImage(image); setSavedId(""); }, []);
  const changeSolution = useCallback((image: string | null) => { setSolutionImage(image); setSavedId(""); }, []);

  const parsed = useMemo((): { json: Json | null; error: string } => {
    if (!jsonText.trim()) return { json: null, error: "" };
    try {
      const value: unknown = JSON.parse(jsonText);
      return isRecord(value) ? { json: value, error: "" } : { json: null, error: "JSON باید یک شیء جدول باشد." };
    } catch { return { json: null, error: "قالب JSON معتبر نیست؛ نشانه‌ها و گیومه‌ها را بررسی کنید." }; }
  }, [jsonText]);
  const json = parsed.json;
  const validation = useMemo(() => json ? validateStoredPuzzleJson(json) : null, [json]);
  const grid = json && isGrid(json.grid) ? json.grid : null;
  const rows = grid?.length ?? 0, cols = grid ? Math.max(...grid.map((r) => r.length)) : 0;
  const id = json?.meta?.id === undefined ? "" : String(json.meta.id);
  const idProblem = json ? metaIdProblem(id, "", takenIds) : "";
  const missing = grid ? countMissingLetters({ grid }) : 0;
  const clueDoc = useMemo(() => readClueDoc(jsonText), [jsonText]);
  const ready = !!validation?.valid && !idProblem;
  const blocker = !json ? parsed.error || "فایل JSON جدول را انتخاب کنید یا متن آن را بچسبانید."
    : !validation?.valid ? "ساختار جدول درست نیست؛ خطاهای JSON را اصلاح کنید."
    : idProblem ? `شناسه: ${idProblem}` : "";

  function load(text: string, fileName = "") {
    setMessage(""); setSavedId(""); setPuzzleKey((k) => k + 1);
    try {
      const value: unknown = JSON.parse(text);
      // Same fallback as the batch import (file name), else the next free number, so the id can be checked here.
      if (isRecord(value) && !(isRecord(value.meta) && value.meta.id !== undefined)) {
        const meta = isRecord(value.meta) ? value.meta : {};
        value.meta = { ...meta, id: fileName.replace(/\.json$/i, "") || newPuzzleId(takenIds) };
        text = JSON.stringify(value, null, 2);
      }
    } catch { /* shown as a JSON error below */ }
    setJsonText(text);
  }

  async function readFile(file: File | undefined) {
    if (!file) return;
    if (!/\.json$/i.test(file.name) && file.type !== "application/json") { setMessage("فقط فایل JSON را اینجا بیندازید؛ تصویرها را در بخش تصویرها بگذارید."); return; }
    load(await file.text(), file.name);
  }

  function drop(e: DragEvent) {
    if (busy || !e.dataTransfer.types.includes("Files")) return;
    e.preventDefault();
    void readFile(e.dataTransfer.files[0]);
  }

  // Edits from the preview go back into the JSON text, which stays the one source of truth.
  function update(change: (json: Json) => void) {
    if (!json) return;
    const next = structuredClone(json);
    change(next);
    setJsonText(JSON.stringify(next, null, 2)); setSavedId("");
  }

  async function save() {
    if (!json || !ready) return;
    setBusy(true); setMessage("");
    try {
      const slug = id.trim();
      const withMeta = applyMetaForm(json as unknown as CrosswordJson, { ...metaFormOf(json as unknown as CrosswordJson, slug), sourceFile: `${slug}-clues.png` }, !!sourceImage);
      // Without a source image, drop a sourceFile the JSON brought along: the import would look for that file.
      const { sourceFile: _dropped, ...metaWithoutSource } = withMeta.meta ?? {};
      const final = sourceImage ? withMeta : { ...withMeta, meta: metaWithoutSource };
      const files: ImportFile[] = [{ name: `${slug}.json`, bytes: new TextEncoder().encode(JSON.stringify(final, null, 2)) }];
      if (solutionImage) files.push(imageFile(`${slug}.png`, solutionImage));
      if (sourceImage) files.push(imageFile(`${slug}-clues.png`, sourceImage));
      const plan = planImport(files, takenIds);
      if (plan.problems.length || !plan.drafts[0]) throw new Error(plan.problems.join("\n"));
      await createDraft(plan.drafts[0]);
      setSavedId(slug);
    } catch (e) { setMessage(errorText(e)); }
    finally { setBusy(false); }
  }

  function tabKeys(e: KeyboardEvent<HTMLButtonElement>) {
    if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
    e.preventDefault();
    const next = tab === "source" ? "solution" : "source";
    setTab(next);
    document.getElementById(`${fieldId}-tab-${next}`)?.focus();
  }

  return (
    <section className="ai-build" aria-labelledby={`${fieldId}-title`}>
      <header className="ai-build-header">
        <h2 id={`${fieldId}-title`}>افزودن جدول با JSON <AdminHelp label="افزودن با JSON">فایل JSON کامل جدول را انتخاب کنید، روی کادر بیندازید یا متن آن را بچسبانید. تصویر منبع (پرسش‌ها) و تصویر پاسخ اختیاری‌اند و مثل ساخت با هوش‌واره برش می‌خورند. پاسخ‌ها، پرسش‌ها و شناسه را کنار تصویرها بررسی کنید، سپس پیش‌نویس بسازید.</AdminHelp></h2>
      </header>

      <section className="ai-card" aria-labelledby={`${fieldId}-step1`} onDragOver={(e) => { if (!busy && e.dataTransfer.types.includes("Files")) e.preventDefault(); }} onDrop={drop}>
        <StepHead number={1} id={`${fieldId}-step1`} title="فایل JSON" state={validation?.valid ? "done" : json || parsed.error ? "problem" : "todo"}
          status={validation?.valid ? `${toPersianDigits(rows)}×${toPersianDigits(cols)} درست است` : json || parsed.error ? "نیاز به اصلاح" : "بدون فایل"} />
        <div className="ai-source">
          <label className="admin-button admin-button-primary admin-file-picker">
            <FilePlus2 size={16} aria-hidden="true" />
            انتخاب فایل JSON
            <input type="file" accept=".json,application/json" disabled={busy} onChange={(e) => { void readFile(e.target.files?.[0]); e.target.value = ""; }} />
          </label>
          <span className="admin-note">یا فایل را اینجا بکشید یا متن JSON را در کادر زیر بچسبانید.</span>
        </div>
        <label className="photo-result">
          <span className="ai-sr">متن JSON جدول (قابل ویرایش)</span>
          <textarea dir="ltr" value={jsonText} disabled={busy} onChange={(e) => { setJsonText(e.target.value); setSavedId(""); }} onPaste={(e) => {
            // A whole pasted file gets the same id fallback as a picked one.
            const text = e.clipboardData.getData("text");
            if (!jsonText.trim() && text) { e.preventDefault(); load(text); }
          }} placeholder={'{"version":3,"grid":[["ا","","ب"]],"clues":{"horizontal":{},"vertical":{}},"meta":{"id":"328"}}'} />
        </label>
        {parsed.error ? <p className="admin-error" role="alert">{parsed.error}</p> : null}
        {validation && !validation.valid ? <ul className="admin-problems">{validation.issues.map((issue, i) => <li key={i}>{toPersianDigits(issue.message)}</li>)}</ul> : null}
      </section>

      <section className="ai-card ai-work" aria-label="تصویرها و پیش‌نمایش">
        <div className="ai-tabs" role="tablist" aria-label="تصویرها">
          {(["source", "solution"] as const).map((kind, i) => {
            const image = kind === "source" ? sourceImage : solutionImage;
            return <button key={kind} type="button" role="tab" id={`${fieldId}-tab-${kind}`} aria-selected={tab === kind} aria-controls={`${fieldId}-panel-${kind}`} tabIndex={tab === kind ? 0 : -1} onClick={() => setTab(kind)} onKeyDown={tabKeys}>
              <span className="ai-num" aria-hidden="true">{toPersianDigits(i + 2)}</span>
              <span>{kind === "source" ? "پرسش‌ها و تصویر منبع" : "جدول پاسخ و تصویر آن"}</span>
              <span className={`ai-pill ai-pill-${image ? "done" : "todo"}`}>{image ? "تصویر دارد" : "بدون تصویر (اختیاری)"}</span>
            </button>;
          })}
        </div>

        <div role="tabpanel" id={`${fieldId}-panel-source`} aria-labelledby={`${fieldId}-tab-source`} className="ai-panel" hidden={tab !== "source"}>
          <div className="ai-source">
            <div className="ai-source-title"><h3>تصویر منبع</h3><AdminHelp label="تصویر منبع">تصویر روزنامه را انتخاب، رها یا جای‌گذاری کنید و دور ستون‌های پرسش کادر بکشید. برش‌ها از بالا به پایین در یک ستون چیده می‌شوند و تصویر منبع جدول می‌شوند.</AdminHelp></div>
            <ImageCropper key={puzzleKey} multiple disabled={busy} onChange={changeSource} showPreview={false} />
          </div>
          <div className="ai-split">
            <PicturePane image={sourceImage} alt="تصویر منبع برش‌خورده" download="clues.png" empty="تصویر منبع را انتخاب کنید و دور ستون‌های پرسش کادر بکشید." />
            <div className="ai-pane">
              <div className="ai-pane-head"><span>پرسش‌های JSON</span></div>
              <div className="ai-pane-body">
                <ClueList doc={clueDoc} text={jsonText} disabled={busy} showJson={() => document.getElementById(`${fieldId}-title`)?.scrollIntoView?.({ behavior: "smooth" })}
                  onEdit={(dir, key, index, value) => update((j) => { ((j.clues as Record<string, Record<string, string[]>>)[dir]![key]!)[index] = value; })} />
              </div>
            </div>
          </div>
        </div>

        <div role="tabpanel" id={`${fieldId}-panel-solution`} aria-labelledby={`${fieldId}-tab-solution`} className="ai-panel" hidden={tab !== "solution"}>
          <div className="ai-source">
            <div className="ai-source-title"><h3>تصویر پاسخ</h3><AdminHelp label="تصویر پاسخ">فقط خود شبکهٔ پاسخ را بدون شماره‌های حاشیه برش بزنید تا خانهٔ انتخاب‌شده روی تصویر درست نشان داده شود.</AdminHelp></div>
            <ImageCropper key={puzzleKey} multiple={false} disabled={busy} onChange={changeSolution} showPreview={false} />
          </div>
          <div className="ai-split">
            <PicturePane image={solutionImage} alt="جدول پاسخ برش‌خورده" download="grid.png" empty="تصویر جدول پاسخ را انتخاب کنید و دور خود شبکه کادر بکشید."
              highlight={focusCell && grid ? { top: focusCell[0] / rows, left: (cols - 1 - focusCell[1]) / cols, width: 1 / cols, height: 1 / rows } : null} />
            <div className="ai-pane">
              <div className="ai-pane-head"><span>پاسخ‌نامهٔ JSON</span></div>
              <div className="ai-pane-body">
                {grid ? <div className="photo-grid-editor">
                  <div className="photo-grid-preview" dir="rtl" role="group" aria-label="خانه‌های جدول پاسخ" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))`, maxWidth: `${cols * 2.4}em` }} onMouseLeave={() => setFocusCell(null)} onBlur={() => setFocusCell(null)}>
                    {grid.flatMap((row, r) => row.map((letter, c) => <input key={`${r},${c}`} aria-label={`خانهٔ ردیف ${toPersianDigits(r + 1)} ستون ${toPersianDigits(c + 1)} از راست`}
                      className={letter === "" ? "photo-grid-block" : !letter.trim() ? "photo-grid-missing" : ""} value={letter.trim()} disabled={busy} autoComplete="off" spellCheck={false}
                      onMouseEnter={() => setFocusCell([r, c])} onFocus={(e) => { e.currentTarget.select(); setFocusCell([r, c]); }}
                      onChange={(e) => update((j) => { (j.grid as string[][])[r]![c] = splitPersianGraphemes(normalizePersianText(e.target.value.trim())).at(-1) ?? ""; })} />))}
                  </div>
                </div> : <p className="ai-empty">{json ? "شبکهٔ جدول (grid) در JSON پیدا نشد." : "پس از وارد کردن JSON، پاسخ‌نامه اینجا نشان داده می‌شود."}</p>}
              </div>
            </div>
          </div>
          {grid ? <p className="ai-hint">خانه‌ها را با تصویر مقایسه کنید؛ خالی کردن خانه آن را سیاه می‌کند. خانه‌های زرد هنوز حرف ندارند.</p> : null}
        </div>
      </section>

      <section className="ai-card" aria-labelledby={`${fieldId}-step4`}>
        <StepHead number={4} id={`${fieldId}-step4`} title="مشخصات و بررسی" state={savedId ? "done" : ready ? "todo" : "problem"} status={savedId ? "ساخته شد" : ready ? "آماده" : "مانده"} />
        {json && grid ? <PuzzleMetaEditor
          value={{ ...metaFormOf(json as unknown as CrosswordJson, id), sourceFile: sourceImage ? `${id.trim()}-clues.png` : "" }}
          onChange={(form) => update((j) => { Object.assign(j, applyMetaForm(j as unknown as CrosswordJson, form, false)); })}
          takenIds={takenIds} sourceFile={sourceImage ? "auto" : "none"} size={{ rows, cols }} disabled={busy} hideIdProblem={!!savedId} /> : null}
        <ul className="ai-checks" aria-label="بررسی‌ها">
          <CheckItem state={validation?.valid ? "done" : json || parsed.error ? "problem" : "todo"}>ساختار جدول و تعداد پرسش‌های هر ردیف و ستون با جای واژه‌ها می‌خواند</CheckItem>
          <CheckItem state={savedId || (json && !idProblem) ? "done" : json ? "problem" : "todo"}>شناسهٔ جدول معتبر و تازه است{id ? <> (<bdi dir="ltr">{toPersianDigits(id)}</bdi>)</> : null}</CheckItem>
          <CheckItem state={!json ? "todo" : missing ? "problem" : "done"}>{missing ? `${toPersianDigits(missing)} خانه هنوز حرف ندارد؛ پیش‌نویس ساخته می‌شود ولی برای انتشار باید کامل شود.` : "همهٔ خانه‌ها حرف دارند"}</CheckItem>
          <CheckItem state={sourceImage ? "done" : "todo"}>تصویر منبع {sourceImage ? "برش خورده است" : "ندارد (اختیاری)"}</CheckItem>
          <CheckItem state={solutionImage ? "done" : "todo"}>تصویر پاسخ {solutionImage ? "برش خورده است" : "ندارد (اختیاری)"}</CheckItem>
        </ul>
      </section>

      <div className="ai-savebar">
        <div className="ai-savebar-text" role="status">
          {savedId ? <>پیش‌نویس ساخته شد. <a href={`#/admin/draft/${encodeURIComponent(savedId)}`}>باز کردن برای حل و ویرایش</a></>
            : busy ? "در حال ساخت پیش‌نویس…" : blocker ? <>مانده: <strong>{blocker}</strong></> : "همه‌چیز آماده است."}
        </div>
        <button type="button" className="admin-button admin-button-primary" disabled={busy || !ready || !!savedId} onClick={() => void save()}>{busy ? "در حال ساخت…" : "ساخت پیش‌نویس"}</button>
        {message ? <p className="admin-error" role="alert">{message}</p> : null}
      </div>
    </section>
  );
}
