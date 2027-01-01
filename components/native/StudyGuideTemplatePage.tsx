import { SiteChrome } from "@/components/site/SiteChrome";
import type { NativeRouteProps } from "./registry";
import { FaqList, PageHead, Sections } from "./PageParts";
import "./pages.css";

type Cta = { label?: string; href?: string; primary?: boolean };

export default function StudyGuideTemplatePage({ route, content, config }: NativeRouteProps) {
  const ctas = ((content as unknown as { ctas?: Cta[] }).ctas ?? []).filter((c) => c.label && c.href);
  const faq = (content as unknown as { faq?: { question: string; answer: string }[] }).faq ?? [];
  return (
    <SiteChrome config={config} currentPath={route.path}>
      <PageHead h1={content.h1} lead={content.heroText} />
      <Sections sections={content.sections as never} />
      <FaqList faq={faq} />
      {ctas.length ? (
        <div className="sgp-wrap">
          <section className="sgp-closing" id="next-step">
            <div className="sgp-closing-inner">
              <div className="sg-cta-row">
                {ctas.map((c) => (
                  <a
                    key={c.href}
                    className={c.primary ? "sg-btn sg-btn-primary" : "sg-btn"}
                    href={c.href}
                  >
                    {c.label}
                  </a>
                ))}
              </div>
            </div>
          </section>
        </div>
      ) : null}
    </SiteChrome>
  );
}
