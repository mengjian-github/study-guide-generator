"use client";

import { useRef, useState } from "react";
import {
  buildCheatSheet,
  buildStudyGuide,
  type CheatSheetResult,
  type GuideSection,
  type KeyTerm,
  type StudyGuideResult,
} from "@/lib/study-guide";
import { extractPdfText, readFileBytes, type PdfTextResult } from "@/lib/pdf-text";

type UiStrings = Record<string, string | undefined>;

export type StudyToolProps = {
  t?: UiStrings;
  variant?: "guide" | "sheet";
  startWithPdf?: boolean;
  sampleText?: string;
  sampleLabel?: string;
  paywall?: React.ReactNode;
  onResult?: (wordCount: number) => void;
};

const SAMPLE_LECTURE = `Cell membranes
The phospholipid bilayer is two layers of phospholipids. Hydrophilic heads face the fluid and the hydrophobic tails face each other. Cholesterol sits between the tails.
Passive transport moves a substance down its concentration gradient and needs no energy. Active transport moves a substance against its gradient and burns ATP.
Facilitated diffusion uses a channel protein and still moves down the gradient.

Enzymes
An enzyme is a protein that speeds a chemical reaction without being used up. The active site is the pocket where the substrate binds. Activation energy is the energy needed to start a reaction.
Temperature and pH change the shape of the active site. Denaturation means the enzyme loses its shape and can no longer bind its substrate.`;

function text(key: string, t: UiStrings | undefined, fallback: string): string {
  const v = t?.[key];
  return typeof v === "string" && v.trim() ? v : fallback;
}

function esc(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

function guideToMarkdown(g: StudyGuideResult): string {
  const out: string[] = [`# ${g.title}`, ""];
  for (const s of g.sections) {
    out.push(`## ${s.title}${s.page ? ` (p. ${s.pages.join(", ")})` : ""}`);
    if (s.concepts.length) out.push(s.concepts.map((c) => `- ${c}`).join("\n"));
    if (s.terms.length) {
      out.push("");
      out.push(s.terms.map((t) => `**${t.term}**${t.page ? ` (p. ${t.page})` : ""} — ${t.definition}`).join("\n"));
    }
    if (s.questions.length) {
      out.push("");
      out.push(s.questions.map((q, i) => `${i + 1}. ${q.question}\n   Answer: ${q.answer}`).join("\n"));
    }
    out.push("");
  }
  out.push("## Review checklist");
  out.push(g.checklist.map((c) => `- [ ] ${c.label}${c.page ? ` (p. ${c.page})` : ""}`).join("\n"));
  return out.join("\n");
}

function sheetToMarkdown(s: CheatSheetResult): string {
  const out: string[] = [`# ${s.title} — one-page cheat sheet`, ""];
  if (s.terms.length) {
    out.push("## Key terms");
    out.push(s.terms.map((t) => `- **${t.term}**${t.page ? ` (p. ${t.page})` : ""} — ${t.definition}`).join("\n"));
    out.push("");
  }
  if (s.formulas.length) {
    out.push("## Formulas");
    out.push(s.formulas.map((f) => `- ${f.text}${f.page ? ` (p. ${f.page})` : ""}`).join("\n"));
    out.push("");
  }
  if (s.cues.length) {
    out.push("## Sections to recall");
    out.push(s.cues.map((c) => `- ${c.label}${c.page ? ` (p. ${c.page})` : ""}`).join("\n"));
  }
  return out.join("\n");
}

function downloadText(name: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function StudyTools({
  t,
  variant = "guide",
  startWithPdf = false,
  sampleText,
  sampleLabel,
  paywall,
  onResult,
}: StudyToolProps) {
  const [textValue, setTextValue] = useState("");
  const [fileName, setFileName] = useState("");
  const [pages, setPages] = useState<{ page: number; text: string }[] | null>(null);
  const [state, setState] = useState<"idle" | "working" | "done" | "error">("idle");
  const [isSample, setIsSample] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("");
  const [error, setError] = useState("");
  const [guide, setGuide] = useState<StudyGuideResult | null>(null);
  const [sheet, setSheet] = useState<CheatSheetResult | null>(null);
  const [revealed, setRevealed] = useState<Record<string, boolean>>({});
  const [over, setOver] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const resultRef = useRef<HTMLDivElement>(null);

  const hasInput = pages !== null || textValue.trim().length > 0;

  const resetResult = () => {
    setGuide(null);
    setSheet(null);
    setRevealed({});
  };

  const handleFile = async (file: File | null | undefined) => {
    if (!file) return;
    resetResult();
    setIsSample(false);
    setError("");
    setState("idle");
    if (!/\.pdf$/i.test(file.name) && file.type !== "application/pdf") {
      setFileName(file.name);
      setPages(null);
      setState("error");
      setError(text("notPdf", t, "That file is not a PDF. Export your document or slides to PDF, or paste the text instead."));
      return;
    }
    setFileName(file.name);
    setState("working");
    setProgress(10);
    setStage(text("readingPdf", t, "Reading the PDF text layer…"));
    try {
      const bytes = await readFileBytes(file);
      setProgress(35);
      const result: PdfTextResult = await extractPdfText(bytes);
      if (!result.ok) {
        setPages(null);
        setState("error");
        setError(
          result.reason === "not_pdf"
            ? text("notPdf", t, "That file is not a PDF. Export your document or slides to PDF, or paste the text instead.")
            : text("noTextLayer", t, "No text layer was found. This looks like a scanned PDF — use a searchable copy, or paste the text below."),
        );
        return;
      }
      setProgress(80);
      setPages(result.pages.map((p) => ({ page: p.page, text: p.text })));
      setStage(text("pdfReady", t, "PDF read. Ready to build."));
      setState("idle");
      setProgress(0);
    } catch {
      setPages(null);
      setState("error");
      setError(text("pdfReadError", t, "The PDF could not be read. Try another copy, or paste the text below."));
    }
  };

  const run = (override?: { text?: string; pages?: { page: number; text: string }[] | null; sample?: boolean }) => {
    const inputText = override?.text ?? textValue;
    const inputPages = override && override.pages !== undefined ? override.pages : pages;
    const sample = !!override?.sample;
    setIsSample(sample);
    if (inputPages === null && inputText.trim().length === 0) {
      setState("error");
      setError(text("needInput", t, "Paste your notes or choose a text-based PDF first."));
      return;
    }
    resetResult();
    setError("");
    setState("working");
    setProgress(20);
    setStage(text("building", t, "Grouping your material into sections…"));
    window.setTimeout(() => {
      try {
        const input = inputPages
          ? { pages: inputPages.map((p) => ({ page: p.page, text: p.text })), sourceLabel: fileName || "PDF" }
          : { text: inputText, sourceLabel: sample ? text("sampleLectureLabel", t, "Sample lecture (not your notes)") : "Notes" };
        setProgress(70);
        if (variant === "sheet") {
          const out = buildCheatSheet(input);
          if (!out.ok) {
            setState("error");
            setError(
              out.error === "too_short"
                ? text("tooShort", t, "That is too short to build a sheet. Add a few paragraphs or a full page of notes.")
                : text("emptyInput", t, "Paste your notes or choose a text-based PDF first."),
            );
            return;
          }
          setSheet(out);
          onResult?.(out.wordCount);
        } else {
          const out = buildStudyGuide(input);
          if (!out.ok) {
            setState("error");
            setError(
              out.error === "too_short"
                ? text("tooShort", t, "That is too short to build a guide. Add a few paragraphs or a full page of notes.")
                : text("emptyInput", t, "Paste your notes or choose a text-based PDF first."),
            );
            return;
          }
          setGuide(out);
          onResult?.(out.wordCount);
        }
        setProgress(100);
        setStage(text("done", t, "Done."));
        setState("done");
        window.setTimeout(() => resultRef.current?.scrollIntoView({ block: "nearest", behavior: "smooth" }), 60);
      } catch {
        setState("error");
        setError(text("buildError", t, "The guide could not be built from this input. Check the text and try again."));
      }
    }, 30);
  };

  const loadSample = () => {
    const sample = sampleText || SAMPLE_LECTURE;
    resetResult();
    setPages(null);
    setFileName("");
    setError("");
    setState("idle");
    run({ text: sample, pages: null, sample: true });
  };

  const clearAll = () => {
    setTextValue("");
    setPages(null);
    setFileName("");
    setIsSample(false);
    resetResult();
    setError("");
    setState("idle");
    setProgress(0);
  };

  const onDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setOver(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) void handleFile(file);
  };

  const revealKey = (si: number, qi: number) => `${si}-${qi}`;

  return (
    <section
      className="sg-tool"
      data-tool-root
      data-capability={variant === "sheet" ? "cheat-sheet" : startWithPdf ? "pdf-to-study-guide" : "study-guide"}
      data-tool={variant === "sheet" ? "cheat-sheet" : startWithPdf ? "pdf-to-study-guide" : "study-guide"}
      data-operation="tool-spec"
      data-state={state === "done" ? "success" : state}
    >
      <div className="sg-tool-head">
        <h2>{variant === "sheet" ? text("toolSheetTitle", t, "Make a one-page cheat sheet") : text("toolTitle", t, "Build your study guide")}</h2>
      </div>

      <div className="sg-tool-inputs">
        <div
          className={`sg-drop${over ? " is-over" : ""}`}
          data-dropzone
          onDragOver={(e) => {
            e.preventDefault();
            setOver(true);
          }}
          onDragLeave={() => setOver(false)}
          onDrop={onDrop}
        >
          <label className="sg-drop-label">
            {text("choosePdf", t, "Drop a text-based PDF here, or choose one")}
            <small>{text("pdfHint", t, "Text-based PDF only. Scans with no text layer cannot be read.")}</small>
          </label>
          <input
            ref={fileRef}
            id="sg-pdf"
            type="file"
            aria-label={text("choosePdf", t, "Choose a PDF to turn into a study guide")}
            accept="application/pdf,.pdf"
            data-tool-input="pdf"
            className="sg-file-input"
            style={{ position: "absolute", width: 1, height: 1, opacity: 0, overflow: "hidden" }}
            onChange={(e) => void handleFile(e.target.files?.[0])}
          />
          <button type="button" className="sg-btn" onClick={() => fileRef.current?.click()}>
            {text("chooseFile", t, "Choose file")}
          </button>
          {fileName ? (
            <span className="sg-file-status">
              {fileName}
              {pages ? ` · ${pages.length} ${pages.length === 1 ? "page" : "pages"}` : ""}
            </span>
          ) : null}
        </div>

        <div>
          <label className="sg-field-label" htmlFor="sg-notes">
            {text("pasteLabel", t, "Or paste your class notes")}
          </label>
          <textarea
            id="sg-notes"
            className="sg-textarea"
            data-tool-input="notes"
            placeholder={text("pastePlaceholder", t, "Paste a lecture page, a chapter or your own notes here…")}
            value={textValue}
            onChange={(e) => {
              setTextValue(e.target.value);
              setIsSample(false);
              if (pages) setPages(null);
              if (state === "error") {
                setError("");
                setState("idle");
              }
            }}
          />
        </div>
      </div>

      <div className="sg-actions">
        <button
          type="button"
          className="sg-btn sg-btn-primary"
          data-tool-run="true"
          data-jtbd-action
          aria-disabled={hasInput ? undefined : "true"}
          aria-busy={state === "working" ? "true" : undefined}
          onClick={() => run()}
        >
          {state === "working"
            ? text("working", t, "Building…")
            : variant === "sheet"
              ? text("runSheet", t, "Make my cheat sheet")
              : text("runGuide", t, "Make my study guide")}
        </button>
        {hasInput || state === "done" ? (
          <button type="button" className="sg-btn sg-btn-quiet" onClick={clearAll}>
            {text("startOver", t, "Start over")}
          </button>
        ) : null}
      </div>

      <div className="sg-sample-row">
        <button type="button" className="sg-btn sg-btn-quiet" data-tool-sample="true" onClick={loadSample}>
          {sampleLabel || text("trySample", t, "Try a sample lecture")}
        </button>
        <small>{text("sampleLectureLabel", t, "Sample lecture (not your notes)")}</small>
      </div>

      {state === "error" && error ? (
        <p className="sg-error" role="alert" data-tool-error>
          {error}
        </p>
      ) : null}

      {state === "working" ? (
        <div className="sg-progress" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
          <p className="sg-progress-label">{stage}</p>
          <div className="sg-progress-track">
            <div className="sg-progress-fill" style={{ width: `${progress}%` }} />
          </div>
        </div>
      ) : null}

      <div className="sg-result" data-tool-output data-state={state} data-sample={isSample ? "true" : undefined} ref={resultRef}>
        {state === "done" && isSample ? (
          <p className="sg-sample-note" data-tool-sample-note>
            {text("sampleDataNote", t, "Sample data — not your work")}
          </p>
        ) : null}
        {state === "done" && guide ? (
          <>
            <div className="sg-result-head">
              <h3 className="sg-result-title">
                {text("resultTitle", t, "Your study guide")} · {guide.sectionCount} {text("sectionsWord", t, "sections")} · {guide.termCount}{" "}
                {text("termsWord", t, "key terms")}
              </h3>
              <div className="sg-result-actions">
                <button type="button" className="sg-btn" data-tool-download="md" onClick={() => downloadText("study-guide.md", guideToMarkdown(guide), "text/markdown")}>
                  {text("downloadMd", t, "Download .md")}
                </button>
                <button type="button" className="sg-btn" data-tool-download="txt" onClick={() => downloadText("study-guide.txt", guideToMarkdown(guide), "text/plain")}>
                  {text("downloadTxt", t, "Download .txt")}
                </button>
                <button type="button" className="sg-btn" onClick={() => window.print()}>
                  {text("print", t, "Print")}
                </button>
              </div>
            </div>
            <p className="sg-empty-prompt">
              {text("sourceLine", t, "Source")}: {guide.sourceLabel} · {guide.wordCount} {text("wordsWord", t, "words")}
              {guide.pageCount > 1 ? ` · ${guide.pageCount} ${text("pagesWord", t, "pages")}` : ""}
            </p>
            <div className="sg-result-body">
              {guide.sections.map((s: GuideSection, si: number) => (
                <section className="sg-guide-section" key={`${s.title}-${si}`}>
                  <h4 contentEditable suppressContentEditableWarning>
                    {s.title}
                    {s.pages.length ? <span className="sg-page-tag">{s.pages.length > 1 ? `pp. ${s.pages.join(", ")}` : `p. ${s.pages[0]}`}</span> : null}
                  </h4>
                  {s.concepts.length ? (
                    <ul className="sg-concepts">
                      {s.concepts.map((c, ci) => (
                        <li key={ci} contentEditable suppressContentEditableWarning>
                          {c}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {s.terms.length ? (
                    <ul className="sg-terms">
                      {s.terms.map((term: KeyTerm, ti) => (
                        <li key={`${term.term}-${ti}`}>
                          <span className="sg-term" contentEditable suppressContentEditableWarning>
                            {term.term}
                            {term.page ? <span className="sg-page-tag">p. {term.page}</span> : null}
                          </span>{" "}
                          — <span contentEditable suppressContentEditableWarning>{term.definition}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {s.questions.length ? (
                    <div className="sg-questions">
                      {s.questions.map((q, qi) => {
                        const k = revealKey(si, qi);
                        const open = !!revealed[k];
                        return (
                          <div className="sg-q" key={k}>
                            <p>
                              {q.question}
                              {q.page ? <span className="sg-page-tag">p. {q.page}</span> : null}
                            </p>
                            <button
                              type="button"
                              className="sg-btn sg-btn-quiet"
                              aria-expanded={open}
                              onClick={() => setRevealed((prev) => ({ ...prev, [k]: !prev[k] }))}
                            >
                              {open ? text("hideAnswer", t, "Hide answer") : text("reveal", t, "Reveal answer")}
                            </button>
                            <p className="sg-q-reveal" hidden={!open}>
                              {q.answer}
                            </p>
                          </div>
                        );
                      })}
                    </div>
                  ) : null}
                </section>
              ))}
              <section>
                <h4 className="sg-result-title">{text("checklistTitle", t, "Review checklist")}</h4>
                <ul className="sg-checklist">
                  {guide.checklist.map((c, ci) => (
                    <li key={ci}>
                      <label>
                        <input type="checkbox" />
                        <span>
                          {c.label}
                          {c.page ? <span className="sg-page-tag">p. {c.page}</span> : null}
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              </section>
            </div>
            {paywall}
          </>
        ) : null}

        {state === "done" && sheet ? (
          <>
            <div className="sg-result-head">
              <h3 className="sg-result-title">{text("sheetResultTitle", t, "Your one-page cheat sheet")}</h3>
              <div className="sg-result-actions">
                <button type="button" className="sg-btn" data-tool-download="md" onClick={() => downloadText("cheat-sheet.md", sheetToMarkdown(sheet), "text/markdown")}>
                  {text("downloadMd", t, "Download .md")}
                </button>
                <button type="button" className="sg-btn" data-tool-download="txt" onClick={() => downloadText("cheat-sheet.txt", sheetToMarkdown(sheet), "text/plain")}>
                  {text("downloadTxt", t, "Download .txt")}
                </button>
                <button type="button" className="sg-btn" onClick={() => window.print()}>
                  {text("print", t, "Print")}
                </button>
              </div>
            </div>
            <div className="sg-sheet">
              <h4 className="sg-sheet-title">{sheet.title}</h4>
              <div className="sg-sheet-grid">
                <div>
                  <strong>{text("keyTerms", t, "Key terms")}</strong>
                  <ul>
                    {sheet.terms.map((term, i) => (
                      <li key={`${term.term}-${i}`}>
                        <strong>{term.term}</strong>
                        {term.page ? ` (p. ${term.page})` : ""} — {term.definition}
                      </li>
                    ))}
                  </ul>
                </div>
                {sheet.formulas.length ? (
                  <div>
                    <strong>{text("formulas", t, "Formulas")}</strong>
                    <ul>
                      {sheet.formulas.map((f, i) => (
                        <li key={i}>
                          {f.text}
                          {f.page ? ` (p. ${f.page})` : ""}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
                {sheet.cues.length ? (
                  <div>
                    <strong>{text("sectionsWord", t, "Sections")}</strong>
                    <ul>
                      {sheet.cues.map((c, i) => (
                        <li key={i}>
                          {c.label}
                          {c.page ? ` (p. ${c.page})` : ""}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </div>
            </div>
            {paywall}
          </>
        ) : null}
      </div>
    </section>
  );
}

export { SAMPLE_LECTURE, guideToMarkdown, sheetToMarkdown, esc };
