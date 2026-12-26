// 생일부르밍 짧은 링크 카드 API (Supabase Edge Function "cards", verify_jwt=false)
// POST   /cards                 { payload, photo? (data:image/webp|jpeg;base64,...) } -> { id, deleteToken }
// GET    /cards?c=XXXXXXXX      -> { payload, photoUrl? (1시간 서명 URL), songUrl? (v1.1.0: 유료 맞춤곡 1시간 서명 URL),
//                                   expiresAt? (v1.1.2: 카드 보관 만료일 ISO), tier? (v1.1.2: 이 카드에 연결된 주문의 티어 light|standard|premium — MP3 다운로드 프리미엄 게이트용) }
// PATCH  /cards?c=XXXXXXXX&t=…  { payload, photo?, removePhoto? } -> { id, updated: true }  (v1.1.1: 같은 링크 그대로 내용만 고침)
// DELETE /cards?c=XXXXXXXX&t=…  -> { deleted: true }  · 409 { error:'has_order' } (맞춤곡이 붙었거나 주문이 걸린 카드는 지우지 않음)
// v1.1.0: cards.song_url(마이그레이션 20261224_v110)이 있으면 songUrl 로 내려준다.
//   song_url 이 card-songs 버킷 안의 경로면 1시간 서명 URL로 바꾸고, 이미 https URL이면 supabase 호스트만 그대로 통과시킨다.
//   컬럼이 아직 없으면(마이그레이션 전) 예전 select로 자동 폴백한다.
// 키는 코드에 없음: SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY 는 Supabase가 함수 환경에 넣어 줌.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const ALLOWED = ["https://angelsanho-cpu.github.io", "http://localhost:8080", "http://127.0.0.1:8080"];
const sb = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, { auth: { persistSession: false } });
const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
const ID_RE = /^[A-Za-z0-9]{8}$/;
const LIMITS: Record<string, number> = { id: 16, to: 12, call: 16, from: 12, msg: 200, song: 20, theme: 20, birth: 10, photoStyle: 20, tag: 20, d: 8 };
const SONG_BUCKET = "card-songs";
const STORAGE_HOST = "https://mxeximgvzodeconahsyr.supabase.co/storage/v1/object/";

// cards.song_url 해석: 버킷 안 경로 → 1시간 서명 URL, https URL은 우리 storage 호스트만 허용
async function resolveSongUrl(v: unknown): Promise<string | null> {
  if (typeof v !== "string") return null;
  const s = v.trim();
  if (!s) return null;
  if (/^https:\/\//i.test(s)) {
    if (!s.startsWith(STORAGE_HOST)) return null;
    return s;
  }
  if (!/^[A-Za-z0-9][A-Za-z0-9._\-/]{0,199}$/.test(s) || s.includes("..")) return null;
  const sg = await sb.storage.from(SONG_BUCKET).createSignedUrl(s, 3600);
  return sg.data?.signedUrl || null;
}

function cors(req: Request) {
  const o = req.headers.get("origin") || "";
  return {
    "Access-Control-Allow-Origin": ALLOWED.includes(o) ? o : ALLOWED[0],
    "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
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
function cleanPayload(p: Record<string, unknown>) {
  const out: Record<string, unknown> = { v: 1 };
  for (const k of Object.keys(LIMITS)) {
    const v = p[k];
    if (typeof v !== "string" || !v) continue;
    out[k] = v.replace(/[\u0000-\u0009\u000b-\u001f\u007f]/g, "").slice(0, LIMITS[k]);
  }
  if (!out.to) throw new Error("to required");
  return out;
}
// 요청한 쪽 IP는 원본을 저장하지 않고 해시만 쓴다 (횟수 제한용, 2일 뒤 삭제)
function clientIp(req: Request) {
  const xf = req.headers.get("x-forwarded-for") || "";
  return (req.headers.get("cf-connecting-ip") || xf.split(",")[0] || "unknown").trim();
}
const PHOTO_MAX = 300 * 1024; // 고해상도 WebP(720~1080px) 한 장
const BODY_MAX = 450_000;
// 만료된 카드 정리: 사진은 Storage API로 지우고 행 삭제 (요청 때마다 조금씩)
async function purgeSome() {
  const r = await sb.from("cards").select("id, photo_path").lt("expires_at", new Date().toISOString()).limit(20);
  if (!r.data || !r.data.length) return;
  const paths = r.data.map((x) => x.photo_path).filter(Boolean) as string[];
  if (paths.length) await sb.storage.from("card-photos").remove(paths);
  await sb.from("cards").delete().in("id", r.data.map((x) => x.id));
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(req) });
  const url = new URL(req.url);
  try {
    if (req.method === "POST") {
      const len = Number(req.headers.get("content-length") || 0);
      if (len > BODY_MAX) return json(req, { error: "too_large" }, 413);
      const rl = await sb.rpc("rate_check", { p_ip: await sha256("saengil:" + clientIp(req)) });
      if (rl.error) return json(req, { error: "rate_check_failed" }, 503);
      if (rl.data !== "ok") return json(req, { error: "rate_limited", scope: rl.data }, 429);
      const raw = await req.text();
      if (raw.length > BODY_MAX) return json(req, { error: "too_large" }, 413);
      const body = JSON.parse(raw);
      const payload = cleanPayload(body.payload || {});
      const id = rid(8);
      const deleteToken = rid(24);
      let photo_path: string | null = null;
      if (typeof body.photo === "string" && body.photo) {
        const m = /^data:(image\/(webp|jpeg));base64,([A-Za-z0-9+/=]+)$/.exec(body.photo);
        if (!m) return json(req, { error: "bad_photo" }, 400);
        const bytes = Uint8Array.from(atob(m[3]), (c) => c.charCodeAt(0));
        if (bytes.length > PHOTO_MAX) return json(req, { error: "photo_too_large" }, 413);
        photo_path = id + (m[2] === "webp" ? ".webp" : ".jpg");
        const up = await sb.storage.from("card-photos").upload(photo_path, bytes, { contentType: m[1], upsert: false });
        if (up.error) return json(req, { error: "upload_failed" }, 500);
      }
      const ins = await sb.from("cards").insert({ id, payload, photo_path, delete_token_hash: await sha256(deleteToken) });
      if (ins.error) {
        if (photo_path) await sb.storage.from("card-photos").remove([photo_path]);
        return json(req, { error: "save_failed" }, 500);
      }
      purgeSome().catch(() => {});
      return json(req, { id, deleteToken }, 201);
    }
    const c = url.searchParams.get("c") || "";
    if (!ID_RE.test(c)) return json(req, { error: "bad_id" }, 400);
    if (req.method === "GET") {
      // v1.1.0: song_url 컬럼이 생기기 전에도 동작하도록 컬럼 에러면 예전 select로 폴백
      let r = await sb.from("cards").select("payload, photo_path, expires_at, song_url").eq("id", c).maybeSingle();
      if (r.error && /song_url/i.test(r.error.message || "")) {
        r = await sb.from("cards").select("payload, photo_path, expires_at").eq("id", c).maybeSingle();
      }
      if (r.error) return json(req, { error: "read_failed" }, 500);
      if (!r.data || new Date(r.data.expires_at) < new Date()) return json(req, { error: "not_found" }, 404);
      let photoUrl: string | null = null;
      if (r.data.photo_path) {
        const s = await sb.storage.from("card-photos").createSignedUrl(r.data.photo_path, 3600);
        photoUrl = s.data?.signedUrl || null;
      }
      const songUrl = await resolveSongUrl((r.data as Record<string, unknown>).song_url);
      // v1.1.2: 받는 화면의 만료일 표시와 MP3 다운로드(프리미엄 전용) 게이트 — 주문(orders.short_id = ?c=)에서 티어를 찾는다.
      //   orders 컬럼·테이블이 없거나 없음이면 tier 는 null 로 내려가고 앱은 MP3 링크를 숨긴다(안전 기본값).
      let tier: string | null = null;
      try {
        const od = await sb.from("orders").select("tier").eq("short_id", c).order("created_at", { ascending: false }).limit(1);
        const row = !od.error && od.data && od.data.length ? od.data[0] : null;
        if (row && typeof row.tier === "string") tier = row.tier;
      } catch (_e) {}
      return json(req, { payload: r.data.payload, photoUrl, songUrl, expiresAt: r.data.expires_at || null, tier });
    }
    if (req.method === "PATCH") {
      // v1.1.1: 수정할 때 새 카드를 만들고 옛 카드를 지우지 않고, 같은 id 의 내용만 바꾼다 → 보낸 링크·맞춤곡·주문 연결이 그대로 남는다
      const len = Number(req.headers.get("content-length") || 0);
      if (len > BODY_MAX) return json(req, { error: "too_large" }, 413);
      const rl = await sb.rpc("rate_check", { p_ip: await sha256("saengil:" + clientIp(req)) });
      if (rl.error) return json(req, { error: "rate_check_failed" }, 503);
      if (rl.data !== "ok") return json(req, { error: "rate_limited", scope: rl.data }, 429);
      const t = url.searchParams.get("t") || "";
      const r = await sb.from("cards").select("photo_path, delete_token_hash, expires_at").eq("id", c).maybeSingle();
      if (!r.data || new Date(r.data.expires_at) < new Date()) return json(req, { error: "not_found" }, 404);
      if (r.data.delete_token_hash !== (await sha256(t))) return json(req, { error: "forbidden" }, 403);
      const raw = await req.text();
      if (raw.length > BODY_MAX) return json(req, { error: "too_large" }, 413);
      const body = JSON.parse(raw);
      const payload = cleanPayload(body.payload || {});
      let photo_path: string | null = r.data.photo_path || null;
      if (typeof body.photo === "string" && body.photo) {
        const m = /^data:(image\/(webp|jpeg));base64,([A-Za-z0-9+/=]+)$/.exec(body.photo);
        if (!m) return json(req, { error: "bad_photo" }, 400);
        const bytes = Uint8Array.from(atob(m[3]), (ch) => ch.charCodeAt(0));
        if (bytes.length > PHOTO_MAX) return json(req, { error: "photo_too_large" }, 413);
        const next = c + (m[2] === "webp" ? ".webp" : ".jpg");
        const up = await sb.storage.from("card-photos").upload(next, bytes, { contentType: m[1], upsert: true });
        if (up.error) return json(req, { error: "upload_failed" }, 500);
        if (photo_path && photo_path !== next) await sb.storage.from("card-photos").remove([photo_path]);
        photo_path = next;
      } else if (body.removePhoto === true && photo_path) {
        await sb.storage.from("card-photos").remove([photo_path]);
        photo_path = null;
      }
      const upd = await sb.from("cards").update({ payload, photo_path }).eq("id", c);
      if (upd.error) return json(req, { error: "save_failed" }, 500);
      return json(req, { id: c, updated: true });
    }
    if (req.method === "DELETE") {
      const t = url.searchParams.get("t") || "";
      let r = await sb.from("cards").select("photo_path, delete_token_hash, song_url").eq("id", c).maybeSingle();
      if (r.error && /song_url/i.test(r.error.message || "")) {
        r = await sb.from("cards").select("photo_path, delete_token_hash").eq("id", c).maybeSingle();
      }
      if (!r.data || r.data.delete_token_hash !== (await sha256(t))) return json(req, { error: "forbidden" }, 403);
      // v1.1.1: 맞춤곡이 붙었거나 주문이 걸린 카드는 지우지 않는다(결제한 곡이 사라지는 사고 방지)
      if ((r.data as Record<string, unknown>).song_url) return json(req, { error: "has_order" }, 409);
      const od = await sb.from("orders").select("order_id").eq("short_id", c).limit(1);
      if (!od.error && od.data && od.data.length) return json(req, { error: "has_order" }, 409);
      if (r.data.photo_path) await sb.storage.from("card-photos").remove([r.data.photo_path]);
      await sb.from("cards").delete().eq("id", c);
      return json(req, { deleted: true });
    }
    return json(req, { error: "method" }, 405);
  } catch (_e) {
    return json(req, { error: "bad_request" }, 400);
  }
});
