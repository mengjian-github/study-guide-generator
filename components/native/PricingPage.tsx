import { SiteChrome } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";
import { FaqList, InlineText, PageHead, Sections } from "./PageParts";
import PricingPlans from "./PricingPlans";
import "./pages.css";

export default function PricingPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor((config as unknown as { language?: string }).language || "en");
  const cfg = config as unknown as { publicSalesAllowed?: boolean; requiresBilling?: boolean };
  const salesOpen = cfg.publicSalesAllowed !== false;
  const sections = (content.sections as unknown as Array<Record<string, unknown>>) || [];
  const planSection = sections.find((s) => s.id === "plans");
  const rest = sections.filter((s) => s.id !== "plans");

  return (
    <SiteChrome config={config} currentPath={route.path}>
      <PageHead h1={content.h1} lead={content.heroText} />
      {planSection ? (
        <PricingPlans
          t={t}
          title={planSection.title as string | undefined}
          body={planSection.body as string | undefined}
          items={(planSection.items as { title?: string; body?: string }[]) || []}
          salesOpen={salesOpen}
        />
      ) : null}
      <Sections sections={rest as never} />
      <FaqList faq={content.faq} heading="Billing questions" />
      <section className="sgp-closing">
        <div className="sgp-wrap">
          <div className="sgp-closing-inner">
            <div>
              <h2>Start free, upgrade when exam week hits</h2>
              <p>The free tool builds your first guide with no account.</p>
            </div>
            <a className="sg-btn sg-btn-primary" href="/">
              <InlineText text="Build a study guide" />
            </a>
          </div>
        </div>
      </section>
    </SiteChrome>
  );
}
