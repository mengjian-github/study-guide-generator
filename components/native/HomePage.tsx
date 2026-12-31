import { SiteChrome } from "@/components/site/SiteChrome";
import StudyTools from "@/components/StudyTools";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";
import { FaqList, InlineText, Sections } from "./PageParts";
import "./pages.css";

export default function HomePage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor((config as unknown as { language?: string }).language || "en");
  return (
    <SiteChrome config={config} currentPath={route.path}>
      <section className="sg-hero" id="tool">
        <div className="sgp-wrap">
          <div className="sg-hero-head">
            <h1>{content.h1}</h1>
            {content.heroText ? (
              <p className="sg-hero-lede">
                <InlineText text={content.heroText} />
              </p>
            ) : null}
          </div>
          <StudyTools t={t} variant="guide" />
        </div>
      </section>

      <Sections sections={content.sections as never} />

      <section className="sgp-closing" id="tool-bottom">
        <div className="sgp-wrap">
          <div className="sgp-closing-inner">
            <div>
              <h2>Make your next guide</h2>
              <p>Paste notes or drop a text-based PDF and the guide builds in your browser.</p>
            </div>
            <a className="sg-btn sg-btn-primary" href="#tool">
              Build a study guide
            </a>
          </div>
        </div>
      </section>

      <FaqList faq={content.faq} />
    </SiteChrome>
  );
}
