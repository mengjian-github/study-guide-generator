import type { ReactNode } from "react";

const LINK_RE = /\[([^\]]+)\]\(([^)\s]+)\)/g;

/** Approved copy carries markdown links; render them as real anchors. */
export function InlineText({ text }: { text?: string | null }) {
  if (!text) return null;
  const out: ReactNode[] = [];
  let last = 0;
  let k = 0;
  let m: RegExpExecArray | null;
  LINK_RE.lastIndex = 0;
  while ((m = LINK_RE.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    out.push(
      <a key={k++} href={m[2]}>
        {m[1]}
      </a>,
    );
    last = m.index + m[0].length;
  }
  if (last < text.length) out.push(text.slice(last));
  return <>{out}</>;
}

type Entry = { title?: string; body?: string };
type TableData = { caption?: string; columns?: string[]; rows?: { cells?: string[] }[] };
type SectionData = {
  id?: string;
  title?: string;
  body?: string;
  items?: Entry[];
  steps?: Entry[];
  table?: TableData;
  image?: { src?: string; url?: string; alt?: string; caption?: string };
  fold?: boolean;
};

export function Sections({ sections }: { sections?: SectionData[] }) {
  const list = sections ?? [];
  return (
    <>
      {list.map((s, i) => {
        const body = (
          <>
            {s.body ? (
              <p className="sgp-lead">
                <InlineText text={s.body} />
              </p>
            ) : null}
            {s.steps?.length ? (
              <ol className="sgp-steps">
                {s.steps.map((it, j) => (
                  <li key={j}>
                    <h3>{it.title}</h3>
                    {it.body ? (
                      <p>
                        <InlineText text={it.body} />
                      </p>
                    ) : null}
                  </li>
                ))}
              </ol>
            ) : null}
            {s.items?.length ? (
              <ul className="sgp-list">
                {s.items.map((it, j) => (
                  <li key={j}>
                    {it.title ? <h3>{it.title}</h3> : null}
                    {it.body ? (
                      <p>
                        <InlineText text={it.body} />
                      </p>
                    ) : null}
                  </li>
                ))}
              </ul>
            ) : null}
            {s.table ? (
              <div className="ss-scroll sgp-table-box">
                <table className="sgp-table">
                  {s.table.caption ? <caption>{s.table.caption}</caption> : null}
                  <thead>
                    <tr>
                      {(s.table.columns ?? []).map((c, ci) => (
                        <th key={ci} scope="col">
                          {c}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {(s.table.rows ?? []).map((r, ri) => (
                      <tr key={ri}>
                        {(r.cells ?? []).map((c, ci) =>
                          ci === 0 ? (
                            <th key={ci} scope="row">
                              {c}
                            </th>
                          ) : (
                            <td key={ci}>{c}</td>
                          ),
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            {s.image && (s.image.src || s.image.url) ? (
              <figure className="sgp-figure">
                <img src={s.image.src || s.image.url} alt={s.image.alt || ""} loading="lazy" />
                {s.image.caption ? <figcaption>{s.image.caption}</figcaption> : null}
              </figure>
            ) : null}
          </>
        );
        return (
          <section
            key={s.id || s.title || i}
            id={s.id === "tool" ? "guide-tool" : s.id}
            className="sgp-section"
          >
            <div className="sgp-wrap">
              {s.fold ? (
                <details className="sgp-fold">
                  <summary>
                    <h2>{s.title}</h2>
                  </summary>
                  {body}
                </details>
              ) : (
                <>
                  <h2>{s.title}</h2>
                  {body}
                </>
              )}
            </div>
          </section>
        );
      })}
    </>
  );
}

export function FaqList({ faq, heading = "Questions" }: { faq?: { question: string; answer: string }[]; heading?: string }) {
  if (!faq?.length) return null;
  return (
    <section className="sgp-section sgp-faq" id="questions">
      <div className="sgp-wrap">
        <h2>{heading}</h2>
        <div className="sgp-faq-list">
          {faq.map((f, i) => (
            <details key={i}>
              <summary>{f.question}</summary>
              <p>
                <InlineText text={f.answer} />
              </p>
            </details>
          ))}
        </div>
      </div>
    </section>
  );
}

export function PageHead({ h1, lead }: { h1?: string; lead?: string }) {
  return (
    <div className="sgp-pagehead">
      <div className="sgp-wrap">
        <h1>{h1}</h1>
        {lead ? (
          <p className="sgp-pagelead">
            <InlineText text={lead} />
          </p>
        ) : null}
      </div>
    </div>
  );
}
