"use client";

import "./site.css";
import { usePathname } from "next/navigation";
import { SiteConfig } from "@/lib/site-config";
import * as AccountMod from "@/components/AccountArea";
import { SiteEvents } from "@/components/SiteEvents";

const AccountArea = ((AccountMod as unknown as { AccountArea?: React.ComponentType<{ layout?: string }> }).AccountArea ||
  (AccountMod as unknown as { default?: React.ComponentType<{ layout?: string }> }).default) as React.ComponentType<{ layout?: string }>;

export function SiteHeader({ config, currentPath }: { config: SiteConfig; currentPath?: string }) {
  const pathname = usePathname();
  const current = currentPath || pathname || "/";
  const groups = config.navGroups || [];
  const all = [
    ...(config.nav || []),
    ...groups.flatMap((g) => g.items || []),
  ];

  return (
    <header className="sg-header">
      <div className="sg-header-inner">
        <a className="sg-brand" href="/" aria-label={`${config.brandName} home`}>
          {config.brandLogo ? (
            <img className="brand-logo" src={config.brandLogo} alt="" width={32} height={32} />
          ) : (
            <span className="sg-brand-mark" aria-hidden="true">
              {config.brandName.slice(0, 1)}
            </span>
          )}
          <span className="sg-brand-name">{config.brandName}</span>
        </a>

        <nav className="sg-nav" aria-label="Primary">
          {config.nav.map((item) => (
            <a
              key={item.href}
              href={item.href}
              aria-current={current === item.href ? "page" : undefined}
            >
              {item.label}
            </a>
          ))}
          {groups.map((group) => (
            <details className="sg-nav-group" key={group.label}>
              <summary>{group.label}</summary>
              <div className="sg-nav-menu">
                {(group.items || []).map((item) => (
                  <a
                    key={item.href}
                    href={item.href}
                    aria-current={current === item.href ? "page" : undefined}
                  >
                    {item.label}
                  </a>
                ))}
              </div>
            </details>
          ))}
        </nav>

        <div className="sg-header-end">
          {AccountArea ? <AccountArea /> : null}
        </div>

        <details className="sg-menu-phone">
          <summary aria-label="Menu">Menu</summary>
          <div className="sg-menu-phone-panel">
            {all.map((item) => (
              <a
                key={item.href}
                href={item.href}
                aria-current={current === item.href ? "page" : undefined}
              >
                {item.label}
              </a>
            ))}
            {AccountArea ? <AccountArea layout="list" /> : null}
          </div>
        </details>
      </div>
    </header>
  );
}

export function SiteFooter({ config }: { config: SiteConfig }) {
  const groups = config.footerGroups || [];
  const note =
    config.footerNote ||
    `© ${new Date().getFullYear()} ${config.brandName}. Files are processed in your browser.`;

  return (
    <footer className="sg-footer">
      <div className="sg-wrap">
        <div className="sg-footer-grid">
          <div className="sg-footer-brand">
            <div className="sg-brand sg-brand-footer">
              {config.brandLogo ? (
                <img className="brand-logo" src={config.brandLogo} alt="" width={28} height={28} />
              ) : (
                <span className="sg-brand-mark" aria-hidden="true">
                  {config.brandName.slice(0, 1)}
                </span>
              )}
              <span className="sg-brand-name">{config.brandName}</span>
            </div>
            <p>
              Paste notes or drop a text-based PDF and get an editable study guide and a one-page
              cheat sheet. Free, in your browser.
            </p>
          </div>
          {(config.footerGroups || []).map((group) => (
            <div key={group.title} className="sg-footer-col">
              <h3>{group.title}</h3>
              <ul>
                {(group.links || []).map((item) => (
                  <li key={item.href}>
                    <a href={item.href}>{item.label}</a>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
        <div className="sg-footer-note">
          <span>{note}</span>
          <a href="https://shipsite.ai" rel="noopener noreferrer">
            Built with ShipSite
          </a>
        </div>
      </div>
    </footer>
  );
}

export function SiteChrome({
  config,
  currentPath,
  children,
}: {
  config: SiteConfig;
  currentPath?: string;
  children: React.ReactNode;
}) {
  return (
    <>
      <a className="ss-skip" href="#main">
        Skip to content
      </a>
      <SiteEvents />
      <SiteHeader config={config} currentPath={currentPath} />
      <main id="main">{children}</main>
      <SiteFooter config={config} />
    </>
  );
}

export default SiteChrome;
