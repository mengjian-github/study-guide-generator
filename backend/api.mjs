// API handlers for Study Guide Generator: payments, pro tools, contact and events.

import {
  TIER_DEFS, LIMITS, payConfig, projectId, stripeFetch, resolvePriceId,
  firstMonthCoupon, hasPaidBefore, verifyStripeSignature,
} from "./payments.mjs";
import { buildPdf } from "./pdf.mjs";

function json(data, status = 200, extra = {}) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...extra },
  });
}

function redirect(location, status = 302) {
  return new Response(null, { status, headers: { Location: location, "Cache-Control": "no-store" } });
}

function nowIso() { return new Date().toISOString().replace("T", " ").slice(0, 19); }

function monthStartIso() {
  const d = new Date();
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-01 00:00:00`;
}

async function readJson(request) {
  try {
    const body = await request.json();
    return body && typeof body === "object" ? body : {};
  } catch {
    return null;
  }
}

async function readSession(request, env) {
  if (!env.DB) return null;
  const cookie = request.headers.get("Cookie") || "";
  const m = cookie.match(/(?:^|;\s*)shipsite_session=([^;]+)/);
  if (!m) return null;
  const token = decodeURIComponent(m[1]).trim();
  if (!token) return null;
  try {
    const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
    const hex = [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
    const row = await env.DB.prepare("SELECT user_sub, user_email, expires_at FROM shipsite_sessions WHERE token_hash = ?1").bind(hex).first();
    if (!row) return null;
    if (row.expires_at && Date.parse(row.expires_at) < Date.now()) return null;
    return { userId: String(row.user_sub || ""), email: String(row.user_email || "") };
  } catch {
    return null;
  }
}

async function ensureSiteTables(env) {
  if (!env.DB) return;
  try {
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS shipsite_events (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, path TEXT, props TEXT, sid TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')))").run();
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS shipsite_contact_messages (id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT, message TEXT, status TEXT NOT NULL DEFAULT 'new', created_at TEXT NOT NULL DEFAULT (datetime('now')))").run();
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS orders (id TEXT PRIMARY KEY, project_id TEXT NOT NULL, mode TEXT NOT NULL, user_id TEXT, email TEXT, tier TEXT NOT NULL, period TEXT NOT NULL, amount_cents INTEGER NOT NULL DEFAULT 0, currency TEXT NOT NULL DEFAULT 'usd', status TEXT NOT NULL DEFAULT 'pending', stripe_session_id TEXT, stripe_customer_id TEXT, stripe_subscription_id TEXT, stripe_payment_intent TEXT, stripe_charge_id TEXT, current_period_end TEXT, created_at TEXT NOT NULL DEFAULT (datetime('now')), updated_at TEXT NOT NULL DEFAULT (datetime('now')))").run();
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS pro_usage (id INTEGER PRIMARY KEY AUTOINCREMENT, user_id TEXT NOT NULL, kind TEXT NOT NULL CHECK (kind IN ('merge','plan','pdf')), bytes INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')))").run();
    await env.DB.prepare("CREATE TABLE IF NOT EXISTS stripe_events (id TEXT PRIMARY KEY, kind TEXT NOT NULL, received_at TEXT NOT NULL DEFAULT (datetime('now')))").run();
  } catch { /* tables already exist */ }
}

async function activeSubscription(env, user) {
  if (!env.DB || !user) return null;
  const cfg = payConfig(env);
  try {
    const row = await env.DB.prepare(
      "SELECT * FROM orders WHERE mode = ?1 AND status IN ('active','past_due') AND stripe_payment_intent IS NOT NULL AND ((user_id IS NOT NULL AND user_id = ?2) OR (email IS NOT NULL AND lower(email) = lower(?3))) ORDER BY updated_at DESC LIMIT 1",
    ).bind(cfg.mode, user.userId || null, user.email || null).first();
    if (!row) return null;
    if (!TIER_DEFS[row.tier]) return null;
    return row;
  } catch {
    return null;
  }
}

async function usageCount(env, userId, kind) {
  try {
    const row = await env.DB.prepare("SELECT COUNT(*) AS n FROM pro_usage WHERE user_id = ?1 AND kind = ?2 AND created_at >= ?3").bind(userId, kind, monthStartIso()).first();
    return Number(row?.n || 0);
  } catch {
    return 0;
  }
}

function limitsFor(paidRow) {
  if (!paidRow) return { ...LIMITS.free };
  return { ...LIMITS.pro };
}

function plansPayload() {
  return {
    free: { price: 0, period: "month", limits: { ...LIMITS.free } },
    pro: { price: 9, period: "month", tier: "pro", limits: { ...LIMITS.pro } },
    "pro-annual": { price: 90, period: "year", tier: "pro-annual", limits: { ...LIMITS.pro } },
  };
}

// ---- /api/pay/plan ------------------------------------------------------
async function handlePlan(request, env) {
  const user = await readSession(request, env);
  const paid = await activeSubscription(env, user);
  const limitsBase = limitsFor(paid);
  const limits = { ...limitsBase };
  if (paid && env.DB && user) {
    const [merges, plans, pdfs] = await Promise.all([
      usageCount(env, user.userId, "merge"),
      usageCount(env, user.userId, "plan"),
      usageCount(env, user.userId, "pdf"),
    ]);
    limits.merges_remaining = Math.max(0, LIMITS.pro.merges_remaining - merges);
    limits.study_plans_remaining = Math.max(0, LIMITS.pro.study_plans_remaining - plans);
    limits.pdf_exports_remaining = Math.max(0, LIMITS.pro.pdf_exports_remaining - pdfs);
  }
  return json({
    signedIn: Boolean(user),
    email: user?.email || null,
    tier: paid ? paid.tier : "free",
    plan: paid ? "pro" : "free",
    subscription_status: paid ? (paid.status === "past_due" ? "past_due" : "active") : "none",
    limits,
    plans: plansPayload(),
  });
}

// ---- /api/pay/status ----------------------------------------------------
async function handleStatus(request, env) {
  const cfg = payConfig(env);
  const products = {};
  for (const tier of Object.keys(TIER_DEFS)) {
    const r = await resolvePriceId(env, tier);
    if (r.priceId) products[tier] = r.priceId;
  }
  const keysBound = Boolean(cfg.secret);
  return json({
    keysBound,
    mode: keysBound ? cfg.mode : "setup",
    ready: keysBound && Object.keys(products).length > 0,
    project: projectId(env),
    products,
    environment: env.SHIPSITE_ENVIRONMENT || "preview",
  });
}

// A browser opening the link or page (or the kit's inline handoff) follows a 302 to
// sign-in; a script calling the route gets a JSON 401 instead, never a raw redirect.
function isNavigation(request) {
  if (request.headers.get("X-Shipsite-Checkout") === "inline-v1") return true;
  if ((request.headers.get("sec-fetch-mode") || "").toLowerCase() === "navigate") return true;
  return (request.headers.get("accept") || "").includes("text/html");
}

// ---- /api/pay/checkout --------------------------------------------------
async function handleCheckout(request, env) {
  const url = new URL(request.url);
  const plan = (url.searchParams.get("plan") || "").trim();
  if (!TIER_DEFS[plan]) return json({ error: "unknown_plan" }, 400);
  const cfg = payConfig(env);
  if (!cfg.secret) return json({ error: "payment_not_connected" }, 503);
  const user = await readSession(request, env);
  if (!user) {
    if (isNavigation(request)) {
      return redirect(`${url.origin}/api/auth/google/start?next=${encodeURIComponent(`/api/pay/checkout?plan=${plan}`)}`);
    }
    return json({ error: "unauthorized" }, 401);
  }
  const resolved = await resolvePriceId(env, plan);
  if (!resolved.priceId) return json({ error: resolved.error || "price_not_found" }, 503);
  await ensureSiteTables(env);
  const def = TIER_DEFS[plan];
  const orderId = crypto.randomUUID();
  const firstTime = !(await hasPaidBefore(env, user.userId, user.email));
  let couponId = null;
  if (firstTime && def.introAmount != null) {
    const c = await firstMonthCoupon(env);
    couponId = c.couponId || null;
  }
  try {
    await env.DB.prepare(
      "INSERT INTO orders (id, project_id, mode, user_id, email, tier, period, amount_cents, currency, status, created_at, updated_at) VALUES (?1,?2,?3,?4,?5,?6,?7,?8,'usd','pending',?9,?9)",
    ).bind(orderId, projectId(env), cfg.mode, user.userId, user.email, plan, def.period, couponId ? def.introAmount : def.amount, nowIso()).run();
  } catch (e) {
    return json({ error: "order_store_failed" }, 500);
  }
  const tierMeta = { order_id: orderId, shipsite_project_id: projectId(env), shipsite_tier_id: plan };
  const sessionParams = {
    mode: "subscription",
    line_items: [{ price: resolved.priceId, quantity: 1 }],
    success_url: `${url.origin}/api/pay/return?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${url.origin}/api/pay/return?canceled=1`,
    client_reference_id: orderId,
    metadata: { ...tierMeta, user_id: user.userId || "" },
    subscription_data: { metadata: { ...tierMeta } },
  };
  if (def.period !== "month" && def.period !== "year") {
    sessionParams.mode = "payment";
    sessionParams.payment_intent_data = { metadata: { ...tierMeta } };
  }
  if (user.email) sessionParams.customer_email = user.email;
  if (couponId) sessionParams.discounts = [{ coupon: couponId }];
  const created = await stripeFetch(env, "/checkout/sessions", sessionParams, "POST");
  if (!created.ok || !created.data?.id || !created.data?.url) {
    return json({ error: "checkout_create_failed" }, 502);
  }
  try {
    await env.DB.prepare("UPDATE orders SET stripe_session_id = ?1, updated_at = ?2 WHERE id = ?3").bind(created.data.id, nowIso(), orderId).run();
  } catch { /* order remains pending without session id; webhook can still bind by reference */ }
  return redirect(created.data.url, 303);
}

// ---- order grant (shared by webhook and return) -------------------------
async function findOrderForSession(env, session) {
  const orderId = session?.metadata?.order_id || session?.client_reference_id;
  if (orderId) {
    const row = await env.DB.prepare("SELECT * FROM orders WHERE id = ?1").bind(orderId).first();
    if (row) return row;
  }
  if (session?.id) {
    const row = await env.DB.prepare("SELECT * FROM orders WHERE stripe_session_id = ?1").bind(session.id).first();
    if (row) return row;
  }
  return null;
}

async function grantFromCheckoutSession(env, session) {
  const order = await findOrderForSession(env, session);
  if (!order) return { ok: false, reason: "order_not_found" };
  const project = projectId(env);
  if (order.project_id !== project) return { ok: false, reason: "project_mismatch" };
  const metaProject = session?.metadata?.shipsite_project_id;
  if (metaProject && metaProject !== project) return { ok: false, reason: "project_mismatch" };
  const cfg = payConfig(env);
  if (order.mode !== cfg.mode) return { ok: false, reason: "mode_mismatch" };
  if (session?.metadata?.shipsite_tier_id && session.metadata.shipsite_tier_id !== order.tier) return { ok: false, reason: "tier_mismatch" };
  return finalizeOrder(env, order, session, true);
}

async function finalizeOrder(env, order, session, checkAmount) {
  // Only a settled payment proves payment; an unpaid/async-pending session stays pending.
  const paid = session?.payment_status === "paid";
  if (!paid) return { ok: false, reason: "not_paid" };
  const piValue = typeof session?.payment_intent === "string" ? session.payment_intent : session?.payment_intent?.id || null;
  if (order.status === "refunded") return { ok: false, reason: "already_refunded" };
  if (order.status === "active" && piValue && order.stripe_payment_intent === piValue
    && (!session?.id || !order.stripe_session_id || order.stripe_session_id === session.id)) {
    // Same business effect already applied (duplicate delivery across webhook and relay).
    return { ok: true, duplicate: true, order, amount: order.amount_cents, tier: order.tier };
  }
  let amount = order.amount_cents;
  if (checkAmount && Number.isFinite(session?.amount_total)) {
    // Accept the order amount or the regular price (intro applied or not).
    const allowed = [order.amount_cents, TIER_DEFS[order.tier].amount, TIER_DEFS[order.tier].introAmount].filter((n) => n != null);
    if (!allowed.includes(session.amount_total)) return { ok: false, reason: "amount_mismatch" };
    amount = session.amount_total;
  }
  const sub = session?.subscription || null;
  const customer = session?.customer || null;
  const pi = session?.payment_intent || null;
  const periodEnd = session?.expires_at ? new Date(session.expires_at * 1000).toISOString().replace("T", " ").slice(0, 19) : null;
  try {
    await env.DB.prepare(
      "UPDATE orders SET status = 'active', amount_cents = ?1, currency = ?2, stripe_session_id = COALESCE(?3, stripe_session_id), stripe_subscription_id = COALESCE(?4, stripe_subscription_id), stripe_customer_id = COALESCE(?5, stripe_customer_id), stripe_payment_intent = COALESCE(?6, stripe_payment_intent), current_period_end = COALESCE(?7, current_period_end), email = COALESCE(email, ?8), updated_at = ?9 WHERE id = ?10",
    ).bind(amount, session?.currency || "usd", session?.id || null, typeof sub === "string" ? sub : sub?.id || null, typeof customer === "string" ? customer : customer?.id || null, typeof pi === "string" ? pi : pi?.id || null, periodEnd, session?.customer_details?.email || null, nowIso(), order.id).run();
  } catch {
    return { ok: false, reason: "store_failed" };
  }
  return { ok: true, order, amount, tier: order.tier };
}

// ---- shared Stripe fulfillment ------------------------------------------
// Takes an ALREADY VERIFIED Stripe event (signature / relay checks happen in the caller).
export async function fulfillStripeEvent(event, env) {
  if (!event || !event.type) return { received: false, error: "invalid_event" };
  if (!env.DB) return { received: false, error: "storage_unavailable" };
  try {
    await ensureSiteTables(env);
  } catch {
    return { received: false, error: "storage_unavailable" };
  }
  const cfg = payConfig(env);
  const obj = event.data?.object || {};
  if (typeof event.livemode === "boolean" && event.livemode !== (cfg.mode === "live")) {
    return { received: true, ignored: "mode_mismatch" };
  }
  const project = projectId(env);
  const metaProject = obj?.metadata?.shipsite_project_id;
  if (metaProject && metaProject !== project) return { received: true, ignored: "other_project" };

  const keys = [];
  if (event.id) keys.push(String(event.id));
  if (event.type === "refund.created" && obj?.id) keys.push(`refund:${obj.id}`);
  if (event.type === "charge.refunded") {
    const rid = obj?.refunds?.data?.[0]?.id;
    if (rid) keys.push(`refund:${rid}`);
  }
  for (const key of keys) {
    try {
      const seen = await env.DB.prepare("SELECT id FROM stripe_events WHERE id = ?1").bind(key).first();
      if (seen) return { received: true, duplicate: true };
    } catch {
      return { received: false, error: "storage_unavailable" };
    }
  }

  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const res = await grantFromCheckoutSession(env, obj);
        if (!res.ok) {
          const reason = res.reason || "grant_failed";
          const rejected = ["project_mismatch", "mode_mismatch", "tier_mismatch", "amount_mismatch", "store_failed"];
          if (rejected.includes(reason)) return { received: false, error: reason };
          try { console.warn("checkout_not_granted", reason, String(obj?.id || "").slice(0, 80)); } catch { /* noop */ }
        }
        break;
      }
      case "customer.subscription.updated":
      case "customer.subscription.created":
      case "customer.subscription.deleted": {
        const subId = obj.id;
        const row = await env.DB.prepare("SELECT * FROM orders WHERE stripe_subscription_id = ?1 OR id = ?2").bind(subId, obj?.metadata?.order_id || "").first();
        if (row) {
          const statusMap = { active: "active", trialing: "active", past_due: "past_due", unpaid: "past_due", canceled: "canceled", incomplete_expired: "canceled", incomplete: "pending" };
          const status = event.type === "customer.subscription.deleted" ? "canceled" : (statusMap[obj.status] || row.status);
          const periodEnd = obj.current_period_end ? new Date(obj.current_period_end * 1000).toISOString().replace("T", " ").slice(0, 19) : row.current_period_end;
          await env.DB.prepare("UPDATE orders SET status = ?1, stripe_customer_id = COALESCE(?2, stripe_customer_id), current_period_end = COALESCE(?3, current_period_end), updated_at = ?4 WHERE id = ?5")
            .bind(status, typeof obj.customer === "string" ? obj.customer : obj.customer?.id || null, periodEnd, nowIso(), row.id).run();
        }
        break;
      }
      case "invoice.paid":
      case "invoice.payment_succeeded": {
        const subId = obj.subscription || null;
        const row = await env.DB.prepare("SELECT * FROM orders WHERE stripe_subscription_id = ?1 OR id = ?2").bind(subId, obj?.subscription_details?.metadata?.order_id || "").first();
        if (row) {
          const periodEnd = obj.period_end ? new Date(obj.period_end * 1000).toISOString().replace("T", " ").slice(0, 19) : row.current_period_end;
          await env.DB.prepare("UPDATE orders SET status = 'active', stripe_payment_intent = COALESCE(stripe_payment_intent, ?1), current_period_end = COALESCE(?2, current_period_end), updated_at = ?3 WHERE id = ?4")
            .bind(obj.payment_intent || null, periodEnd, nowIso(), row.id).run();
        }
        break;
      }
      case "charge.refunded":
      case "refund.created": {
        const pi = obj.payment_intent || obj.charge || null;
        const chargeId = event.type === "charge.refunded" ? obj.id || null : null;
        let changed = 0;
        if (pi) {
          const r = await env.DB.prepare("UPDATE orders SET status = 'refunded', updated_at = ?1 WHERE stripe_payment_intent = ?2 OR stripe_charge_id = ?3")
            .bind(nowIso(), pi, chargeId || pi).run();
          changed += Number(r?.meta?.changes ?? r?.changes ?? 0);
        }
        if (!changed && chargeId) {
          const r = await env.DB.prepare("UPDATE orders SET status = 'refunded', updated_at = ?1 WHERE stripe_charge_id = ?2")
            .bind(nowIso(), chargeId).run();
          changed += Number(r?.meta?.changes ?? r?.changes ?? 0);
        }
        if (!changed) {
          try { console.warn("refund_unmatched", event.type, String(pi || chargeId || "").slice(0, 120)); } catch { /* noop */ }
        }
        break;
      }
      default:
        break;
    }
  } catch (error) {
    try { console.warn("fulfill_failed", event.type, String((error && error.message) || error).slice(0, 200)); } catch { /* noop */ }
    return { received: false, error: "processing_failed" };
  }

  for (const key of keys) {
    try {
      await env.DB.prepare("INSERT OR IGNORE INTO stripe_events (id, kind) VALUES (?1, ?2)").bind(key, String(event.type)).run();
    } catch {
      return { received: false, error: "event_log_failed" };
    }
  }
  return { received: true };
}

// ---- /api/pay/webhook ---------------------------------------------------
async function handleWebhook(request, env) {
  const cfg = payConfig(env);
  const raw = await request.text();
  const sig = request.headers.get("stripe-signature");
  // Direct Stripe delivery is disabled on an unregistered preview. Never use a live secret there.
  const preview = env.SHIPSITE_ENVIRONMENT === "preview";
  const secret = preview
    ? env.PAYMENT_TEST_WEBHOOK_SECRET || env.STRIPE_TEST_WEBHOOK_SECRET
    : env.SHIPSITE_ENVIRONMENT === "production" ? cfg.webhookSecret : undefined;
  if (!secret) {
    if (preview) return json({ ok: false, error: "direct_webhook_disabled" }, 403);
    return json({ ok: false, error: "webhook_not_configured" }, 503);
  }
  if (!(await verifyStripeSignature(raw, sig, secret))) return json({ error: "invalid_signature" }, 400);
  let event;
  try { event = JSON.parse(raw); } catch { return json({ error: "invalid_json" }, 400); }
  if (!event || !event.type) return json({ error: "invalid_json" }, 400);
  let result;
  try {
    result = await fulfillStripeEvent(event, env);
  } catch {
    return json({ error: "processing_failed" }, 503);
  }
  if (!result || result.received !== true || result.error) {
    const status = result?.error === "project_mismatch" ? 403 : 503;
    return json({ error: result?.error || "processing_failed" }, status);
  }
  return json(result, 200);
}

// ---- /api/pay/return ----------------------------------------------------
async function handleReturn(request, env) {
  const url = new URL(request.url);
  if (url.searchParams.get("canceled")) return redirect("/pricing/?checkout=canceled#plans");
  const sessionId = url.searchParams.get("session_id");
  if (!sessionId) return redirect("/pricing/?checkout=canceled#plans");
  if (!payConfig(env).secret) return redirect("/pricing/?checkout=unverified#plans");
  const got = await stripeFetch(env, `/checkout/sessions/${encodeURIComponent(sessionId)}`, { expand: ["subscription", "payment_intent"] }, "GET");
  if (!got.ok || !got.data?.id) return redirect("/pricing/?checkout=unverified#plans");
  const session = got.data;
  const res = await grantFromCheckoutSession(env, session);
  if (res.ok) return redirect("/pricing/?checkout=success#plans");
  return redirect("/pricing/?checkout=pending#plans");
}

// ---- /api/pay/portal ----------------------------------------------------
async function handlePortal(request, env) {
  const url = new URL(request.url);
  const user = await readSession(request, env);
  if (!user) {
    if (isNavigation(request)) return redirect(`${url.origin}/api/auth/google/start?next=${encodeURIComponent("/api/pay/portal")}`);
    return json({ error: "unauthorized" }, 401);
  }
  if (!payConfig(env).secret) return json({ error: "payment_not_connected" }, 503);
  const sub = await activeSubscription(env, user);
  const customerId = sub?.stripe_customer_id;
  if (!customerId) return json({ error: "no_subscription" }, 404);
  const created = await stripeFetch(env, "/billing_portal/sessions", { customer: customerId, return_url: `${url.origin}/pricing/` }, "POST");
  if (!created.ok || !created.data?.url) return json({ error: "portal_failed" }, 502);
  return redirect(created.data.url, 303);
}

// ---- Pro tools ----------------------------------------------------------
async function proGate(request, env) {
  const user = await readSession(request, env);
  if (!user) return { response: json({ error: "unauthorized" }, 401) };
  if (!payConfig(env).secret) return { response: json({ error: "payment_not_connected" }, 503) };
  await ensureSiteTables(env);
  const paid = await activeSubscription(env, user);
  if (!paid) return { response: json({ error: "limit_reached", detail: "Pro is required for this feature." }, 402) };
  return { user, paid };
}

async function recordUsage(env, userId, kind, bytes = 0) {
  try {
    await env.DB.prepare("INSERT INTO pro_usage (user_id, kind, bytes) VALUES (?1, ?2, ?3)").bind(userId, kind, bytes).run();
  } catch { /* usage best-effort */ }
}

async function handleMerge(request, env) {
  const gate = await proGate(request, env);
  if (gate.response) return gate.response;
  const { user } = gate;
  const used = await usageCount(env, user.userId, "merge");
  if (used >= LIMITS.pro.merges_remaining) return json({ error: "limit_reached", detail: "Monthly merge allowance used up." }, 402);
  const body = await readJson(request);
  if (!body) return json({ error: "invalid_json" }, 400);
  let documents = Array.isArray(body.documents) ? body.documents : null;
  if (!documents && Array.isArray(body.sections)) documents = [{ title: body.title || "Notes", sections: body.sections }];
  documents = (documents || []).filter((d) => d && Array.isArray(d.sections));
  if (documents.length < 2 || documents.length > 10) return json({ error: "invalid_documents", detail: "Give 2 to 10 documents to merge." }, 400);
  const sections = [];
  const seen = new Set();
  for (const doc of documents) {
    for (const s of doc.sections) {
      const heading = String(s?.heading || s?.title || "").trim();
      const bodyText = String(s?.body || "").trim();
      if (!heading && !bodyText) continue;
      const key = heading.toLowerCase() + "|" + bodyText.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      sections.push({ heading: heading || "Section", body: bodyText, page: s?.page ?? null, source: String(doc.title || "") });
    }
  }
  if (!sections.length) return json({ error: "no_content", detail: "No sections to merge." }, 400);
  const title = String(body.title || `${documents[0].title || "Guide"} — merged guide`).slice(0, 160);
  await recordUsage(env, user.userId, "merge");
  const remaining = Math.max(0, LIMITS.pro.merges_remaining - used - 1);
  return json({ title, documentCount: documents.length, sectionCount: sections.length, sections, mergesRemaining: remaining });
}

async function handleStudyPlan(request, env) {
  const gate = await proGate(request, env);
  if (gate.response) return gate.response;
  const { user } = gate;
  const used = await usageCount(env, user.userId, "plan");
  if (used >= LIMITS.pro.study_plans_remaining) return json({ error: "limit_reached", detail: "Monthly study plan allowance used up." }, 402);
  const body = await readJson(request);
  if (!body) return json({ error: "invalid_json" }, 400);
  const examDate = String(body.examDate || "").slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(examDate) || Number.isNaN(Date.parse(examDate))) return json({ error: "invalid_exam_date", detail: "Give examDate as YYYY-MM-DD." }, 400);
  const sections = (Array.isArray(body.sections) ? body.sections : []).map((s) => typeof s === "string" ? { heading: s } : { heading: String(s?.heading || s?.title || "").trim(), page: s?.page ?? null }).filter((s) => s.heading);
  if (!sections.length) return json({ error: "no_sections", detail: "Give at least one section." }, 400);
  const days = Math.min(30, Math.max(1, Math.ceil(sections.length / 2)));
  const exam = new Date(`${examDate}T00:00:00Z`);
  const entries = [];
  const perDay = Math.ceil(sections.length / days);
  for (let d = days - 1; d >= 0; d--) {
    const date = new Date(exam.getTime() - d * 86400000);
    const startIndex = (days - 1 - d) * perDay;
    const slice = sections.slice(startIndex, startIndex + perDay);
    if (!slice.length) continue;
    entries.push({ date: date.toISOString().slice(0, 10), sections: slice });
  }
  await recordUsage(env, user.userId, "plan");
  const remaining = Math.max(0, LIMITS.pro.study_plans_remaining - used - 1);
  return json({ examDate, days: entries.length, entries, plansRemaining: remaining });
}

async function handleExportPdf(request, env) {
  const gate = await proGate(request, env);
  if (gate.response) return gate.response;
  const { user } = gate;
  const used = await usageCount(env, user.userId, "pdf");
  if (used >= LIMITS.pro.pdf_exports_remaining) return json({ error: "limit_reached", detail: "Monthly PDF export allowance used up." }, 402);
  const body = await readJson(request);
  if (!body) return json({ error: "invalid_json" }, 400);
  const title = String(body.title || "Study Guide").slice(0, 200);
  const sections = Array.isArray(body.sections) ? body.sections : [];
  if (!sections.length) return json({ error: "no_sections", detail: "Give the guide sections to export." }, 400);
  const { bytes, pages } = buildPdf(title, sections);
  await recordUsage(env, user.userId, "pdf", bytes.length);
  const remaining = Math.max(0, LIMITS.pro.pdf_exports_remaining - used - 1);
  const safeName = (title.replace(/[^A-Za-z0-9 _-]/g, "").trim() || "study-guide").slice(0, 60).replace(/\s+/g, "-").toLowerCase();
  return new Response(bytes, {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `attachment; filename="${safeName || "study-guide"}.pdf"`,
      "Cache-Control": "no-store",
      "X-Pdf-Pages": String(pages),
      "X-Pdf-Bytes": String(bytes.length),
      "X-Exports-Remaining": String(remaining),
    },
  });
}

// ---- contact & events ---------------------------------------------------
async function handleContact(request, env) {
  const body = await readJson(request);
  if (!body) return json({ ok: false, error: "invalid_json" }, 400);
  const email = String(body.email || "").trim();
  const message = String(body.message || "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return json({ ok: false, error: "invalid_email" }, 400);
  if (message.length < 2) return json({ ok: false, error: "missing_message" }, 400);
  if (message.length > 8000) return json({ ok: false, error: "message_too_long" }, 400);
  if (!env.DB) return json({ ok: false, stored: false, error: "storage_unavailable" }, 503);
  await ensureSiteTables(env);
  let result;
  try {
    result = await env.DB.prepare("INSERT INTO shipsite_contact_messages (email, message) VALUES (?1, ?2)").bind(email.slice(0, 320), message).run();
  } catch {
    return json({ ok: false, stored: false, error: "storage_failed" }, 500);
  }
  const changes = Number(result?.meta?.changes ?? result?.changes ?? 0);
  if (changes !== 1) {
    return json({ ok: false, stored: false, error: "contact_not_stored" }, 500);
  }
  return json({ ok: true, stored: true });
}

async function handleEvents(request, env) {
  if (!env.DB) return json({ ok: true, stored: false }, 200);
  const body = await readJson(request);
  if (!body || !body.name) return json({ error: "invalid_json" }, 400);
  await ensureSiteTables(env);
  const sid = typeof body.sid === "string" && body.sid.trim() ? body.sid.trim().slice(0, 128) : null;
  let props = body.props && typeof body.props === "object" ? { ...body.props } : {};
  if (!sid) {
    delete props.attempt_id;
    delete props.checkout_ref;
    delete props.checkout_reference;
  }
  try {
    await env.DB.prepare("INSERT INTO shipsite_events (name, path, props, sid) VALUES (?1, ?2, ?3, ?4)")
      .bind(String(body.name).slice(0, 80), String(body.path || "/").slice(0, 300), JSON.stringify(props), sid).run();
  } catch { /* best-effort telemetry */ }
  return json({ ok: true });
}

// ---- router -------------------------------------------------------------
export async function handleApi(request, env) {
  let url;
  try { url = new URL(request.url); } catch { return null; }
  const path = url.pathname.replace(/\/+$/, "") || "/";
  if (!path.startsWith("/api/")) return null;
  const method = request.method.toUpperCase();
  try {
    if (path === "/api/pay/plan" && method === "GET") return await handlePlan(request, env);
    if (path === "/api/pay/status" && method === "GET") return await handleStatus(request, env);
    if (path === "/api/pay/checkout" && method === "GET") return await handleCheckout(request, env);
    if (path === "/api/pay/return" && method === "GET") return await handleReturn(request, env);
    if (path === "/api/pay/webhook" && method === "POST") return await handleWebhook(request, env);
    if (path === "/api/pay/portal" && method === "GET") return await handlePortal(request, env);
    if (path === "/api/pro/merge" && method === "POST") return await handleMerge(request, env);
    if (path === "/api/pro/study-plan" && method === "POST") return await handleStudyPlan(request, env);
    if (path === "/api/pro/export-pdf" && method === "POST") return await handleExportPdf(request, env);
    if ((path === "/api/contact" || path === "/api/_site/contact") && method === "POST") return await handleContact(request, env);
    if (path === "/api/_site/events" && method === "POST") return await handleEvents(request, env);
    if (path === "/api/_site/events" && method === "OPTIONS") return new Response(null, { status: 204 });
    if (path === "/api/auth/config" && method === "GET") {
      const headers = { "Cache-Control": "no-store" };
      return json({ sign_in_ready: false, unified_broker: true }, 200, headers);
    }
    if ((path === "/api/auth/google/start" && method === "GET") || (path === "/api/auth/google/callback" && method === "GET")) {
      // No direct provider is configured on this site without the broker pair.
      if (isNavigation(request)) {
        const url = new URL(request.url);
        const headers = new Headers({ "Cache-Control": "no-store", Location: `${url.origin}/?signin=unavailable` });
        return new Response(null, { status: 303, headers });
      }
      return json({ error: "google_auth_not_configured", message: "Sign-in is not available on this site yet." }, 409);
    }
    if (path === "/api/auth/me" && method === "GET") {
      const user = await readSession(request, env);
      if (!user) return json({ signedIn: false }, 401);
      const paid = await activeSubscription(env, user);
      const plan = paid ? paid.tier : "free";
      return json({
        signedIn: true,
        user: { email: user.email || null, name: user.name || null, picture: user.picture || null },
        plan,
        subscription: Boolean(paid),
        tier: plan,
        email: user.email || null,
        userId: user.userId || null,
      });
    }
    if (path === "/api/auth/logout" && (method === "GET" || method === "POST")) {
      const cookie = request.headers.get("cookie") || "";
      let token = "";
      for (const part of cookie.split(";")) {
        const idx = part.indexOf("=");
        if (idx < 0) continue;
        if (part.slice(0, idx).trim() === "shipsite_session") {
          try { token = decodeURIComponent(part.slice(idx + 1).trim()); } catch { token = part.slice(idx + 1).trim(); }
        }
      }
      if (token && env.DB) {
        try {
          const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
          const hash = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
          await env.DB.prepare("DELETE FROM shipsite_sessions WHERE token_hash = ?1").bind(hash).run();
        } catch { /* best-effort revoke */ }
      }
      const headers = new Headers({ "Cache-Control": "no-store" });
      headers.append("Set-Cookie", "shipsite_session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0");
      headers.append("Set-Cookie", "shipsite_session_hint=; Path=/; Max-Age=0; SameSite=Lax");
      const wantsJson = (request.headers.get("x-requested-with") || "").toLowerCase().includes("fetch")
        || (request.headers.get("accept") || "").includes("application/json");
      if (wantsJson) {
        headers.set("Content-Type", "application/json; charset=utf-8");
        return new Response(JSON.stringify({ ok: true, signedIn: false }), { status: 200, headers });
      }
      headers.set("Location", "/");
      return new Response(null, { status: 303, headers });
    }
    return json({ error: "not_found" }, 404);
  } catch (error) {
    try { console.warn("api_error", path, String((error && error.message) || error).slice(0, 200)); } catch { /* noop */ }
    return json({ error: "server_error" }, 500);
  }
}
