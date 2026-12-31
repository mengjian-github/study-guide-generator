import { SiteChrome } from "@/components/site/SiteChrome";
import { uiStringsFor } from "@/lib/ui-strings";
import type { NativeRouteProps } from "./registry";
import { FaqList, InlineText, PageHead, Sections } from "./PageParts";
import ContactForm from "./ContactForm";
import "./pages.css";

export default function ContactPage({ route, content, config }: NativeRouteProps) {
  const t = uiStringsFor((config as unknown as { language?: string }).language || "en");
  const email = (config as unknown as { contactEmail?: string }).contactEmail;
  return (
    <SiteChrome config={config} currentPath={route.path}>
      <PageHead h1={content.h1} lead={content.heroText} />
      <section className="sgp-section" id="contact">
        <div className="sgp-wrap sgp-contact-grid">
          <div className="sgp-contact-main">
            <h2>Send a message</h2>
            <ContactForm t={t} />
          </div>
          <div className="sgp-contact-aside">
            <h3>What to include</h3>
            <p>
              For billing questions, the date you paid and the email address you used. For a bug,
              the file type and what you expected the guide to show.
            </p>
            {email ? (
              <p>
                Email: <a href={`mailto:${email}`}>{email}</a>
              </p>
            ) : null}
            <p>
              We answer at the email address you leave in the form. See the{" "}
              <a href="/refund/">refund policy</a> for cancellations.
            </p>
          </div>
        </div>
      </section>
      <Sections sections={content.sections as never} />
      <FaqList faq={content.faq} />
      <section className="sgp-closing">
        <div className="sgp-wrap">
          <div className="sgp-closing-inner">
            <div>
              <h2>Try the study guide builder</h2>
              <p>Free, no sign-up — paste notes or drop a PDF.</p>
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
