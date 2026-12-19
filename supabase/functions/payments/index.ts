// 생일부르밍 결제·주문 API (Supabase Edge Function "payments", verify_jwt=false)
// POST /payments { action:'create',  tier, buyerEmail? }               -> { orderId, amount, orderName }
// POST /payments { action:'confirm', orderId, amount, paymentKey? }    -> { ok:true, order } | { ok:true, testMode:true, order }
// POST /payments { action:'status',  orderId }                         -> { orderId, status, tier, amount }
// POST /payments { action:'lookup',  orderId, email }                  -> 주문 요약 (주문번호+이메일 일치 시)
// 키는 코드에 없음: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 는 Supabase가 함수 환경에 넣어 줌.
// TOSS_SECRET_KEY(시크릿)가 있으면 토스 승인 API로 실제 승인, 없으면 서버 검증·상태 전이만 하는 테스트 모드.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED = ["https://angelsanho-cpu.github.io", "http://localhost:8080", "http://127.0.0.1:8080"];
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const TOSS_SECRET_KEY = (Deno.env.get("TOSS_SECRET_KEY") || "").trim();
const TOSS_TEST = TOSS_SECRET_KEY.startsWith("test_sk_"); // 테스트 시크릿 키면 응답에 testMode:true
const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const PRICES: Record<string, number> = { light: 2900, standard: 4900, premium: 9900 };
const TIER_NAMES: Record<string, string> = { light: "라이트", standard: "스탠다드", premium: "프리미엄" };
const ORDER_RE = /^sb[A-Za-z0-9]{16}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BODY_MAX = 8_192;

function cors(req: Request) {
  const o = req.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": ALLOWED.includes(o) ? o : ALLOWED[0],
    "Access-Control-Allow-Methods": "POST,OPTIONS",
    "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info",
    "Vary": "Origin",
  };
}
function json(req: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors(req), "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
function rid(n: number) {
  // 62로 나눌 때 치우침이 없도록 248 이상은 버림
  let s = "";
  while (s.length < n) {
    const a = new Uint8Array(n * 2); crypto.getRandomValues(a);
    for (const b of a) { if (b < 248 && s.length < n) s += ABC[b % 62]; }
  }
  return s;
}
async function sha256(s: string) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, "0")).join("");
}
// 요청한 쪽 IP는 원본을 저장하지 않고 해시만 쓴다 (횟수 제한용, 2일 뒤 삭제)
function clientIp(req: Request) {
  const xf = req.headers.get("x-forwarded-for") || "";
  return (req.headers.get("cf-connecting-ip") || xf.split(",")[0] || "unknown").trim();
}
async function limited(req: Request, scope: string) {
  const rl = await sb.rpc("rate_check", { p_ip: await sha256("saengil:" + scope + ":" + clientIp(req)) });
  if (rl.error) return "rate_check_failed";
  return rl.data === "ok" ? "" : "rate_limited";
}
function orderName(tier: string) {
  return "생일부르밍 AI 맞춤곡 · " + (TIER_NAMES[tier] || tier);
}
function publicOrder(o: Record<string, unknown>, withDetail: boolean) {
  const base: Record<string, unknown> = { orderId: o.order_id, status: o.status, tier: o.tier, amount: o.amount, orderName: orderName(String(o.tier)) };
  if (withDetail) {
    base.createdAt = o.created_at || null;
    base.paidAt = o.paid_at || null;
    base.buyerEmail = o.buyer_email || null;
  }
  return base;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
  if (req.method !== "POST") return json(req, { error: "method" }, 405);
  try {
    const len = Number(req.headers.get("content-length") || 0);
    if (len > BODY_MAX) return json(req, { error: "too_large" }, 413);
    const raw = await req.text();
    if (raw.length > BODY_MAX) return json(req, { error: "too_large" }, 413);
    let body: Record<string, unknown>;
    try { body = JSON.parse(raw || "{}"); } catch (_e) { return json(req, { error: "bad_request" }, 400); }
    if (!body || typeof body !== "object") return json(req, { error: "bad_request" }, 400);
    const action = body.action;

    if (action === "create") {
      const tier = typeof body.tier === "string" ? body.tier : "";
      const amount = PRICES[tier];
      if (!amount) return json(req, { error: "bad_tier" }, 400);
      let buyerEmail: string | null = null;
      if (body.buyerEmail != null && String(body.buyerEmail).trim() !== "") {
        const e = String(body.buyerEmail).trim().toLowerCase();
        if (e.length > 120 || !EMAIL_RE.test(e)) return json(req, { error: "bad_email" }, 400);
        buyerEmail = e;
      }
      const rl = await limited(req, "pay_create");
      if (rl) return json(req, { error: rl }, rl === "rate_limited" ? 429 : 503);
      const orderId = "sb" + rid(16);
      const ins = await sb.from("orders").insert({ order_id: orderId, tier, amount, status: "pending", buyer_email: buyerEmail });
      if (ins.error) return json(req, { error: "save_failed" }, 500);
      return json(req, { orderId, amount, orderName: orderName(tier) }, 201);
    }

    if (action === "confirm") {
      const orderId = typeof body.orderId === "string" ? body.orderId : "";
      if (!ORDER_RE.test(orderId)) return json(req, { error: "not_found" }, 404);
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || !Number.isInteger(amount)) return json(req, { error: "invalid_amount" }, 400);
      const r = await sb.from("orders").select("*").eq("order_id", orderId).maybeSingle();
      if (r.error) return json(req, { error: "read_failed" }, 500);
      const order = r.data;
      if (!order) return json(req, { error: "not_found" }, 404);
      if (order.status !== "pending") {
        if (order.status === "paid") return json(req, { ok: true, order: publicOrder(order, false), alreadyPaid: true }, 200);
        return json(req, { error: "not_pending", status: order.status }, 409);
      }
      if (amount !== order.amount) return json(req, { error: "invalid_amount" }, 400);

      if (TOSS_SECRET_KEY) {
        const paymentKey = typeof body.paymentKey === "string" ? body.paymentKey.trim() : "";
        if (!paymentKey || paymentKey.length > 200) return json(req, { error: "missing_payment_key" }, 400);
        let tres: Response;
        try {
          tres = await fetch("https://api.tosspayments.com/v1/payments/confirm", {
            method: "POST",
            headers: { Authorization: "Basic " + btoa(TOSS_SECRET_KEY + ":"), "Content-Type": "application/json" },
            body: JSON.stringify({ orderId, amount, paymentKey }),
          });
        } catch (_e) {
          return json(req, { error: "pg_unreachable" }, 502);
        }
        if (!tres.ok) {
          let code = "pay_failed";
          try { const tj = await tres.json(); if (tj && typeof tj.code === "string") code = tj.code; } catch (_e) {}
          await sb.from("orders").update({ status: "failed", updated_at: new Date().toISOString() }).eq("order_id", orderId).eq("status", "pending");
          return json(req, { ok: false, error: "pay_failed", code }, 400);
        }
        const upd = await sb.from("orders").update({ status: "paid", payment_key: paymentKey, paid_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("order_id", orderId).eq("status", "pending").select("*").maybeSingle();
        if (upd.error) return json(req, { error: "save_failed" }, 500);
        if (!upd.data) {
          const again = await sb.from("orders").select("*").eq("order_id", orderId).maybeSingle();
          if (again.data && again.data.status === "paid") return json(req, { ok: true, order: publicOrder(again.data, false), alreadyPaid: true, testMode: TOSS_TEST }, 200);
          return json(req, { error: "save_failed" }, 500);
        }
        return json(req, { ok: true, order: publicOrder(upd.data, false), testMode: TOSS_TEST }, 200);
      }

      // 테스트 모드: TOSS_SECRET_KEY 미설정 — 서버 검증·상태 전이는 동일하게 수행하고 결제 키만 테스트 값으로 남긴다
      const upd = await sb.from("orders").update({ status: "paid", payment_key: "test_" + rid(24), paid_at: new Date().toISOString(), updated_at: new Date().toISOString() }).eq("order_id", orderId).eq("status", "pending").select("*").maybeSingle();
      if (upd.error) return json(req, { error: "save_failed" }, 500);
      if (!upd.data) {
        const again = await sb.from("orders").select("*").eq("order_id", orderId).maybeSingle();
        if (again.data && again.data.status === "paid") return json(req, { ok: true, testMode: true, order: publicOrder(again.data, false), alreadyPaid: true }, 200);
        return json(req, { error: "save_failed" }, 500);
      }
      return json(req, { ok: true, testMode: true, order: publicOrder(upd.data, false) }, 200);
    }

    if (action === "status") {
      const orderId = typeof body.orderId === "string" ? body.orderId : "";
      if (!ORDER_RE.test(orderId)) return json(req, { error: "not_found" }, 404);
      const r = await sb.from("orders").select("order_id, status, tier, amount").eq("order_id", orderId).maybeSingle();
      if (r.error) return json(req, { error: "read_failed" }, 500);
      if (!r.data) return json(req, { error: "not_found" }, 404);
      return json(req, { orderId: r.data.order_id, status: r.data.status, tier: r.data.tier, amount: r.data.amount }, 200);
    }

    if (action === "lookup") {
      const orderId = typeof body.orderId === "string" ? body.orderId.trim() : "";
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      if (!ORDER_RE.test(orderId) || !email || email.length > 120) return json(req, { error: "not_found" }, 404);
      const rl = await limited(req, "pay_lookup");
      if (rl) return json(req, { error: rl }, rl === "rate_limited" ? 429 : 503);
      const r = await sb.from("orders").select("*").eq("order_id", orderId).maybeSingle();
      if (r.error) return json(req, { error: "read_failed" }, 500);
      const o = r.data;
      if (!o || !o.buyer_email || String(o.buyer_email).toLowerCase() !== email) return json(req, { error: "not_found" }, 404);
      return json(req, { order: publicOrder(o, true) }, 200);
    }

    return json(req, { error: "bad_action" }, 400);
  } catch (_e) {
    return json(req, { error: "bad_request" }, 400);
  }
});
