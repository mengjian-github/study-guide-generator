import type { ComponentType } from "react";

import type { Route, SiteConfig } from "../../lib/site-config";

import type { PageContent } from "../../lib/content";

import HomePage from "./HomePage";
import HowStudyGuideGeneratorsWorkPage from "./HowStudyGuideGeneratorsWorkPage";
import CheatSheetMakerPage from "./CheatSheetMakerPage";
import ContactPage from "./ContactPage";
import CookiesPage from "./CookiesPage";
import PdfToStudyGuidePage from "./PdfToStudyGuidePage";
import PricingPage from "./PricingPage";
import PrivacyPage from "./PrivacyPage";
import RefundPage from "./RefundPage";
import StudyGuideTemplatePage from "./StudyGuideTemplatePage";
import TermsPage from "./TermsPage";

// AUTO-COMPOSED by the per-route native authoring pass — entries are
// merged per route from each accepted patch; hand edits are overwritten.
// An unregistered route renders the deterministic composition.

export type NativeRouteProps = {
  route: Route;
  content: PageContent;
  config: SiteConfig;
};

export const nativeRoutes: Record<string, ComponentType<NativeRouteProps>> = {
  "/": HomePage,
  "/cheat-sheet-maker/": CheatSheetMakerPage,
  "/contact/": ContactPage,
  "/cookies/": CookiesPage,
  "/how-study-guide-generators-work/": HowStudyGuideGeneratorsWorkPage,
  "/pdf-to-study-guide/": PdfToStudyGuidePage,
  "/pricing/": PricingPage,
  "/privacy/": PrivacyPage,
  "/refund/": RefundPage,
  "/study-guide-template/": StudyGuideTemplatePage,
  "/terms/": TermsPage,
};

