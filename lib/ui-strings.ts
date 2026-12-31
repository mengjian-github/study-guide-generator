// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// A page passes `uiStringsFor(language)` to its "use client" tool as a prop;
// the tool renders `t.someKey`. This module imports nothing, so a client
// component that does import it ships only these strings, never
// lib/site-config.json.

/** Every string the site's code uses, in the primary language. */
const primary = {
  skipToContent: "Skip to content",
  menu: "Menu",
  closeMenu: "Close menu",
  primaryNav: "Primary",
  footerNav: "Footer",
  accountArea: "Account",
  freeBadge: "Free",

  // File input
  choosePdf: "Choose PDF",
  chooseFile: "Choose a file",
  dropHere: "Drop a text-based PDF here, or",
  fileReady: "Ready: {name}",
  removeFile: "Remove {name}",
  fileTooLarge: "That file is {size}. The limit is {limit}.",
  fileNotPdf: "That file is not a PDF. Save it as a PDF or paste the text instead.",
  fileReadFailed: "The file could not be read. Try choosing it again.",

  // Study guide tool
  notesLabel: "Class notes",
  notesPlaceholder: "Paste your class notes here…",
  sampleLecture: "Try a sample lecture",
  sampleLectureLabel: "Sample lecture (not your notes)",
  undo: "Undo",
  generateGuide: "Generate study guide",
  generateGuideNotReady: "Add notes or a PDF first",
  buildingGuide: "Building your guide",
  stageReading: "Reading the text layer, page by page",
  stageSectioning: "Finding the sections in your material",
  stageTerms: "Pulling the key terms and explaining each one",
  stageQuestions: "Writing practice questions and the checklist",
  stageDone: "Guide ready",
  progressLabel: "Building the study guide",
  guideTitle: "Study guide",
  sourcePdf: "Source PDF",
  sourceNotes: "Source: your notes",
  section: "Section",
  keyConcepts: "Key concepts",
  keyTerms: "Key terms",
  practiceQuestions: "Practice questions",
  reveal: "Reveal",
  hide: "Hide",
  answer: "Answer",
  reviewChecklist: "Review checklist",
  copyGuide: "Copy guide",
  copied: "Copied",
  printGuide: "Print guide",
  startOver: "Start over",
  editableHint: "Everything below is editable — click any line to change it.",
  pages: "pages",
  termsCount: "{count} terms",
  noTermsHint: "No defined terms were found in this material. The sections and their lines are kept below, and you can add terms yourself.",

  // Errors
  errNoSource: "Add notes or a text-based PDF, or choose your PDF first.",
  errNoSourcePdf: "Add a text-based PDF or paste your notes first.",
  errNotTextPdf:
    "This does not look like a text-based PDF — its pages have no text layer to read. Run OCR on it first, or paste the text instead.",
  errEmptyMaterial: "The material came back empty. Paste the text again or choose another file.",
  errGeneric: "Something went wrong while building the guide. Your input is still here — press the button to try again.",

  // Cheat sheet tool
  makeSheet: "Make one-page cheat sheet",
  makeSheetNotReady: "Add notes or a PDF first",
  buildingSheet: "Condensing your notes into one page",
  sheetTitle: "One-page exam sheet",
  sheetSubtitle: "Condensed from your material — print on one sheet",
  printSheet: "Print cheat sheet",
  sheetDensity: "Density",
  densityComfortable: "Comfortable",
  densityCompact: "Compact",
  sheetFont: "Text size",
  sheetFontSmall: "Small",
  sheetFontMedium: "Medium",
  sheetLineCount: "{count} lines",
  errSheetTooLong: "That is more material than one page can hold. Keep the most important sections or use the Compact density.",

  // Paywall / plans (general)
  upgrade: "Upgrade",
  freePlan: "Free",
  proPlan: "Pro",
  perMonth: "/mo",
  sampleDataNote: "Sample data — not your work",
  sampleNotice: "This is a sample, not your own file.",
  yourTurn: "Use your own notes",

  // Contact form
  contactName: "Name",
  contactEmail: "Email",
  contactEmailPlaceholder: "you@example.com",
  contactMessage: "Message",
  contactMessagePlaceholder: "How can we help?",
  contactSend: "Send message",
  contactSending: "Sending…",
  contactSent: "Message received. We reply to the email address you gave.",
  contactFailed: "The message could not be sent. Check your connection and try again.",
  contactNeedEmail: "Add an email address so we can reply.",
  contactNeedMessage: "Write a message first.",
  contactNeedEmailValid: "That email address does not look right.",

  // Pricing
  monthly: "Monthly",
  annual: "Annual",
  perYear: "/yr",
  billedAnnually: "Billed annually",
  buyPlan: "Get {plan}",
  currentPlan: "Current plan",

  // Legal / misc
  lastUpdated: "Last updated",
  backToTool: "Back to the study guide builder",
};

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). */
const translations: Record<string, Partial<UiStrings>> = {};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill "{name}" slots: formatMessage(t.toolErrorTooLarge, { limit: "50 MB" }). */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

/** A number as this language writes it (1,234.5 or 1.234,5). */
export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

/** A price in its own currency, as this language writes it (R$ 29,90, 9,99 €). */
export function formatPrice(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language || "en", { style: "currency", currency }).format(amount);
}
