import { SiteChrome } from "@/components/site/SiteChrome";
import type { NativeRouteProps } from "./registry";
import { FaqList, PageHead, Sections } from "./PageParts";
import "./pages.css";

export default function CookiesPage({ route, content, config }: NativeRouteProps) {
  return (
    <SiteChrome config={config} currentPath={route.path}>
      <PageHead h1={content.h1} lead={content.heroText} />
      <Sections sections={content.sections as never} />
      <FaqList faq={content.faq} />
    </SiteChrome>
  );
}
