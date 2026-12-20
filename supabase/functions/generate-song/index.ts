// 생일부르밍 생성형 음악 API (Supabase Edge Function "generate-song", verify_jwt=false) — v0.8.0 스텁/인터페이스
// 역할: 결제·주문이 확인된 맞춤곡을 생성형 음악 API로 만들어 카드에 연결하는 진입점.
// 현재(v0.8.0):
//   - MUSIC_API_KEY 가 없으면 503 { ok:false, error:'music_not_configured' }
//   - 키가 있어도 제공자 호출부(requestProvider)가 아직 연결되지 않았으면 501 { ok:false, error:'provider_not_wired' }
//   → 키를 넣고 requestProvider 안의 TODO(제공자 요청·응답 매핑)만 채우면 바로 동작하도록 검증·금액 계산·응답 모양을 미리 고정해 둔다.
// 키·엔드포인트는 Supabase 시크릿에만 둔다(저장소에 절대 커밋하지 않음):
//   MUSIC_API_KEY     생성형 음악 API 키 (필수)
//   MUSIC_API_URL     제공자 엔드포인트 (선택)
//   MUSIC_MODEL       모델 이름 (선택)
//   MUSIC_TIMEOUT_MS  제공자 요청 타임아웃 ms (기본 120000)
//
// POST /generate-song
//   요청 { orderId, tier:'light'|'standard'|'premium', song:'lover'|'friend'|'parents'|'helium',
//          name, callName?, msg, extraYear?:boolean }
//   200  { ok:true, jobId, status:'queued', orderId, tier, song, amount, addon1y }
//   400  { ok:false, error:'bad_request' | 'bad_tier' | 'bad_song' | 'bad_name' | 'bad_msg' }
//   413  { ok:false, error:'too_large' }
//   405  { error:'method' }
//   501  { ok:false, error:'provider_not_wired' }
//   503  { ok:false, error:'music_not_configured' }
//   502  { ok:false, error:'provider_unreachable' | 'provider_failed' }
//
// 생성 후 흐름(문서 docs/backend-plan.md 6번 참고):
//   queued → provider 요청 → 오디오 저장(비공개 버킷) → card.song_url 갱신 → status 'done'
//   실패 시 orders.status='failed' 및 환불 안내(스마트스토어 결제는 주문 취소·환불 절차 안내).
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const ALLOWED = ["https://angelsanho-cpu.github.io", "http://localhost:8080", "http://127.0.0.1:8080"];
const PRICES: Record<string, number> = { light: 2900, standard: 4900, premium: 9900 };
const EXTRA_YEAR_PRICE = 2900;
const SONGS = ["lover", "friend", "parents", "helium"];
const BODY_MAX = 8_192;
const MUSIC_API_KEY = (Deno.env.get("MUSIC_API_KEY") || "").trim();
const MUSIC_API_URL = (Deno.env.get("MUSIC_API_URL") || "").trim();
const MUSIC_MODEL = (Deno.env.get("MUSIC_MODEL") || "").trim();
const MUSIC_TIMEOUT_MS = Math.max(5_000, Number(Deno.env.get("MUSIC_TIMEOUT_MS") || 120_000));
const ABC = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";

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
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...cors(req), "Content-Type": "application/json", "Cache-Control": "no-store" },
  });
}
function rid(n: number) {
  let s = "";
  while (s.length < n) {
    const a = new Uint8Array(n * 2); crypto.getRandomValues(a);
    for (const b of a) { if (b < 248 && s.length < n) s += ABC[b % 62]; }
  }
  return s;
}

type SongInput = {
  orderId: string;
  tier: string;
  song: string;
  name: string;
  callName: string;
  msg: string;
  extraYear: boolean;
  amount: number;
  addon1y: boolean;
};
type ProviderResult = { audioUrl?: string; audioBase64?: string; durationSec?: number };

// 생성형 음악 API 제공자 어댑터 — [키 등록 후 채울 곳]
// MUSIC_API_KEY·MUSIC_API_URL·MUSIC_MODEL 은 Supabase 시크릿에서만 읽는다.
// 제공자 응답을 { audioUrl } 또는 { audioBase64, durationSec } 로 매핑해 돌려주면 된다.
async function requestProvider(_input: SongInput): Promise<ProviderResult> {
  if (!MUSIC_API_URL) throw new Error("provider_not_wired");
  // TODO(v0.8.x): 제공자 규격에 맞춰 아래 한 곳만 채우면 된다.
  // const res = await fetch(MUSIC_API_URL, {
  //   method: "POST",
  //   headers: { Authorization: "Bearer " + MUSIC_API_KEY, "Content-Type": "application/json" },
  //   body: JSON.stringify({ model: MUSIC_MODEL, prompt: buildPrompt(_input), durationSec: 45 }),
  //   signal: AbortSignal.timeout(MUSIC_TIMEOUT_MS),
  // });
  // if (!res.ok) throw new Error("provider_failed");
  // const data = await res.json();
  // return { audioUrl: data.audioUrl, audioBase64: data.audioBase64, durationSec: data.durationSec };
  throw new Error("provider_not_wired");
}

function buildPrompt(input: SongInput) {
  return [
    "한국어 생일 축하 노래 (약 45초, 48kHz 스테레오)",
    "분위기: " + input.song,
    "받는 사람: " + input.callName,
    "사연: " + input.msg,
    "요청: 받는 사람 이름을 첫 소절과 후렴에 부르고, 사연을 자연스러운 가사로 녹여 주세요.",
  ].join("\n");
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
    try { body = JSON.parse(raw || "{}"); } catch (_e) { return json(req, { ok: false, error: "bad_request" }, 400); }
    if (!body || typeof body !== "object") return json(req, { ok: false, error: "bad_request" }, 400);

    const orderId = typeof body.orderId === "string" ? body.orderId.trim() : "";
    if (!/^[A-Za-z0-9_-]{6,64}$/.test(orderId)) return json(req, { ok: false, error: "bad_request" }, 400);

    const tier = typeof body.tier === "string" ? body.tier : "";
    if (!PRICES[tier]) return json(req, { ok: false, error: "bad_tier" }, 400);

    const song = typeof body.song === "string" ? body.song : "";
    if (!SONGS.includes(song)) return json(req, { ok: false, error: "bad_song" }, 400);

    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name || name.length > 12) return json(req, { ok: false, error: "bad_name" }, 400);

    const callName = typeof body.callName === "string" ? body.callName.trim().slice(0, 16) : name;
    const msgRaw = typeof body.msg === "string" ? body.msg.replace(/\r\n?/g, "\n").trim() : "";
    if (!msgRaw || msgRaw.length > 180 || msgRaw.split("\n").length > 3) return json(req, { ok: false, error: "bad_msg" }, 400);

    // 금액은 클라이언트 값을 믿지 않고 서버 표로 다시 계산한다. (프리미엄은 영구 보관 기본 포함 → 1년 연장 없음)
    const extraYear = body.extraYear === true;
    const addon1y = extraYear && tier !== "premium";
    const amount = PRICES[tier] + (addon1y ? EXTRA_YEAR_PRICE : 0);

    if (!MUSIC_API_KEY) return json(req, { ok: false, error: "music_not_configured" }, 503);

    const input: SongInput = { orderId, tier, song, name, callName, msg: msgRaw, extraYear, amount, addon1y };
    const jobId = "gs" + rid(14);
    try {
      const result = await requestProvider(input);
      // TODO(v0.8.x): result.audioUrl/audioBase64 → 비공개 버킷 저장 → cards.song_url 갱신 → orders.status 'done'
      return json(req, { ok: true, jobId, status: "queued", orderId, tier, song, amount, addon1y, hasAudio: !!(result.audioUrl || result.audioBase64) }, 200);
    } catch (e) {
      const code = e instanceof Error ? e.message : "provider_failed";
      if (code === "provider_not_wired") return json(req, { ok: false, error: "provider_not_wired" }, 501);
      if (code === "provider_failed") return json(req, { ok: false, error: "provider_failed" }, 502);
      return json(req, { ok: false, error: "provider_unreachable" }, 502);
    }
  } catch (_e) {
    return json(req, { ok: false, error: "bad_request" }, 400);
  }
});
