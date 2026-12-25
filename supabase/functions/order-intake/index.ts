// 생일부르밍 스마트스토어 주문 접수 API (Supabase Edge Function "order-intake", verify_jwt=false) — v1.1.0
//
// POST /order-intake
//   { code:'SB-1224-7K3Q', cardId, shortId? (v1.1.1: ?c= 8자, cards 에 있어야 함), tier:'light'|'standard'|'premium', extraYear?, song, mood?, to, call?, from?,
//     birth?, msg?, channel?, email?, keep?, ref? }
//   -> 201 { ok:true, orderCode, status:'pending', progress:'received' }
//   -> 200 { ok:true, orderCode, status, progress, updated:true }  (같은 주문코드·같은 카드로 다시 보낸 경우)
//   -> 409 { ok:false, error:'conflict' }   (같은 주문코드인데 다른 카드)
//   -> 409 { ok:false, error:'locked' }     (v1.1.1: 결제 확인·제작이 시작된 주문은 앱에서 덮어쓰지 않음)
//   -> 400 { ok:false, error:'bad_short' }  (v1.1.1: shortId 형식이 틀렸거나 없는·만료된 카드)
//   -> 503 { ok:false, error:'not_migrated' } (v1.1.0 SQL 마이그레이션 전 — 앱은 메모의 주문코드로 계속 진행)
//
// GET /order-intake?code=SB-…&card=<카드ID>
//   -> 200 { ok:true, orderCode, status, progress, tier, amount, song, createdAt, updatedAt, paidAt }
//   -> 404 { ok:false, error:'not_found' }  (주문코드+카드ID 가 둘 다 맞아야 보여준다)
//
// 금액은 클라이언트 값을 믿지 않고 서버 표(tier + extraYear)로 다시 계산한다.
// 키는 코드에 없음: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 는 Supabase가 함수 환경에 넣어 준다.
// orders 테이블은 RLS 로 anon 접근이 막혀 있고, 이 함수(서비스 롤)만 읽고 쓴다.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED = ["https://angelsanho-cpu.github.io", "http://localhost:8080", "http://127.0.0.1:8080"];
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });

const PRICES: Record<string, number> = { light: 2900, standard: 4900, premium: 9900 };
const EXTRA_YEAR_PRICE = 2900;
const SONGS = ["universal", "buddy", "lover", "friend", "parents", "helium", "acoustic", "musicbox"];
const MOODS = ["cafe", "kpop", "piano"];
const CODE_RE = /^SB-(0[1-9]|1[0-2])(0[1-9]|[12][0-9]|3[01])-[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;
const CARD_RE = /^[A-Za-z0-9]{6,16}$/;
const SHORT_RE = /^[A-Za-z0-9]{8}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const BODY_MAX = 8_192;

function cors(req: Request) {
  const o = req.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": ALLOWED.includes(o) ? o : ALLOWED[0],
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "content-type, apikey, authorization, x-client-info",
    "Vary": "Origin",
  };
}
function json(req: Request, body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { ...cors(req), "Content-Type": "application/json", "Cache-Control": "no-store" } });
}
async function sha256(s: string) {
  const h = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, "0")).join("");
}
function clientIp(req: Request) {
  const xf = req.headers.get("x-forwarded-for") || "";
  return (req.headers.get("cf-connecting-ip") || xf.split(",")[0] || "unknown").trim();
}
async function limited(req: Request, scope: string) {
  const rl = await sb.rpc("rate_check", { p_ip: await sha256("saengil:" + scope + ":" + clientIp(req)) });
  if (rl.error) return "rate_check_failed";
  return rl.data === "ok" ? "" : "rate_limited";
}
function txt(v: unknown, max: number) {
  const s = typeof v === "string" ? v.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "").trim() : "";
  return s.slice(0, max);
}
// 사연은 줄바꿈(최대 3줄)을 살려 저장한다
function msgText(v: unknown) {
  if (typeof v !== "string") return "";
  const lines = v.replace(/\r\n?/g, "\n").replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "").trim().split("\n").slice(0, 4);
  return lines.join("\n").slice(0, 180);
}
function isMissingColumn(err: { message?: string; code?: string } | null) {
  if (!err) return false;
  const m = String(err.message || "");
  return err.code === "42703" || err.code === "PGRST204" || /column|schema cache|does not exist/i.test(m);
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
  const url = new URL(req.url);
  try {
    if (req.method === "GET") {
      const code = (url.searchParams.get("code") || "").trim().toUpperCase();
      const card = (url.searchParams.get("card") || "").trim();
      if (!CODE_RE.test(code) || !CARD_RE.test(card)) return json(req, { ok: false, error: "bad_request" }, 400);
      const lim = await limited(req, "order_get");
      if (lim) return json(req, { ok: false, error: lim }, lim === "rate_limited" ? 429 : 503);
      const r = await sb.from("orders")
        .select("order_id, order_code, card_id, status, progress, tier, amount, song, created_at, updated_at, paid_at")
        .eq("order_id", code).eq("card_id", card).maybeSingle();
      if (r.error) {
        if (isMissingColumn(r.error)) return json(req, { ok: false, error: "not_migrated" }, 503);
        return json(req, { ok: false, error: "read_failed" }, 500);
      }
      if (!r.data) return json(req, { ok: false, error: "not_found" }, 404);
      return json(req, {
        ok: true,
        orderCode: r.data.order_code || r.data.order_id,
        status: r.data.status,
        progress: r.data.progress || "received",
        tier: r.data.tier,
        amount: r.data.amount,
        song: r.data.song || null,
        createdAt: r.data.created_at,
        updatedAt: r.data.updated_at,
        paidAt: r.data.paid_at || null,
      });
    }

    if (req.method !== "POST") return json(req, { ok: false, error: "method" }, 405);
    const len = Number(req.headers.get("content-length") || 0);
    if (len > BODY_MAX) return json(req, { ok: false, error: "too_large" }, 413);
    const raw = await req.text();
    if (raw.length > BODY_MAX) return json(req, { ok: false, error: "too_large" }, 413);
    let body: Record<string, unknown>;
    try { body = JSON.parse(raw || "{}"); } catch (_e) { return json(req, { ok: false, error: "bad_request" }, 400); }
    if (!body || typeof body !== "object") return json(req, { ok: false, error: "bad_request" }, 400);

    const code = txt(body.code, 20).toUpperCase();
    const cardId = txt(body.cardId, 16);
    if (!CODE_RE.test(code) || !CARD_RE.test(cardId)) return json(req, { ok: false, error: "bad_request" }, 400);

    const tier = txt(body.tier, 12);
    if (!PRICES[tier]) return json(req, { ok: false, error: "bad_tier" }, 400);
    const extraYear = tier !== "premium" && body.extraYear === true;
    const amount = PRICES[tier] + (extraYear ? EXTRA_YEAR_PRICE : 0); // 금액은 서버가 다시 계산한다

    const song = txt(body.song, 20) || "universal";
    if (!SONGS.includes(song)) return json(req, { ok: false, error: "bad_song" }, 400);
    const mood = txt(body.mood, 12);
    if (mood && !MOODS.includes(mood)) return json(req, { ok: false, error: "bad_mood" }, 400);

    const to = txt(body.to, 12);
    if (!to) return json(req, { ok: false, error: "bad_to" }, 400);
    const email = txt(body.email, 120).toLowerCase();
    if (email && !EMAIL_RE.test(email)) return json(req, { ok: false, error: "bad_email" }, 400);

    const lim = await limited(req, "order_intake");
    if (lim) return json(req, { ok: false, error: lim }, lim === "rate_limited" ? 429 : 503);

    // v1.1.1: 짧은 링크 id 를 함께 받아, 실제로 있는(만료 전) 카드인지 서버에서 확인한다
    const shortId = txt(body.shortId, 8);
    if (shortId) {
      if (!SHORT_RE.test(shortId)) return json(req, { ok: false, error: "bad_short" }, 400);
      const cr = await sb.from("cards").select("id, expires_at").eq("id", shortId).maybeSingle();
      if (cr.error) return json(req, { ok: false, error: "read_failed" }, 500);
      if (!cr.data || new Date(cr.data.expires_at) < new Date()) return json(req, { ok: false, error: "bad_short" }, 400);
    }

    const now = new Date().toISOString();
    const fields: Record<string, unknown> = {
      tier,
      amount,
      buyer_email: email || null,
      card_id: cardId,
      order_code: code,
      source: "smartstore",
      song,
      mood: mood || null,
      recipient_name: to,
      call_name: txt(body.call, 16) || null,
      sender_name: txt(body.from, 12) || null,
      birth_md: txt(body.birth, 10) || null,
      message: msgText(body.msg) || null,
      deliver_channel: txt(body.channel, 20) || null,
      keep_label: txt(body.keep, 40) || null,
      ref: txt(body.ref, 16) || null,
      extra_year: extraYear,
      ...(shortId ? { short_id: shortId } : {}),
      updated_at: now,
    };

    const cur = await sb.from("orders").select("order_id, card_id, status, progress").eq("order_id", code).maybeSingle();
    if (cur.error) {
      if (isMissingColumn(cur.error)) return json(req, { ok: false, error: "not_migrated" }, 503);
      return json(req, { ok: false, error: "read_failed" }, 500);
    }
    if (cur.data) {
      if (cur.data.card_id && cur.data.card_id !== cardId) return json(req, { ok: false, error: "conflict" }, 409);
      // v1.1.1: 결제 확인(paid) 뒤나 제작 단계로 넘어간 주문은 앱에서 덮어쓰지 않는다
      if (cur.data.status === "paid" || (cur.data.progress && cur.data.progress !== "received")) {
        return json(req, { ok: false, error: "locked", orderCode: code, status: cur.data.status, progress: cur.data.progress }, 409);
      }
      const upd = await sb.from("orders").update(fields).eq("order_id", code).eq("status", cur.data.status);
      if (upd.error) return json(req, { ok: false, error: "save_failed" }, 500);
      return json(req, { ok: true, orderCode: code, status: cur.data.status, progress: cur.data.progress || "received", updated: true }, 200);
    }

    const ins = await sb.from("orders").insert({
      order_id: code,
      status: "pending",
      progress: "received",
      mode: "live",
      created_at: now,
      ...fields,
    });
    if (ins.error) {
      if (isMissingColumn(ins.error)) return json(req, { ok: false, error: "not_migrated" }, 503);
      if (ins.error.code === "23505") {
        // 동시에 두 번 들어온 경우: 같은 카드면 성공으로 돌려준다
        const again = await sb.from("orders").select("card_id, status, progress").eq("order_id", code).maybeSingle();
        if (again.data && again.data.card_id === cardId) {
          return json(req, { ok: true, orderCode: code, status: again.data.status, progress: again.data.progress || "received", updated: true }, 200);
        }
        return json(req, { ok: false, error: "conflict" }, 409);
      }
      return json(req, { ok: false, error: "save_failed" }, 500);
    }
    return json(req, { ok: true, orderCode: code, status: "pending", progress: "received" }, 201);
  } catch (_e) {
    return json(req, { ok: false, error: "bad_request" }, 400);
  }
});
