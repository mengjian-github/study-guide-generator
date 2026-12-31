import { SiteChrome } from "@/components/site/SiteChrome";
import type { NativeRouteProps } from "./registry";
import { FaqList, PageHead, Sections } from "./PageParts";
import "./pages.css";

export default function RefundPage({ route, content, config }: NativeRouteProps) {
  return (
    <SiteChrome config={config} currentPath={route.path}>
      <PageHead h1={content.h1} lead={content.heroText} />
      <Sections sections={content.sections as never} />
      <FaqList faq={content.faq} />
      <section className="sgp-section" id="how-generators-work">
        <div className="sgp-wrap">
          <p className="sgp-lead">
            <a href="/how-study-guide-generators-work/">How study guide generators work</a> — what
            the tool does with your document, so you know what you are paying for.
          </p>
        </div>
      </section>
    </SiteChrome>
  );
}
