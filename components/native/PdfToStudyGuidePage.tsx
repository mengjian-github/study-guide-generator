import { SiteChrome } from "@/components/site/SiteChrome";
import StudyTools from "@/components/StudyTools";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";
import { FaqList, InlineText, Sections } from "./PageParts";
import "./pages.css";

export default function PdfToStudyGuidePage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor((config as unknown as { language?: string }).language || "en");
  return (
    <SiteChrome config={config} currentPath={route.path}>
      <section className="sg-hero" id="tool">
        <div className="sgp-wrap">
          <div className="sg-hero-head">
            <h1>{content.h1}</h1>
          </div>
          <StudyTools t={t} variant="guide" startWithPdf />
          {content.heroText ? (
            <p className="sg-hero-lede">
              <InlineText text={content.heroText} />
            </p>
          ) : null}
        </div>
      </section>

      <Sections sections={content.sections as never} />

      <FaqList faq={content.faq} />

      <section className="sgp-section" id="how-generators-work">
        <div className="sgp-wrap">
          <p className="sgp-lead">
            <a href="/how-study-guide-generators-work/">How study guide generators work</a> — the
            material-to-guide path, guide anatomy and where the process can go wrong.
          </p>
        </div>
      </section>

      <div className="sgp-wrap">
        <section className="sgp-closing" id="tool-bottom">
          <div className="sgp-closing-inner">
            <div>
              <h2>Turn your PDF into a guide</h2>
              <p>Drop a text-based PDF and keep its page numbers in the guide.</p>
            </div>
            <a className="sg-btn sg-btn-primary" href="#tool">
              Make my study guide
            </a>
          </div>
        </section>
      </div>
    </SiteChrome>
  );
}
