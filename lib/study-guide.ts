// Deterministic, dependency-free study-guide and cheat-sheet engine.
// Input text (pasted notes) or extracted PDF pages -> sectioned guide with
// key terms, definitions, page numbers, practice questions and a checklist.

export type SourcePage = { page: number; text: string };

export type KeyTerm = { term: string; definition: string; page?: number };
export type Question = { question: string; answer: string; page?: number };
export type GuideSection = {
  title: string;
  page?: number;
  pages: number[];
  concepts: string[];
  terms: KeyTerm[];
  questions: Question[];
};
export type StudyGuideResult = {
  ok: true;
  kind: "guide";
  title: string;
  sections: GuideSection[];
  checklist: { label: string; page?: number }[];
  wordCount: number;
  pageCount: number;
  sectionCount: number;
  termCount: number;
  sourceLabel: string;
  blankPages: number[];
};
export type CheatSheetResult = {
  ok: true;
  kind: "sheet";
  title: string;
  terms: KeyTerm[];
  formulas: { text: string; page?: number }[];
  cues: { label: string; page?: number }[];
  wordCount: number;
  pageCount: number;
  sourceLabel: string;
};
export type ToolFail = { ok: false; error: "empty" | "too_short" | "no_text" };

const STOP = new Set(
  "the a an and or but if then than that this these those of to in on for with as by from at into over under is are was were be been being it its it's they them their there here we you your our i he she his her not no so such can could may might must will would should do does did done have has had also more most some any each every other which who whom what when where why how about above below between within without because while during before after again further once only own same too very just".split(
    " ",
  ),
);

const DEF_VERBS = "is|are|was|were|means|refers to|is defined as|is called|describes|consists of|includes";

function clean(value: string): string {
  return value.replace(/\s+/g, " ").replace(/\s+([,.;:!?])/g, "$1").trim();
}

function words(value: string): string[] {
  return value.toLowerCase().match(/[a-z0-9][a-z0-9'-]*/g) ?? [];
}

function contentWords(value: string): string[] {
  return words(value).filter((w) => w.length > 3 && !STOP.has(w));
}

export function countWords(value: string): number {
  return words(value).length;
}

export function splitSentences(text: string): string[] {
  const flat = clean(text);
  if (!flat) return [];
  const out = flat.match(/[^.!?]+[.!?]+(\s|$)|[^.!?]+$/g) ?? [flat];
  return out.map((s) => clean(s)).filter((s) => s.length > 0);
}

function headingText(line: string): string | null {
  const raw = line.trim();
  if (!raw || raw.length < 3 || raw.length > 90) return null;
  if (/^#{1,4}\s+/.test(raw)) return clean(raw.replace(/^#{1,4}\s+/, "").replace(/#+\s*$/, ""));
  if (/^\d+(\.\d+)*[.)]\s+\S/.test(raw) && raw.length <= 80) {
    return clean(raw.replace(/^\d+(\.\d+)*[.)]\s+/, ""));
  }
  if (/^(chapter|section|unit|part|module|lecture|topic|week)\b[\s\d.:-]/i.test(raw)) return clean(raw);
  if (raw.length <= 60 && !/[.,;]$/.test(raw) && /:$/.test(raw)) return clean(raw.replace(/:$/, ""));
  if (raw.length <= 70 && !/[.,;]$/.test(raw) && raw === raw.toUpperCase() && /[A-Z]{3}/.test(raw) && /[A-Za-z]/.test(raw)) {
    return clean(raw.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase()));
  }
  return null;
}

function normalizePages(source: string | SourcePage[]): SourcePage[] {
  if (Array.isArray(source)) {
    return source
      .filter((p) => p && typeof p.text === "string")
      .map((p) => ({ page: Number(p.page) || 1, text: p.text.replace(/\r/g, "") }));
  }
  return [{ page: 1, text: String(source ?? "").replace(/\r/g, "") }];
}

type Draft = { title: string; page?: number; pages: Set<number>; text: string };

function splitSections(pages: SourcePage[], fallbackTitle: string): Draft[] {
  const drafts: Draft[] = [];
  let current: Draft | null = null;
  const add = (title: string, page: number | undefined, line: string) => {
    if (!current) {
      current = { title, page, pages: new Set(page ? [page] : []), text: "" };
      drafts.push(current);
    }
    current.text += (current.text ? "\n" : "") + line;
    if (page) current.pages.add(page);
  };

  for (const p of pages) {
    const lines = p.text.split(/\n+/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed) continue;
      const h = headingText(trimmed);
      if (h) {
        current = { title: h, page: p.page, pages: new Set([p.page]), text: "" };
        drafts.push(current);
        continue;
      }
      if (!current) {
        current = { title: fallbackTitle, page: p.page, pages: new Set([p.page]), text: "" };
        drafts.push(current);
      }
      current.text += (current.text ? "\n" : "") + trimmed;
      current.pages.add(p.page);
    }
  }
  const nonEmpty = drafts.filter((d) => clean(d.text).length > 0 || d.title !== fallbackTitle);

  if (nonEmpty.length >= 2) return nonEmpty;

  // No headings: cut at topic shifts using lexical cohesion between sentences.
  const all: { s: string; page: number }[] = [];
  for (const p of pages) for (const s of splitSentences(p.text)) all.push({ s, page: p.page });
  if (all.length === 0) return nonEmpty;

  const grouped: Draft[] = [];
  let cur: Draft | null = null;
  let prevWords: string[] = [];
  let count = 0;
  const sectionTitle = (sentences: string[], index: number) => {
    const freq = new Map<string, number>();
    for (const s of sentences) for (const w of contentWords(s)) freq.set(w, (freq.get(w) ?? 0) + 1);
    const top = [...freq.entries()].sort((a, b) => b[1] - a[1])[0];
    if (!top) return `Section ${index}`;
    return top[0].replace(/^./, (c) => c.toUpperCase());
  };
  let bucket: string[] = [];
  for (const item of all) {
    const cw = contentWords(item.s);
    const overlap = prevWords.length && cw.length ? cw.filter((w) => prevWords.includes(w)).length / cw.length : 1;
    const shouldBreak = cur && count >= 70 && overlap < 0.14;
    if (!cur || shouldBreak) {
      if (cur) cur.title = sectionTitle(bucket, grouped.length);
      cur = { title: "", page: item.page, pages: new Set([item.page]), text: "" };
      grouped.push(cur);
      bucket = [];
      count = 0;
    }
    cur.text += (cur.text ? " " : "") + item.s;
    cur.pages.add(item.page);
    bucket.push(item.s);
    prevWords = cw;
    count += countWords(item.s);
  }
  if (cur) cur.title = sectionTitle(bucket, grouped.length);
  return grouped.filter((d) => clean(d.text).length > 0);
}

function findTerms(text: string, page: number | undefined): KeyTerm[] {
  const found: KeyTerm[] = [];
  const seen = new Set<string>();
  const push = (term: string, definition: string) => {
    const t = clean(term).replace(/^(the|a|an)\s+/i, "");
    const d = clean(definition).replace(/^[-–—:]\s*/, "");
    if (t.length < 3 || t.length > 60 || d.length < 12) return;
    const key = t.toLowerCase();
    if (seen.has(key)) return;
    if (words(t).every((w) => STOP.has(w))) return;
    seen.add(key);
    found.push({ term: t, definition: d, page });
  };

  const defRe = new RegExp(
    `(?:^|[.!?]\\s+)([A-Z][A-Za-z0-9'’ -]{1,52}?)\\s+(?:${DEF_VERBS})\\s+([^.!?]{10,200})[.!?]?`,
    "g",
  );
  let m: RegExpExecArray | null;
  while ((m = defRe.exec(text))) {
    const term = m[1].trim();
    if (term.split(/\s+/).length > 5) continue;
    push(term, m[2]);
  }

  const colonRe = /(?:^|\n)([A-Za-z][A-Za-z0-9'’ -]{2,44}):\s+([^\n]{12,200})/g;
  while ((m = colonRe.exec(text))) push(m[1], m[2]);

  const calledRe = /(?:called|known as|termed)\s+([A-Za-z][A-Za-z0-9'’ -]{2,40}?)(?:[,.;]|\s+(?:is|are|means|which))/g;
  while ((m = calledRe.exec(text))) {
    const start = Math.max(0, m.index - 120);
    const around = text.slice(start, m.index + m[0].length);
    push(m[1], around);
  }
  return found;
}

function scoreSentence(s: string): number {
  const len = countWords(s);
  if (len < 6 || len > 55) return 0;
  let score = 1;
  if (/\b(is|are|means|refers to|because|therefore|results in|defined)\b/i.test(s)) score += 3;
  if (/\d/.test(s)) score += 1;
  return score;
}

function buildSections(drafts: Draft[]): { sections: GuideSection[]; terms: number } {
  const sections: GuideSection[] = drafts.map((d) => {
    const pageNumbers = [...d.pages].sort((a, b) => a - b);
    const sentences = splitSentences(d.text);
    const page = pageNumbers[0];
    const terms = findTerms(d.text, page).slice(0, 5);
    const concepts = sentences
      .map((s) => ({ s, score: scoreSentence(s) }))
      .filter((x) => x.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, 2)
      .map((x) => x.s);
    const questions: Question[] = [];
    for (const t of terms.slice(0, 3)) {
      questions.push({ question: `What is ${t.term}?`, answer: t.definition, page: t.page });
    }
    if (questions.length < 2 && concepts.length) {
      const top = contentWords(d.text).sort(
        (a, b) => (d.text.match(new RegExp(`\\b${b}\\b`, "gi"))?.length ?? 0) - (d.text.match(new RegExp(`\\b${a}\\b`, "gi"))?.length ?? 0),
      )[0];
      if (top) questions.push({ question: `What does the material say about ${top}?`, answer: concepts[0], page });
    }
    return { title: d.title, page, pages: pageNumbers, concepts, terms, questions };
  });
  const terms = sections.reduce((n, s) => n + s.terms.length, 0);
  return { sections, terms };
}

function failIfEmpty(raw: string): ToolFail | null {
  const text = raw.trim();
  if (!text) return { ok: false, error: "empty" };
  if (countWords(text) < 20) return { ok: false, error: "too_short" };
  return null;
}

export type BuildInput = { text?: string; pages?: SourcePage[]; sourceLabel?: string };

export function buildStudyGuide(input: BuildInput): StudyGuideResult | ToolFail {
  const pages = normalizePages(input.pages ?? input.text ?? "");
  const joined = pages.map((p) => p.text).join("\n");
  const failed = failIfEmpty(joined);
  if (failed) return failed;
  const sourceLabel = input.sourceLabel || (pages.length > 1 ? "PDF" : "Notes");
  const drafts = splitSections(pages, "Opening");
  if (!drafts.length) return { ok: false, error: "no_text" };
  const { sections, terms } = buildSections(drafts);
  const blankPages = pages.filter((p) => countWords(p.text) === 0).map((p) => p.page);
  const checklist: { label: string; page?: number }[] = sections.map((s) => ({
    label: s.title,
    page: s.page,
  }));
  for (const p of blankPages) checklist.push({ label: `Reread page ${p} (no text found)`, page: p });
  checklist.push({ label: "Re-check three answers against their source pages" });
  const wordCount = countWords(joined);
  return {
    ok: true,
    kind: "guide",
    title: sections[0]?.title || "Study guide",
    sections,
    checklist,
    wordCount,
    pageCount: pages.length,
    sectionCount: sections.length,
    termCount: terms,
    sourceLabel,
    blankPages,
  };
}

export function buildCheatSheet(input: BuildInput): CheatSheetResult | ToolFail {
  const pages = normalizePages(input.pages ?? input.text ?? "");
  const joined = pages.map((p) => p.text).join("\n");
  const failed = failIfEmpty(joined);
  if (failed) return failed;
  const sourceLabel = input.sourceLabel || (pages.length > 1 ? "PDF" : "Notes");
  const drafts = splitSections(pages, "Sheet");
  const { sections } = buildSections(drafts);
  const terms: KeyTerm[] = [];
  const seen = new Set<string>();
  for (const s of sections) {
    for (const t of s.terms) {
      if (seen.has(t.term.toLowerCase())) continue;
      seen.add(t.term.toLowerCase());
      terms.push({ ...t, definition: t.definition.length > 150 ? `${t.definition.slice(0, 147).trimEnd()}…` : t.definition });
    }
  }
  const formulas: { text: string; page?: number }[] = [];
  const cueList: { label: string; page?: number }[] = [];
  for (const p of pages) {
    for (const line of p.text.split(/\n+/)) {
      const raw = line.trim();
      if (!raw) continue;
      const isFormula = /[=≈≤≥∑∫√]|\b[A-Za-z]\s*=\s*[^=]+\b/.test(raw) && raw.length <= 120;
      if (isFormula && formulas.length < 12) formulas.push({ text: clean(raw), page: p.page });
    }
  }
  for (const s of sections) cueList.push({ label: s.title, page: s.page });
  if (!terms.length && !formulas.length) {
    for (const p of pages) {
      for (const s of splitSentences(p.text)) {
        if (terms.length >= 12) break;
        const w = contentWords(s);
        if (w.length >= 2) terms.push({ term: `${w[0].replace(/^./, (c) => c.toUpperCase())} ${w[1]}`, definition: s, page: p.page });
      }
    }
  }
  return {
    ok: true,
    kind: "sheet",
    title: sections[0]?.title || "Cheat sheet",
    terms: terms.slice(0, 18),
    formulas,
    cues: cueList.slice(0, 12),
    wordCount: countWords(joined),
    pageCount: pages.length,
    sourceLabel,
  };
}
