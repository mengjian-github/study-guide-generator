// Minimal PDF writer for Pro export (Helvetica, A4-ish Letter page, text only).

function esc(s) {
  return String(s)
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2022/g, "-")
    .replace(/[^\x20-\x7E]/g, " ")
    .replace(/\\/g, "\\\\")
    .replace(/\(/g, "\\(")
    .replace(/\)/g, "\\)");
}

function wrap(text, max = 92) {
  const words = String(text).replace(/\s+/g, " ").trim().split(" ");
  const out = [];
  let line = "";
  for (const w of words) {
    if (!w) continue;
    if ((line ? line + " " + w : w).length > max) {
      if (line) out.push(line);
      line = w.length > max ? w.slice(0, max) : w;
    } else {
      line = line ? line + " " + w : w;
    }
  }
  if (line) out.push(line);
  return out.length ? out : [""];
}

/** Build a text PDF from a list of sections. Returns { bytes, pages }. */
export function buildPdf(title, sections) {
  const items = [];
  const add = (t, bold = false, size = 11, gap = 0) => items.push({ t, bold, size, gap });
  for (const l of wrap(title || "Study Guide", 60)) add(l, true, 18);
  add("", false, 11, 8);
  for (const sec of sections || []) {
    const heading = sec?.title || sec?.heading || "";
    if (heading) {
      add("", false, 11, 6);
      for (const l of wrap(heading, 70)) add(l, true, 14);
    }
    if (sec?.body) for (const l of wrap(sec.body, 92)) add(l, false, 11);
    const entries = [...(sec?.items || []), ...(sec?.steps || [])];
    for (const it of entries) {
      const line = it?.title ? `${it.title}: ${it.body || ""}` : it?.body || "";
      const wrapped = wrap("- " + line, 92);
      wrapped.forEach((l, i) => add(i === 0 ? l : "  " + l, false, 11));
    }
    for (const c of sec?.checklist || []) {
      wrap("[ ] " + (typeof c === "string" ? c : c?.text || c?.title || ""), 92).forEach((l, i) => add(i === 0 ? l : "  " + l, false, 11));
    }
  }
  if (sections && sections.checklist) {
    for (const c of sections.checklist) wrap("[ ] " + (typeof c === "string" ? c : c?.text || c?.title || ""), 92).forEach((l) => add(l, false, 11));
  }

  const PAGE_H = 792;
  const TOP = 750;
  const BOTTOM = 56;
  const pages = [];
  let page = [];
  let y = TOP;
  for (const it of items) {
    const lead = it.size + 5 + (it.gap || 0);
    if (y - lead < BOTTOM && page.length) {
      pages.push(page);
      page = [];
      y = TOP;
    }
    y -= (it.gap || 0);
    if (it.t) page.push({ ...it, y: y - it.size });
    y -= it.size + 5;
  }
  if (page.length) pages.push(page);
  if (!pages.length) pages.push([{ t: " ", bold: false, size: 11, y: TOP - 11 }]);

  const objects = [];
  objects.push("<< /Type /Catalog /Pages 2 0 R >>");
  const pageObjIds = pages.map((_, i) => 5 + i * 2);
  objects.push(`<< /Type /Pages /Kids [${pageObjIds.map((id) => `${id} 0 R`).join(" ")}] /Count ${pages.length} >>`);
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>");
  objects.push("<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>");
  pages.forEach((lines) => {
    const streamLines = ["BT"];
    for (const l of lines) {
      const font = l.bold ? "/F2" : "/F1";
      streamLines.push(`${font} ${l.size} Tf`);
      streamLines.push(`1 0 0 1 54 ${Math.max(24, Math.round(792 - l.y))} Tm`);
      streamLines.push(`(${esc(l.t)}) Tj`);
    }
    streamLines.push("ET");
    const stream = streamLines.join("\n");
    const contentId = objects.length + 2;
    objects.push(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 ${PAGE_H}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${contentId} 0 R >>`);
    objects.push(`<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`);
  });

  let pdf = "%PDF-1.4\n";
  const offsets = [0];
  objects.forEach((body, i) => {
    offsets.push(pdf.length);
    pdf += `${i + 1} 0 obj\n${body}\nendobj\n`;
  });
  const xrefStart = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n`;
  pdf += "0000000000 65535 f \n";
  for (let i = 1; i <= objects.length; i++) pdf += `${String(offsets[i]).padStart(10, "0")} 00000 n \n`;
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF\n`;
  const bytes = new Uint8Array(pdf.length);
  for (let i = 0; i < pdf.length; i++) bytes[i] = pdf.charCodeAt(i) & 0xff;
  return { bytes, pages: pages.length };
}
