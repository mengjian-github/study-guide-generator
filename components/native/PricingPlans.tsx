"use client";

import { useState } from "react";
import { type UiStrings } from "@/lib/ui-strings";

type Item = { title?: string; body?: string };
type Offer = {
  id: string;
  product: string;
  name: string;
  price: string;
  period: string;
  note: string;
  cta: string;
  href: string;
  featured?: boolean;
};

export default function PricingPlans({
  t,
  title,
  body,
  items,
  salesOpen,
}: {
  t: UiStrings;
  title?: string;
  body?: string;
  items: Item[];
  salesOpen: boolean;
}) {
  const [period, setPeriod] = useState<"monthly" | "annual">("monthly");

  const monthly: Offer = {
    id: "pro-monthly",
    product: "pro",
    name: t.proPlan,
    price: "$2",
    period: t.monthly,
    note: "First month, then $9/mo · cancel anytime",
    cta: "Get Pro monthly",
    href: "/api/pay/checkout?plan=pro",
    featured: true,
  };
  const annual: Offer = {
    id: "pro-annual",
    product: "pro_yearly",
    name: t.proPlan,
    price: "$7.50",
    period: t.monthly,
    note: "$90 billed once a year · save 17%",
    cta: "Get Pro yearly",
    href: "/api/pay/checkout?plan=pro_yearly",
    featured: true,
  };
  const active = period === "monthly" ? monthly : annual;

  return (
    <section className="sgp-section" id="plans">
      <div className="sgp-wrap">
        <h2>{title}</h2>
        {body ? <p className="sgp-lead">{body}</p> : null}

        <div className="sgp-pricing-toggle" role="tablist" aria-label="Billing period">
          <button
            type="button"
            role="tab"
            aria-selected={period === "monthly"}
            className="sgp-toggle-btn"
            onClick={() => setPeriod("monthly")}
          >
            {t.monthly}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={period === "annual"}
            className="sgp-toggle-btn"
            onClick={() => setPeriod("annual")}
          >
            {t.annual}
          </button>
        </div>

        <div className="sgp-plans">
          <article className="sgp-plan" data-plan="free">
            <h3>{t.freePlan}</h3>
            <p className="sgp-plan-price">
              <span className="sgp-price">$0</span>
            </p>
            <p className="sgp-plan-note">One document at a time, no sign-up</p>
            <ul className="sgp-plan-list">
              <li>Sectioned study guide with key terms</li>
              <li>Practice questions and review checklist</li>
              <li>One-page cheat sheet</li>
              <li>Edit, copy and print</li>
            </ul>
            <a className="sg-btn sg-btn-quiet" href="/">
              {t.freePlan} — use the tool
            </a>
          </article>

          <article className="sgp-plan sgp-plan-featured" data-plan="pro">
            <h3>{t.proPlan}</h3>
            <div className="sgp-plan-monthly" hidden={period !== "monthly"}>
              <p className="sgp-plan-price">
                <span className="sgp-price">$2</span>
                <span className="sgp-price-period">first month</span>
              </p>
              <p className="sgp-plan-note">Then $9/mo · cancel anytime</p>
            </div>
            <div className="sgp-plan-annual" hidden={period !== "annual"}>
              <p className="sgp-plan-price">
                <span className="sgp-price">$7.50</span>
                <span className="sgp-price-period">/mo</span>
              </p>
              <p className="sgp-plan-note">$90 billed once a year · save 17%</p>
            </div>
            <ul className="sgp-plan-list">
              <li>Merge up to 10 documents into one guide</li>
              <li>Study plans counted back from your exam date</li>
              <li>Custom PDF export</li>
              <li>60 merged guides and 20 study plans a month</li>
            </ul>
            {salesOpen ? (
              <>
                <a
                  className="sg-btn sg-btn-primary"
                  href="/api/pay/checkout?plan=pro"
                  data-shipsite-checkout
                  data-product="pro"
                  data-shipsite-cta
                  data-shipsite-moment="page"
                  data-shipsite-offer="pro-monthly"
                  hidden={period !== "monthly"}
                >
                  {active.cta === monthly.cta ? monthly.cta : ""}
                </a>
                <a
                  className="sg-btn sg-btn-primary"
                  href="/api/pay/checkout?plan=pro_yearly"
                  data-shipsite-checkout
                  data-product="pro_yearly"
                  data-shipsite-cta
                  data-shipsite-moment="page"
                  data-shipsite-offer="pro-annual"
                  hidden={period !== "annual"}
                >
                  {period === "annual" ? annual.cta : ""}
                </a>
              </>
            ) : null}
          </article>
        </div>

        <ul className="sgp-plan-detail">
          {items.map((it, i) => (
            <li key={i}>
              <h3>{it.title}</h3>
              {it.body ? <p>{it.body}</p> : null}
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
