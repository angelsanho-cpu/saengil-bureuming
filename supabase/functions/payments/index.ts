// 생일부르밍 결제·주문 API (Supabase Edge Function "payments", verify_jwt=false)
// v0.8.0: 프론트 결제는 네이버 스마트스토어로 전환 — 이 함수는 백엔드 보존용(기존 계약·복구 경로 유지 + 방어 2건).
// POST /payments { action:'create',  tier, buyerEmail }               -> { orderId, amount, orderName }  (buyerEmail 필수 · 없거나 형식 오류면 400 bad_email)
// POST /payments { action:'confirm', orderId, amount, paymentKey? }   -> { ok:true, order } | { ok:true, testMode:true, order }
//   v0.7.1: 토스 승인 거절은 { ok:false, error:'pay_failed', code, tossMessage? } (토스 message 한국어 안내 포함)
//           ALREADY_PROCESSED_PAYMENT 조회가 주문(orderId·totalAmount)과 불일치하면 409 { ok:false, error:'pay_mismatch', code, tossMessage? }
//           not_pending은 409 { error:'not_pending', status } (현재 주문 status 포함)
//   v0.8.0: 주문이 canceled여도 paymentKey가 있으면 tossPaidMatches로 조회해 status===DONE·금액 일치 시 paid로 복구한다(restored:true).
// POST /payments { action:'status',  orderId }                        -> { orderId, status, tier, amount }
// POST /payments { action:'cancel',  orderId, email }                 -> pending 주문만 canceled로 정리 { ok:true, status:'canceled' } · 이미 pending이 아니면 { ok:true, status, skipped:true }
//   v0.7.2: ?pay=fail 복귀 시 pending 주문 누적 방지.
//   v0.7.3: email 필수 — 없거나 형식이 틀리면 400 bad_email(create와 동일), 주문의 buyer_email과 불일치하면 취소하지 않는다.
//   v0.8.0: 이메일 불일치 시 403 forbidden 대신 lookup과 동일하게 404 not_found(주문·이메일 존재 여부 비노출).
// POST /payments { action:'lookup',  orderId, email }                 -> 주문 요약 (주문번호+이메일 일치 시)
// 키는 코드에 없음: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 는 Supabase가 함수 환경에 넣어 줌.
// TOSS_SECRET_KEY(시크릿)가 있으면 토스 승인 API로 승인한다. test_sk_…(테스트 키)면 orders.mode='test'·testMode:true.
// TOSS_SECRET_KEY가 비어 있으면 기본은 503 pay_unavailable — PAY_TEST_MODE=1 을 명시했을 때만 서버 테스트 모드로 돈다.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED = ["https://angelsanho-cpu.github.io", "http://localhost:8080", "http://127.0.0.1:8080"];
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const TOSS_SECRET_KEY = (Deno.env.get("TOSS_SECRET_KEY") || "").trim();
const PAY_TEST_MODE = (Deno.env.get("PAY_TEST_MODE") || "").trim() === "1"; // 키 없이 서버 테스트 모드로 돌 때만 명시
const TOSS_TEST = TOSS_SECRET_KEY.startsWith("test_sk_"); // 테스트 시크릿 키면 orders.mode='test' (결과 testMode는 주문의 mode로 판단)
const PAY_MODE: "test" | "live" = !TOSS_SECRET_KEY || TOSS_TEST ? "test" : "live";
const TOSS_TIMEOUT_MS = 8_000;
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
// 결제를 받을 수 있는 상태인가 — 시크릿 키가 있거나, PAY_TEST_MODE=1 을 명시했을 때만.
function payReady() { return !!TOSS_SECRET_KEY || PAY_TEST_MODE; }
function tossAuth() { return "Basic " + btoa(TOSS_SECRET_KEY + ":"); }
function orderName(tier: string) {
  return "생일부르밍 AI 맞춤곡 · " + (TIER_NAMES[tier] || tier);
}
function publicOrder(o: Record<string, unknown>, withDetail: boolean) {
  const base: Record<string, unknown> = { orderId: o.order_id, status: o.status, tier: o.tier, amount: o.amount, orderName: orderName(String(o.tier)), mode: o.mode };
  if (withDetail) {
    base.createdAt = o.created_at || null;
    base.paidAt = o.paid_at || null;
    base.buyerEmail = o.buyer_email || null;
  }
  return base;
}
// 토스 승인은 끝났는데 저장이 실패·지연된 주문을 paid로 마무리한다(같은 조건으로 한 번만).
// v0.7.3: 토스 승인이 이미 성공했으면 pending뿐 아니라 canceled도 paid로 올린다 — 승인 직전/도중 cancel이 먼저 들어가도 돈만 빠지고 canceled로 남지 않게.
async function markPaid(orderId: string, paymentKey: string) {
  return await sb.from("orders").update({
    status: "paid", payment_key: paymentKey, paid_at: new Date().toISOString(), updated_at: new Date().toISOString(), mode: PAY_MODE,
  }).eq("order_id", orderId).in("status", ["pending", "canceled"]).select("*").maybeSingle();
}
// ALREADY_PROCESSED_PAYMENT 응답 뒤 실제 결제 조회 — DONE + 주문번호·금액 일치일 때만 true.
async function tossPaidMatches(orderId: string, amount: number, paymentKey: string): Promise<boolean | null> {
  let res: Response;
  try {
    res = await fetch("https://api.tosspayments.com/v1/payments/" + encodeURIComponent(paymentKey), {
      method: "GET", headers: { Authorization: tossAuth() }, signal: AbortSignal.timeout(TOSS_TIMEOUT_MS),
    });
  } catch (_e) {
    return null; // 조회 실패(시간 초과·네트워크) — 호출 쪽에서 502
  }
  if (!res.ok) return false;
  let p: Record<string, unknown> | null = null;
  try { p = await res.json(); } catch (_e) { return false; }
  if (!p || p.status !== "DONE" || p.orderId !== orderId) return false;
  const paidAmount = Number(p.totalAmount ?? p.amount);
  return paidAmount === amount;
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
      // v0.6.2: 이메일 필수 — 비어 있거나 형식이 틀리면 400 bad_email (프론트 app.js의 EMAIL_RE·120자 기준과 동일)
      const buyerEmail = typeof body.buyerEmail === "string" ? body.buyerEmail.trim().toLowerCase() : "";
      if (!buyerEmail || buyerEmail.length > 120 || !EMAIL_RE.test(buyerEmail)) return json(req, { ok: false, error: "bad_email" }, 400);
      if (!payReady()) return json(req, { ok: false, error: "pay_unavailable" }, 503);
      const rl = await limited(req, "pay_create");
      if (rl) return json(req, { error: rl }, rl === "rate_limited" ? 429 : 503);
      const orderId = "sb" + rid(16);
      const ins = await sb.from("orders").insert({ order_id: orderId, tier, amount, status: "pending", buyer_email: buyerEmail, mode: PAY_MODE });
      if (ins.error) return json(req, { error: "save_failed" }, 500);
      return json(req, { orderId, amount, orderName: orderName(tier) }, 201);
    }

    if (action === "confirm") {
      const orderId = typeof body.orderId === "string" ? body.orderId : "";
      if (!ORDER_RE.test(orderId)) return json(req, { error: "not_found" }, 404);
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || !Number.isInteger(amount)) return json(req, { error: "invalid_amount" }, 400);
      if (!payReady()) return json(req, { ok: false, error: "pay_unavailable" }, 503);
      const rl = await limited(req, "pay_confirm");
      if (rl) return json(req, { error: rl }, rl === "rate_limited" ? 429 : 503);
      const r = await sb.from("orders").select("*").eq("order_id", orderId).maybeSingle();
      if (r.error) return json(req, { error: "read_failed" }, 500);
      const order = r.data;
      if (!order) return json(req, { error: "not_found" }, 404);
      if (order.status !== "pending") {
        // v0.6.2: 이미 paid인 주문은 지금 환경 키가 아니라 주문에 기록된 mode로 테스트/실결제를 가린다
        if (order.status === "paid") return json(req, { ok: true, order: publicOrder(order, false), alreadyPaid: true, testMode: order.mode === "test" }, 200);
        // v0.8.0: cancel이 먼저 canceled로 바꿨지만 토스 승인이 이미 끝난 경우 — paymentKey가 있으면 실제 결제를 조회해 DONE이면 paid로 복구한다.
        if (order.status === "canceled" && TOSS_SECRET_KEY) {
          const paymentKey = typeof body.paymentKey === "string" ? body.paymentKey.trim() : "";
          if (paymentKey && paymentKey.length <= 200 && amount === order.amount) {
            const match = await tossPaidMatches(orderId, amount, paymentKey);
            if (match === null) return json(req, { error: "pg_unreachable" }, 502);
            if (match) {
              const upd = await markPaid(orderId, paymentKey);
              if (upd.error) return json(req, { error: "save_failed" }, 500);
              if (upd.data) return json(req, { ok: true, order: publicOrder(upd.data, false), restored: true, testMode: upd.data.mode === "test" }, 200);
              const again = await sb.from("orders").select("*").eq("order_id", orderId).maybeSingle();
              if (again.data && again.data.status === "paid") return json(req, { ok: true, order: publicOrder(again.data, false), alreadyPaid: true, restored: true, testMode: again.data.mode === "test" }, 200);
              return json(req, { error: "save_failed" }, 500);
            }
          }
        }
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
            headers: { Authorization: tossAuth(), "Content-Type": "application/json" },
            body: JSON.stringify({ orderId, amount, paymentKey }),
            signal: AbortSignal.timeout(TOSS_TIMEOUT_MS),
          });
        } catch (_e) {
          // 시간 초과·네트워크 오류: 돈이 빠졌을 수 있으니 failed로 덮지 않고 그대로 둔다(재시도 시 ALREADY_PROCESSED 조회 경로)
          return json(req, { error: "pg_unreachable" }, 502);
        }
        if (!tres.ok) {
          let code = "pay_failed", msg = "";
          try {
            const tj = await tres.json();
            if (tj && typeof tj.code === "string") code = tj.code;
            if (tj && typeof tj.message === "string") msg = tj.message;
          } catch (_e) {}
          const already = code === "ALREADY_PROCESSED_PAYMENT" || /이미\s*처리/.test(msg);
          if (already) {
            // 토스 승인은 끝났는데 우리 DB 저장이 실패/지연됐던 경우 — 실제 결제를 조회해 대조 후 paid 처리
            const match = await tossPaidMatches(orderId, amount, paymentKey);
            if (match === null) return json(req, { error: "pg_unreachable" }, 502);
            if (match) {
              const upd = await markPaid(orderId, paymentKey);
              if (upd.error) return json(req, { error: "save_failed" }, 500);
              if (upd.data) return json(req, { ok: true, order: publicOrder(upd.data, false), alreadyProcessed: true, testMode: upd.data.mode === "test" }, 200);
              const again = await sb.from("orders").select("*").eq("order_id", orderId).maybeSingle();
              if (again.data && again.data.status === "paid") return json(req, { ok: true, order: publicOrder(again.data, false), alreadyPaid: true, alreadyProcessed: true, testMode: again.data.mode === "test" }, 200);
              return json(req, { error: "save_failed" }, 500);
            }
            // v0.7.1: 조회 결과가 주문과 맞지 않으면 failed로 덮지 않고 별도 코드 pay_mismatch로 돌려준다(클라이언트는 재결제를 막고 고객센터 문의 안내)
            const mismatchBody: Record<string, unknown> = { ok: false, error: "pay_mismatch", code };
            if (msg) mismatchBody.tossMessage = msg.slice(0, 200);
            return json(req, mismatchBody, 409);
          }
          await sb.from("orders").update({ status: "failed", updated_at: new Date().toISOString() }).eq("order_id", orderId).eq("status", "pending");
          // v0.7.1: 토스 한국어 안내(message)를 tossMessage로 함께 돌려준다(app.js가 우선 표시)
          const failBody: Record<string, unknown> = { ok: false, error: "pay_failed", code };
          if (msg) failBody.tossMessage = msg.slice(0, 200);
          return json(req, failBody, 400);
        }
        const upd = await markPaid(orderId, paymentKey);
        if (upd.error) return json(req, { error: "save_failed" }, 500);
        if (!upd.data) {
          const again = await sb.from("orders").select("*").eq("order_id", orderId).maybeSingle();
          if (again.data && again.data.status === "paid") return json(req, { ok: true, order: publicOrder(again.data, false), alreadyPaid: true, testMode: again.data.mode === "test" }, 200);
          return json(req, { error: "save_failed" }, 500);
        }
        return json(req, { ok: true, order: publicOrder(upd.data, false), testMode: upd.data.mode === "test" }, 200);
      }

      // 서버 테스트 모드: TOSS_SECRET_KEY가 없고 PAY_TEST_MODE=1 을 명시했을 때만 도달 — 결제 키만 테스트 값으로 남긴다
      const upd = await markPaid(orderId, "test_" + rid(24));
      if (upd.error) return json(req, { error: "save_failed" }, 500);
      if (!upd.data) {
        const again = await sb.from("orders").select("*").eq("order_id", orderId).maybeSingle();
        if (again.data && again.data.status === "paid") return json(req, { ok: true, testMode: true, order: publicOrder(again.data, false), alreadyPaid: true }, 200);
        return json(req, { error: "save_failed" }, 500);
      }
      return json(req, { ok: true, testMode: true, order: publicOrder(upd.data, false) }, 200);
    }

    if (action === "cancel") {
      // v0.7.2: 사용자 취소·실패로 돌아온 pending 주문을 canceled로 정리한다. pending일 때만 바꾸고 그 밖의 상태는 그대로 둔다(멱등).
      // v0.7.3: email은 필수 — create와 같은 검증(비었거나 형식 오류면 400 bad_email).
      // v0.8.0: 이메일 불일치는 lookup과 동일하게 404 not_found(주문·이메일 존재 여부를 노출하지 않는다).
      const orderId = typeof body.orderId === "string" ? body.orderId.trim() : "";
      if (!ORDER_RE.test(orderId)) return json(req, { error: "not_found" }, 404);
      const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
      if (!email || email.length > 120 || !EMAIL_RE.test(email)) return json(req, { error: "bad_email" }, 400);
      const rl = await limited(req, "pay_cancel");
      if (rl) return json(req, { error: rl }, rl === "rate_limited" ? 429 : 503);
      const r = await sb.from("orders").select("*").eq("order_id", orderId).maybeSingle();
      if (r.error) return json(req, { error: "read_failed" }, 500);
      const order = r.data;
      if (!order) return json(req, { error: "not_found" }, 404);
      if (String(order.buyer_email || "").trim().toLowerCase() !== email) return json(req, { error: "not_found" }, 404);
      if (order.status !== "pending") return json(req, { ok: true, status: order.status, skipped: true }, 200);
      const upd = await sb.from("orders").update({ status: "canceled", updated_at: new Date().toISOString() }).eq("order_id", orderId).eq("status", "pending").select("*").maybeSingle();
      if (upd.error) return json(req, { error: "save_failed" }, 500);
      if (!upd.data) {
        const again = await sb.from("orders").select("status").eq("order_id", orderId).maybeSingle();
        if (again.data) return json(req, { ok: true, status: again.data.status, skipped: true }, 200);
        return json(req, { error: "save_failed" }, 500);
      }
      return json(req, { ok: true, status: "canceled" }, 200);
    }

    if (action === "status") {
      const orderId = typeof body.orderId === "string" ? body.orderId : "";
      if (!ORDER_RE.test(orderId)) return json(req, { error: "not_found" }, 404);
      const rl = await limited(req, "pay_status");
      if (rl) return json(req, { error: rl }, rl === "rate_limited" ? 429 : 503);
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
