import { SiteChrome } from "@/components/site/SiteChrome";
import StudyTools from "@/components/StudyTools";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";
import { InlineText } from "./PageParts";
import "./pages.css";

type SectionStep = { title: string; body: string };
type SectionItem = { title: string; body: string };
type HomeSection = {
  id: string;
  title: string;
  body?: string;
  steps?: SectionStep[];
  items?: SectionItem[];
  fold?: boolean;
};
type FaqEntry = { question: string; answer: string };

function StepList({ steps }: { steps: SectionStep[] }) {
  return (
    <ol className="sgp-steps">
      {steps.map((step) => (
        <li key={step.title}>
          <h3>{step.title}</h3>
          <p>
            <InlineText text={step.body} />
          </p>
        </li>
      ))}
    </ol>
  );
}

function ItemList({ items }: { items: SectionItem[] }) {
  return (
    <ul className="sgp-list">
      {items.map((item) => (
        <li key={item.title}>
          <h3>{item.title}</h3>
          <p>
            <InlineText text={item.body} />
          </p>
        </li>
      ))}
    </ul>
  );
}

function Body({ body }: { body?: string }) {
  if (!body) return null;
  return (
    <p className="sgp-lead">
      <InlineText text={body} />
    </p>
  );
}

function SectionBody({ section }: { section: HomeSection }) {
  return (
    <>
      <Body body={section.body} />
      {section.steps?.length ? <StepList steps={section.steps} /> : null}
      {section.items?.length ? <ItemList items={section.items} /> : null}
    </>
  );
}

function Section({ section }: { section: HomeSection }) {
  return (
    <section className="sgp-section" id={section.id}>
      {section.fold ? (
        <details className="sgp-fold" open={section.id === "how-it-works"}>
          <summary>
            <h2>{section.title}</h2>
          </summary>
          <SectionBody section={section} />
        </details>
      ) : (
        <>
          <h2>{section.title}</h2>
          <SectionBody section={section} />
        </>
      )}
    </section>
  );
}

function Faq({ faq }: { faq: FaqEntry[] }) {
  return (
    <section className="sgp-section" id="faq" aria-labelledby="faq-heading">
      <h2 id="faq-heading">Questions students ask</h2>
      <div className="sgp-faq-list">
        {faq.map((entry) => (
          <details key={entry.question}>
            <summary>{entry.question}</summary>
            <p>
              <InlineText text={entry.answer} />
            </p>
          </details>
        ))}
      </div>
    </section>
  );
}

export default function HomePage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor((config as unknown as { language?: string }).language || "en");
  const sections = (content.sections || []) as unknown as HomeSection[];
  const faq = (content.faq || []) as unknown as FaqEntry[];
  const pageSections = sections.filter((s) => s.id !== "faq");
  return (
    <SiteChrome config={config} currentPath={route.path}>
      <section className="sg-hero" id="tool">
        <div className="sgp-wrap">
          <div className="sg-hero-head">
            <h1>{content.h1}</h1>
          </div>
          <StudyTools t={t} variant="guide" />
          {content.heroText ? (
            <p className="sg-hero-lede">
              <InlineText text={content.heroText} />
            </p>
          ) : null}
        </div>
      </section>

      <div className="sgp-wrap sgp-pagehead">
        {pageSections.map((section) => (
          <Section key={section.id} section={section} />
        ))}
      </div>

      <div className="sgp-wrap">
        <Faq faq={faq} />
      </div>

      <div className="sgp-wrap">
        <section className="sgp-closing" id="tool-bottom">
          <div className="sgp-closing-inner">
            <div>
              <h2>Make your next guide</h2>
              <p>Paste notes or drop a text-based PDF and the guide builds in your browser.</p>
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
