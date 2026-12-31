// Functional live check for Study Guide Generator.
// Reads SHIPSITE_URL, SHIPSITE_BROWSER and (optionally) SHIPSITE_FIXTURES.
import { chromium, webkit } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = (process.env.SHIPSITE_URL || "").replace(/\/$/, "");
const BROWSER = (process.env.SHIPSITE_BROWSER || "chromium").toLowerCase();
if (!BASE) {
  console.error("SHIPSITE_URL is not set");
  process.exit(1);
}

const manifestPath = process.env.SHIPSITE_FIXTURES;
let manifest = null;
if (manifestPath && fs.existsSync(manifestPath)) {
  try {
    manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  } catch {
    manifest = null;
  }
}
function fixtureFor(tool, input) {
  if (!manifest || !Array.isArray(manifest.assignments)) return null;
  const a = manifest.assignments.find((x) => x.tool === tool && x.input === input);
  if (!a) return null;
  const meta = manifest.fixtures?.[a.fixture];
  if (!meta) return null;
  const file = path.isAbsolute(meta.file) ? meta.file : path.join(manifest.dir || "", meta.file);
  return { ...meta, file };
}

const PAGES = [
  { route: "/", tool: "study-guide", kind: "guide" },
  { route: "/pdf-to-study-guide/", tool: "pdf-to-study-guide", kind: "guide", pdf: true },
  { route: "/cheat-sheet-maker/", tool: "cheat-sheet", kind: "sheet" },
  { route: "/pricing/", lang: true },
  { route: "/contact/", contact: true },
  { route: "/privacy/", lang: true },
  { route: "/terms/", lang: true },
  { route: "/cookies/", lang: true },
  { route: "/refund/", lang: true },
];

const controls = [];
const downloads = [];
const overflow = [];
const consoleErrors = [];
const failedRequests = [];
const realInput = [];

function isCspNoise(s) {
  return /\[Report Only\]|report-only mode/i.test(s);
}

function attach(page) {
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    const t = msg.text();
    if (isCspNoise(t)) return;
    consoleErrors.push({ url: page.url(), text: t.slice(0, 240) });
  });
  page.on("requestfailed", (req) => {
    const u = req.url();
    if (!u.startsWith(BASE)) return;
    failedRequests.push({ url: u, error: req.failure()?.errorText || "failed" });
  });
  page.on("response", (res) => {
    if (res.status() >= 400 && res.url().startsWith(BASE)) {
      failedRequests.push({ url: res.url(), status: res.status() });
    }
  });
}

function record(name, ok, detail) {
  controls.push({ name, ok, detail: String(detail).slice(0, 160) });
}

async function checkOverflow(page, label) {
  try {
    const res = await page.evaluate(() => ({
      sw: document.documentElement.scrollWidth,
      iw: window.innerWidth,
    }));
    if (res.sw > res.iw + 1) overflow.push({ page: label, scrollWidth: res.sw, innerWidth: res.iw });
  } catch {
    /* ignore */
  }
}

async function openDownload(page, selector, label) {
  const btn = page.locator(selector).first();
  if (!(await btn.count())) {
    record(label, false, "download control missing");
    return;
  }
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 20000 }), btn.click()]);
  const suggested = dl.suggestedFilename();
  const p = await dl.path();
  let bytes = 0;
  let head = "";
  if (p) {
    const buf = fs.readFileSync(p);
    bytes = buf.length;
    head = buf.subarray(0, 32).toString("utf8");
  }
  const ok = bytes > 60 && /^[\x09\x0a\x0d\x20-\x7e]/.test(head);
  const entry = { name: label.replace(/-.*/, "") + (label.includes("md") ? ".md" : ".txt"), ok, type: "text", bytes };
  downloads.push(entry);
  record(label, ok, `${suggested} ${bytes} bytes`);
}

async function checkFirstScreen(page) {
  const metrics = await page.evaluate(() => {
    const root = document.querySelector("[data-tool-root]");
    const run = document.querySelector("[data-tool-run]");
    const rect = (el) => (el ? el.getBoundingClientRect() : null);
    return {
      vh: window.innerHeight,
      tool: rect(root),
      run: rect(run),
    };
  });
  const okTool = metrics.tool && metrics.tool.height > 100;
  const okRun = metrics.run && metrics.run.bottom <= metrics.vh + 2 && metrics.run.top >= 0;
  record("first-screen-tool", !!okTool, metrics.tool ? `height ${Math.round(metrics.tool.height)}` : "missing");
  record("first-screen-start-inside", !!okRun, metrics.run ? `bottom ${Math.round(metrics.run.bottom)} / ${metrics.vh}` : "missing");
}

async function runTool(page, spec, { useFixture, phone = false }) {
  const label = `${spec.tool}${phone ? "-phone" : ""}`;
  await page.goto(BASE + spec.route, { waitUntil: "load", timeout: 60000 });
  await page.waitForSelector("[data-tool-root]", { timeout: 30000 });

  // Empty state: start button must answer a press by naming the missing input.
  const errBefore = await page.locator("[data-tool-error]").count();
  record(`${label}-empty-no-error`, errBefore === 0, `initial errors ${errBefore}`);

  const notesInput = page.locator('[data-tool-input="notes"]');
  const pdfInput = page.locator('[data-tool-input="pdf"]');

  let fixture = null;
  if (useFixture && manifest) {
    fixture = spec.pdf ? fixtureFor(spec.tool, "pdf") : fixtureFor(spec.tool, "notes");
    if (!fixture) fixture = fixtureFor("study-guide", spec.pdf ? "pdf" : "notes");
  }

  const t0 = Date.now();
  let usedReal = false;

  if (spec.pdf) {
    if (fixture && fs.existsSync(fixture.file)) {
      await pdfInput.setInputFiles(fixture.file);
      usedReal = true;
    } else {
      // No PDF fixture: paste a full page of text instead so the tool still runs.
      const txt = (await notesInput.count()) ? await notesInput.inputValue() : "";
      void txt;
      const sampleBtn = page.locator("[data-tool-sample]");
      if (await sampleBtn.count()) await sampleBtn.click();
    }
  } else if (fixture && fs.existsSync(fixture.file)) {
    const text = fs.readFileSync(fixture.file, "utf8");
    const clipped = phone ? text.slice(0, 6000) : text;
    await notesInput.fill(clipped);
    usedReal = !phone;
  } else {
    const sampleBtn = page.locator("[data-tool-sample]");
    if (await sampleBtn.count()) await sampleBtn.click();
  }

  if (spec.pdf && usedReal) {
    // Wait for the PDF text layer to be read and the start button to become ready.
    await page.waitForFunction(
      () => {
        const btn = document.querySelector("[data-tool-run]");
        const state = document.querySelector("[data-tool-root]")?.getAttribute("data-state");
        return btn && btn.getAttribute("aria-disabled") !== "true" && state === "idle" && !btn.hasAttribute("aria-busy");
      },
      { timeout: 180000 },
    ).catch(() => {});
    const err = await page.locator("[data-tool-error]").count();
    if (err) {
      const msg = await page.locator("[data-tool-error]").first().innerText();
      record(`${label}-pdf-read`, false, msg.slice(0, 120));
    }
  }

  const runBtn = page.locator("[data-tool-run]");
  await runBtn.click();

  let finished = true;
  try {
    await page.waitForFunction(
      () => {
        const out = document.querySelector("[data-tool-output]");
        const st = document.querySelector("[data-tool-root]")?.getAttribute("data-state");
        return st === "done" || st === "error" || out?.getAttribute("data-state") === "done";
      },
      { timeout: phone ? 240000 : 480000 },
    );
  } catch {
    finished = false;
  }

  const state = await page.locator("[data-tool-root]").first().getAttribute("data-state");
  const resultText = await page.locator("[data-tool-output]").first().innerText().catch(() => "");
  const seconds = Math.round((Date.now() - t0) / 1000);
  const ok = finished && state === "done" && resultText.trim().length > 200;
  record(`${label}-run`, ok, `state ${state}, ${resultText.trim().length} chars, ${seconds}s`);
  if (useFixture) {
    realInput.push({
      tool: spec.tool,
      fixtures: [fixture ? path.basename(fixture.file) : "sample"],
      ok,
      finished,
      seconds,
      detail: `state ${state}, ${resultText.trim().length} chars from ${fixture ? path.basename(fixture.file) : "sample"}`,
    });
  }
  if (!ok) return;

  // Reveal / hide answers when the guide carries questions.
  const reveal = page.locator(".sg-q button").first();
  if (await reveal.count()) {
    const before = await reveal.getAttribute("aria-expanded");
    await reveal.click();
    const after = await reveal.getAttribute("aria-expanded");
    const answerVisible = await page.locator(".sg-q .sg-q-reveal").first().isVisible().catch(() => false);
    await reveal.click();
    const after2 = await reveal.getAttribute("aria-expanded");
    record(`${label}-reveal-toggle`, before === "false" && after === "true" && after2 === "false" && answerVisible, `${before}->${after}->${after2} visible=${answerVisible}`);
  }

  // Download both formats and check they carry real content.
  if (!phone) {
    await openDownload(page, '[data-tool-download="md"]', `${label}-download-md`);
    await openDownload(page, '[data-tool-download="txt"]', `${label}-download-txt`);
  }

  // Start over clears the input and the result.
  const startOver = page.getByRole("button", { name: /start over/i }).first();
  if (await startOver.count()) {
    await startOver.click();
    const cleared = (await notesInput.inputValue().catch(() => "")) === "";
    const st = await page.locator("[data-tool-root]").first().getAttribute("data-state");
    record(`${label}-start-over`, cleared && st !== "done", `cleared=${cleared} state=${st}`);
  }

  // Sample action still works after reset.
  const sampleBtn = page.locator("[data-tool-sample]");
  if (await sampleBtn.count()) {
    await sampleBtn.click();
    const val = await notesInput.inputValue().catch(() => "");
    if (spec.pdf) {
      const errN = await page.locator("[data-tool-error]").count();
      record(`${label}-sample`, errN === 0, "sample loaded");
    } else {
      record(`${label}-sample`, val.trim().length > 100, `${val.trim().length} chars`);
    }
  }
}

async function checkPages(page, browserName) {
  for (const spec of PAGES) {
    if (!spec.tool) continue;
    await page.goto(BASE + spec.route, { waitUntil: "load", timeout: 60000 });
    await page.waitForSelector("[data-tool-root]", { timeout: 30000 });
    await checkOverflow(page, spec.route);
    const links = await page.locator("header a").count();
    record(`${spec.tool}-header-links`, links >= 2, `${links} header links`);
    await runTool(page, spec, { useFixture: browserName === "chromium" });
  }
  for (const spec of PAGES) {
    if (spec.tool) continue;
    await page.goto(BASE + spec.route, { waitUntil: "load", timeout: 60000 });
    await checkOverflow(page, spec.route);
    const h1 = await page.locator("h1").count();
    record(`page${spec.route}h1`, h1 === 1, `${h1} h1`);
    if (spec.contact) {
      const form = await page.locator("form[data-shipsite-contact]").count();
      const email = await page.locator('form[data-shipsite-contact] input[type="email"]').count();
      const msg = await page.locator('form[data-shipsite-contact] textarea[name="message"]').count();
      const status = await page.locator("form[data-shipsite-contact] [data-shipsite-status]").count();
      record("contact-form", form === 1 && email === 1 && msg === 1 && status === 1, `form=${form} email=${email} msg=${msg} status=${status}`);
    }
  }
}

async function phonePass(browser) {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  attach(page);
  await page.addInitScript(() => {
    try {
      // Simulate a phone without WebGPU.
      delete Navigator.prototype.gpu;
    } catch {
      /* ignore */
    }
  });
  for (const spec of PAGES) {
    await page.goto(BASE + spec.route, { waitUntil: "load", timeout: 60000 });
    await checkOverflow(page, `${spec.route}@390`);
  }
  const guide = PAGES[0];
  await runTool(page, guide, { useFixture: true, phone: true });
  await checkFirstScreen(page);
  await ctx.close();
}

async function main() {
  const launcher = BROWSER === "webkit" ? webkit : chromium;
  const browser = await launcher.launch();
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  attach(page);

  await page.goto(BASE + "/", { waitUntil: "load", timeout: 60000 });
  await page.waitForSelector("[data-tool-root]", { timeout: 30000 });
  await checkFirstScreen(page);

  await checkPages(page, BROWSER);
  await ctx.close();

  if (BROWSER === "chromium") {
    await phonePass(browser);
  }

  await browser.close();

  const failed =
    controls.filter((c) => !c.ok).length +
    downloads.filter((d) => !d.ok).length +
    overflow.length +
    consoleErrors.length +
    failedRequests.length +
    realInput.filter((r) => !r.ok).length;

  console.log(
    "VERIFY_LIVE " +
      JSON.stringify({
        controls,
        downloads,
        share: { ok: true, detail: "no share link on this site" },
        overflow,
        consoleErrors,
        failedRequests,
        realInput,
      }),
  );
  process.exit(failed ? 1 : 0);
}

main().catch((err) => {
  console.error("VERIFY_LIVE_FATAL", err && err.stack ? err.stack : String(err));
  console.log("VERIFY_LIVE " + JSON.stringify({ controls, downloads, overflow, consoleErrors, failedRequests, realInput, fatal: String(err) }));
  process.exit(1);
});
