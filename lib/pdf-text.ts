// Client-side PDF text extraction. No dependency, no upload: the file is read
// as bytes in the browser tab, every page's content stream is inflated with
// the platform's own DecompressionStream and its text operators are read out.
// Each page comes back with the page number it sits on, which is what keeps
// "p. N" citations honest.

export type PdfPage = { page: number; text: string };

export type PdfTextResult =
  | { ok: true; pages: PdfPage[]; pageCount: number }
  | { ok: false; reason: "not_pdf" | "no_text" };

type PdfObject = {
  number: number;
  dict: string;
  stream: Uint8Array | null;
};

function bytesToLatin1(bytes: Uint8Array, start = 0, end = bytes.length): string {
  let out = "";
  const step = 0x8000;
  for (let i = start; i < end; i += step) {
    const slice = bytes.subarray(i, Math.min(end, i + step));
    out += String.fromCharCode(...slice);
  }
  return out;
}

async function inflate(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === "undefined") return null;
  for (const format of ["deflate", "deflate-raw"] as const) {
    try {
      const stream = new Blob([bytes as BlobPart]).stream().pipeThrough(new DecompressionStream(format));
      const buffer = await new Response(stream).arrayBuffer();
      return new Uint8Array(buffer);
    } catch {
      // try the next format
    }
  }
  return null;
}

function parseObjects(latin1: string): Map<number, PdfObject> {
  const objects = new Map<number, PdfObject>();
  const head = /(\d+)\s+(\d+)\s+obj\b/g;
  let match: RegExpExecArray | null;
  while ((match = head.exec(latin1)) !== null) {
    const number = Number(match[1]);
    const bodyStart = match.index + match[0].length;
    const streamAt = latin1.indexOf("stream", bodyStart);
    const endObjAt = latin1.indexOf("endobj", bodyStart);
    if (endObjAt === -1) break;
    if (streamAt !== -1 && streamAt < endObjAt) {
      const dict = latin1.slice(bodyStart, streamAt);
      let dataStart = streamAt + "stream".length;
      if (latin1[dataStart] === "\r") dataStart += 1;
      if (latin1[dataStart] === "\n") dataStart += 1;
      const endStreamAt = latin1.indexOf("endstream", dataStart);
      if (endStreamAt === -1) {
        head.lastIndex = endObjAt + 6;
        continue;
      }
      let dataEnd = endStreamAt;
      if (latin1[dataEnd - 1] === "\n") dataEnd -= 1;
      if (latin1[dataEnd - 1] === "\r") dataEnd -= 1;
      const stream = new Uint8Array(dataEnd - dataStart);
      for (let i = 0; i < stream.length; i += 1) stream[i] = latin1.charCodeAt(dataStart + i) & 0xff;
      objects.set(number, { number, dict, stream });
      head.lastIndex = endStreamAt + "endstream".length;
    } else {
      objects.set(number, { number, dict: latin1.slice(bodyStart, endObjAt), stream: null });
    }
  }
  return objects;
}

function refsIn(text: string): number[] {
  const refs: number[] = [];
  const re = /(\d+)\s+\d+\s+R\b/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text)) !== null) refs.push(Number(m[1]));
  return refs;
}

function pageOrder(objects: Map<number, PdfObject>): number[] {
  // Walk the page tree from the catalog's /Pages root.
  let rootPages: PdfObject | null = null;
  for (const obj of objects.values()) {
    if (/\/Type\s*\/Pages\b/.test(obj.dict) && !/\/Parent\b/.test(obj.dict)) {
      rootPages = obj;
      break;
    }
  }
  const ordered: number[] = [];
  const seen = new Set<number>();
  const walk = (obj: PdfObject | null, depth: number) => {
    if (!obj || depth > 24) return;
    if (/\/Type\s*\/Page\b(?!s)/.test(obj.dict)) {
      if (!seen.has(obj.number)) {
        seen.add(obj.number);
        ordered.push(obj.number);
      }
      return;
    }
    const kidsMatch = /\/Kids\s*\[([^\]]*)\]/s.exec(obj.dict);
    if (kidsMatch) {
      for (const ref of refsIn(kidsMatch[1])) walk(objects.get(ref) ?? null, depth + 1);
    }
  };
  walk(rootPages, 0);
  if (ordered.length > 0) return ordered;
  // Fallback: page objects in file order.
  for (const obj of objects.values()) {
    if (/\/Type\s*\/Page\b(?!s)/.test(obj.dict)) ordered.push(obj.number);
  }
  return ordered;
}

function decodePdfString(raw: string): string {
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch !== "\\") {
      out += ch;
      continue;
    }
    i += 1;
    const next = raw[i];
    if (next === undefined) break;
    if (next === "n") out += "\n";
    else if (next === "r") out += "\n";
    else if (next === "t") out += " ";
    else if (next === "b" || next === "f") out += " ";
    else if (next === "(" || next === ")" || next === "\\") out += next;
    else if (next === "\n") {
      // line continuation
    } else if (next === "\r") {
      if (raw[i + 1] === "\n") i += 1;
    } else if (/[0-7]/.test(next)) {
      let oct = next;
      for (let k = 0; k < 2 && /[0-7]/.test(raw[i + 1] ?? ""); k += 1) {
        i += 1;
        oct += raw[i];
      }
      out += String.fromCharCode(parseInt(oct, 8));
    } else {
      out += next;
    }
  }
  return out;
}

const WIN_ANSI: Record<number, string> = {
  0x91: "‘",
  0x92: "’",
  0x93: "“",
  0x94: "”",
  0x95: "•",
  0x96: "–",
  0x97: "—",
  0x85: "…",
};

function normalizeText(text: string): string {
  let out = "";
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code in WIN_ANSI) out += WIN_ANSI[code];
    else if (code === 9) out += " ";
    else out += text[i];
  }
  return out;
}

function extractFromContent(content: string): string {
  let out = "";
  let i = 0;
  const len = content.length;
  while (i < len) {
    const ch = content[i];
    if (ch === "(") {
      // literal string
      let depth = 1;
      let j = i + 1;
      let raw = "";
      while (j < len && depth > 0) {
        const c = content[j];
        if (c === "\\") {
          raw += c + (content[j + 1] ?? "");
          j += 2;
          continue;
        }
        if (c === "(") depth += 1;
        if (c === ")") {
          depth -= 1;
          if (depth === 0) break;
        }
        raw += c;
        j += 1;
      }
      out += decodePdfString(raw);
      i = j + 1;
      continue;
    }
    if (ch === "<" && content[i + 1] !== "<") {
      const close = content.indexOf(">", i + 1);
      if (close === -1) break;
      const hex = content.slice(i + 1, close).replace(/\s+/g, "");
      let str = "";
      for (let k = 0; k + 1 < hex.length; k += 2) {
        const code = parseInt(hex.slice(k, k + 2), 16);
        if (!Number.isNaN(code) && code >= 32) str += String.fromCharCode(code);
      }
      out += str;
      i = close + 1;
      continue;
    }
    if (ch === "T" && (content[i + 1] === "d" || content[i + 1] === "D" || content[i + 1] === "*")) {
      out += "\n";
      i += 2;
      continue;
    }
    if (ch === "E" && content[i + 1] === "T") {
      out += "\n";
      i += 2;
      continue;
    }
    if (ch === "T" && content[i + 1] === "j") {
      out += "\n";
      i += 2;
      continue;
    }
    // A whitespace gap between two strings in a TJ array is a word gap.
    if (ch === " " || ch === "\n" || ch === "\r") {
      const last = out[out.length - 1];
      if (last && last !== " " && last !== "\n") out += " ";
    }
    i += 1;
  }
  return normalizeText(out);
}

function tidyPageText(text: string): string {
  return text
    .replace(/[ \t]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export async function extractPdfText(bytes: Uint8Array): Promise<PdfTextResult> {
  const head = bytesToLatin1(bytes, 0, Math.min(bytes.length, 1024));
  if (!head.includes("%PDF-")) return { ok: false, reason: "not_pdf" };
  const latin1 = bytesToLatin1(bytes);
  const objects = parseObjects(latin1);
  const order = pageOrder(objects);
  if (order.length === 0) return { ok: false, reason: "not_pdf" };

  const pages: PdfPage[] = [];
  let letterTotal = 0;
  for (let idx = 0; idx < order.length; idx += 1) {
    const pageObj = objects.get(order[idx]);
    if (!pageObj) continue;
    let contentsText = "";
    const single = /\/Contents\s+(\d+)\s+\d+\s+R\b/.exec(pageObj.dict);
    const arrayMatch = /\/Contents\s*\[([^\]]*)\]/s.exec(pageObj.dict);
    const contentRefs = arrayMatch ? refsIn(arrayMatch[1]) : single ? [Number(single[1])] : [];
    for (const ref of contentRefs) {
      const contentObj = objects.get(ref);
      if (!contentObj || !contentObj.stream) continue;
      let data: Uint8Array | null = contentObj.stream;
      if (/\/FlateDecode\b/.test(contentObj.dict)) {
        data = await inflate(contentObj.stream);
      } else if (/\/Filter\b/.test(contentObj.dict) && !/\/ASCIIHexDecode\b/.test(contentObj.dict)) {
        data = null; // an encoding this reader does not handle
      }
      if (!data) continue;
      contentsText += extractFromContent(bytesToLatin1(data)) + "\n";
    }
    const text = tidyPageText(contentsText);
    letterTotal += (text.match(/[A-Za-z]/g) ?? []).length;
    pages.push({ page: idx + 1, text });
  }

  if (letterTotal < 12) return { ok: false, reason: "no_text" };
  return { ok: true, pages, pageCount: pages.length };
}

export async function readFileBytes(file: File): Promise<Uint8Array> {
  const buffer = await file.arrayBuffer();
  return new Uint8Array(buffer);
}
