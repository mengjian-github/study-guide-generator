// Stripe integration for Study Guide Generator.
// Keys and prices are chosen by environment (preview -> test keys, production -> live keys).

export const TIER_DEFS = {
  pro: { id: "pro", amount: 900, period: "month", introAmount: 200, label: "Pro monthly" },
  "pro-annual": { id: "pro-annual", amount: 9000, period: "year", introAmount: null, label: "Pro yearly" },
};

export const LIMITS = {
  free: { documents_per_guide: 1, merges_remaining: 0, study_plans_remaining: 0, pdf_exports_remaining: 0 },
  pro: { documents_per_guide: 10, merges_remaining: 60, study_plans_remaining: 20, pdf_exports_remaining: 40 },
};

export function payConfig(env) {
  const production = env.SHIPSITE_ENVIRONMENT === "production";
  const secret = production ? env.PAYMENT_SECRET_KEY : env.PAYMENT_TEST_SECRET_KEY;
  const webhookSecret = production
    ? env.PAYMENT_WEBHOOK_SECRET || env.STRIPE_WEBHOOK_SECRET
    : env.PAYMENT_TEST_WEBHOOK_SECRET || env.STRIPE_TEST_WEBHOOK_SECRET;
  return { mode: production ? "live" : "test", production, secret: secret || "", webhookSecret: webhookSecret || "" };
}

export function projectId(env) {
  return String(env.SHIPSITE_PROJECT_ID || "");
}

export async function stripeFetch(env, path, params, method = "GET") {
  const cfg = payConfig(env);
  if (!cfg.secret) return { ok: false, status: 503, error: "payment_not_connected" };
  const headers = { Authorization: `Bearer ${cfg.secret}`, "Content-Type": "application/x-www-form-urlencoded", "Stripe-Version": "2024-06-20" };
  let url = `https://api.stripe.com/v1${path}`;
  let body;
  if (method === "GET") {
    if (params) {
      const q = new URLSearchParams();
      flatten(params, "", q);
      url += `?${q.toString()}`;
    }
  } else {
    const q = new URLSearchParams();
    flatten(params || {}, "", q);
    body = q.toString();
  }
  const res = await fetch(url, { method, headers, body });
  let data = null;
  try { data = await res.json(); } catch { data = null; }
  return { ok: res.ok, status: res.status, data };
}

function flatten(obj, prefix, out) {
  for (const [k, v] of Object.entries(obj || {})) {
    if (v === undefined || v === null) continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (Array.isArray(v)) {
      v.forEach((item, i) => {
        if (item !== null && typeof item === "object") flatten(item, `${key}[${i}]`, out);
        else out.append(`${key}[${i}]`, String(item));
      });
    } else if (typeof v === "object") {
      flatten(v, key, out);
    } else {
      out.append(key, String(v));
    }
  }
}

// Resolve the Stripe price for a tier: env var first, then lookup by metadata.
export async function resolvePriceId(env, tierId) {
  const def = TIER_DEFS[tierId];
  if (!def) return { error: "unknown_plan" };
  const cfg = payConfig(env);
  const varKey = `PAYMENT_PRICE_${tierId.replace(/[^a-z0-9]/gi, "_").toUpperCase()}`;
  if (env[varKey]) return { priceId: String(env[varKey]) };
  const project = projectId(env);
  if (!project) return { error: "payment_not_connected" };
  const safeProject = project.replace(/["'\\]/g, "");
  const safeTier = tierId.replace(/["'\\]/g, "");
  const q = `metadata["shipsite_project_id"]:"${safeProject}" AND metadata["shipsite_tier_id"]:"${safeTier}"`;
  const found = await stripeFetch(env, "/products/search", { query: q, limit: 10 });
  if (!found.ok) return { error: found.error || "lookup_failed" };
  const products = (found.data?.data || []).filter((p) => p.active !== false);
  const match = products.find((p) => p.metadata?.shipsite_project_id === project && p.metadata?.shipsite_tier_id === tierId);
  if (!match) return { error: "price_not_found" };
  const prices = await stripeFetch(env, "/prices", { product: match.id, active: "true", limit: 100 });
  if (!prices.ok) return { error: "lookup_failed" };
  const list = prices.data?.data || [];
  const want = list.find((p) => p.unit_amount === def.amount && p.currency === "usd" && p.recurring?.interval === def.period)
    || list.find((p) => p.unit_amount === def.amount)
    || list[0];
  if (!want) return { error: "price_not_found" };
  if (cfg.production !== (want.livemode === true)) return { error: "price_mode_mismatch" };
  return { priceId: want.id };
}

export async function firstMonthCoupon(env) {
  const id = "sgg-first-month-200";
  const existing = await stripeFetch(env, `/coupons/${id}`, null, "GET");
  if (existing.ok) return { couponId: id };
  const created = await stripeFetch(env, "/coupons", {
    id,
    amount_off: 700,
    currency: "usd",
    duration: "once",
    name: "First month $2 (new customers)",
  }, "POST");
  if (created.ok) return { couponId: created.data?.id || id };
  if (existing.status === 400 || created.status === 400) return { couponId: id };
  return { error: "coupon_failed" };
}

// Whether this buyer has ever completed a paid order with us (intro is first-time only).
export async function hasPaidBefore(env, userId, email) {
  if (!env.DB) return false;
  try {
    const sql = `SELECT COUNT(*) AS n FROM orders WHERE mode = ?1 AND status IN ('active','canceled','refunded','past_due') AND stripe_payment_intent IS NOT NULL AND ((?2 IS NOT NULL AND user_id = ?2) OR (?3 IS NOT NULL AND lower(email) = lower(?3)))`;
    const row = await env.DB.prepare(sql).bind(payConfig(env).mode, userId || null, email || null).first();
    return Number(row?.n || 0) > 0;
  } catch {
    return false;
  }
}

export async function verifyStripeSignature(rawBody, header, secret) {
  if (!header || !secret) return false;
  const parts = Object.fromEntries(String(header).split(",").map((p) => { const i = p.indexOf("="); return [p.slice(0, i).trim(), p.slice(i + 1).trim()]; }));
  const t = parts.t;
  const v1 = parts.v1;
  if (!t || !v1) return false;
  const age = Math.abs(Math.floor(Date.now() / 1000) - Number(t));
  if (!Number.isFinite(age) || age > 300) return false;
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode(`${t}.${rawBody}`));
  const hex = [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
  if (hex.length !== v1.length) return false;
  let diff = 0;
  for (let i = 0; i < hex.length; i++) diff |= hex.charCodeAt(i) ^ v1.charCodeAt(i);
  return diff === 0;
}
