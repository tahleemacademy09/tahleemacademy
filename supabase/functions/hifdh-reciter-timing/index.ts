import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// Returns Alafasy chapter audio + word-level timing for one verse.
// Sources, tried in order until one answers:
//   1. Quran Foundation Content API (QF_ENV, then the other environment) — needs QF_CLIENT_ID / QF_CLIENT_SECRET
//   2. quran.com's public CDN API (api.qurancdn.com, qdc)  — no credentials
//   3. quran.com's public v4 API (api.quran.com)           — no credentials
// The browser only receives the public audio URL and the selected verse's timing.
const RECITER = 7; // Mishary Rashid Alafasy
const QF_ENV = Deno.env.get("QF_ENV") ?? "prelive";
const CLIENT_ID = Deno.env.get("QF_CLIENT_ID");
const CLIENT_SECRET = Deno.env.get("QF_CLIENT_SECRET");
const HOSTS = {
  production: { token: "https://oauth2.quran.foundation", api: "https://apis.quran.foundation" },
  prelive: { token: "https://prelive-oauth2.quran.foundation", api: "https://apis-prelive.quran.foundation" },
} as const;
type Env = keyof typeof HOSTS;
const CORS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json", ...extra } });

type Seg = { wordIndex: number; startMs: number; endMs: number };
type Out = { audioUrl: string; verseStartMs: number; verseEndMs: number; segments: Seg[]; source: string };

const tokenCache: Partial<Record<Env, { value: string; expiresAt: number }>> = {};
async function getToken(env: Env) {
  const c = tokenCache[env];
  if (c && c.expiresAt - 60_000 > Date.now()) return c.value;
  const res = await fetch(HOSTS[env].token + "/oauth2/token", {
    method: "POST",
    headers: { Authorization: "Basic " + btoa(CLIENT_ID + ":" + CLIENT_SECRET), "Content-Type": "application/x-www-form-urlencoded" },
    body: "grant_type=client_credentials&scope=content",
  });
  if (!res.ok) throw new Error(`QF ${env} token ${res.status}`);
  const data = await res.json();
  tokenCache[env] = { value: data.access_token, expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000 };
  return tokenCache[env]!.value;
}

const fetchT = async (url: string, init: RequestInit = {}, ms = 8000) => {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try { return await fetch(url, { ...init, signal: ctrl.signal }); } finally { clearTimeout(t); }
};

// Normalises the verse row of either response shape.
function pick(audioUrl: unknown, rows: any[] | undefined, key: string, source: string): Out | null {
  if (typeof audioUrl !== "string" || !audioUrl || !Array.isArray(rows)) return null;
  const row = rows.find((t: any) => t?.verse_key === key);
  if (!row || !Array.isArray(row.segments)) return null;
  const segments: Seg[] = row.segments
    .filter((s: any) => Array.isArray(s) && s.length >= 3)
    .map((s: any) => ({ wordIndex: Number(s[0]), startMs: Number(s[1]), endMs: Number(s[2]) }))
    .filter((s: Seg) => s.wordIndex >= 1 && Number.isFinite(s.startMs));
  if (!segments.length) return null;
  const url = audioUrl.startsWith("http") ? audioUrl : "https://download.quranicaudio.com/" + audioUrl.replace(/^\/+/, "");
  return { audioUrl: url, verseStartMs: Number(row.timestamp_from), verseEndMs: Number(row.timestamp_to), segments, source };
}

async function fromQF(env: Env, surah: number, key: string): Promise<Out | null> {
  if (!CLIENT_ID || !CLIENT_SECRET) throw new Error("QF credentials not set");
  const token = await getToken(env);
  const r = await fetchT(`${HOSTS[env].api}/content/api/v4/chapter_recitations/${RECITER}/${surah}?segments=true`, {
    headers: { "x-auth-token": token, "x-client-id": CLIENT_ID, Accept: "application/json" },
  });
  if (r.status === 401) delete tokenCache[env];
  if (!r.ok) throw new Error(`QF ${env} ${r.status}`);
  const d = await r.json();
  const a = d?.audio_file ?? d?.audioFile ?? {};
  return pick(a.audio_url, a.timestamps, key, "qf-" + env);
}

async function fromQdc(surah: number, key: string): Promise<Out | null> {
  const r = await fetchT(`https://api.qurancdn.com/api/qdc/audio/reciters/${RECITER}/audio_files?chapter=${surah}&segments=true`, { headers: { Accept: "application/json" } });
  if (!r.ok) throw new Error(`qdc ${r.status}`);
  const d = await r.json();
  const f = (d?.audio_files ?? [])[0] ?? {};
  return pick(f.audio_url, f.verse_timings ?? f.timestamps, key, "qdc");
}

async function fromV4(surah: number, key: string): Promise<Out | null> {
  const r = await fetchT(`https://api.quran.com/api/v4/chapter_recitations/${RECITER}/${surah}?segments=true`, { headers: { Accept: "application/json" } });
  if (!r.ok) throw new Error(`v4 ${r.status}`);
  const d = await r.json();
  const a = d?.audio_file ?? {};
  return pick(a.audio_url, a.timestamps ?? a.verse_timings, key, "v4");
}

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
  if (req.method !== "POST") return json({ error: "POST required" }, 405);
  let surah = 0, ayah = 0;
  try { const b = await req.json(); surah = Number(b?.surah); ayah = Number(b?.ayah); } catch { /* bad body */ }
  if (!Number.isInteger(surah) || surah < 1 || surah > 114 || !Number.isInteger(ayah) || ayah < 1 || ayah > 286) {
    return json({ error: "Valid surah and ayah are required" }, 400);
  }
  const key = `${surah}:${ayah}`;
  const other: Env = QF_ENV === "production" ? "prelive" : "production";
  const attempts: Array<[string, () => Promise<Out | null>]> = [
    ["qf-" + QF_ENV, () => fromQF(QF_ENV as Env, surah, key)],
    ["qdc", () => fromQdc(surah, key)],
    ["v4", () => fromV4(surah, key)],
    ["qf-" + other, () => fromQF(other, surah, key)],
  ];
  const errors: string[] = [];
  for (const [name, run] of attempts) {
    try {
      const out = await run();
      if (out) return json({ surah, ayah, ...out }, 200, { "Cache-Control": "public, max-age=86400" });
      errors.push(`${name}: no timing for ${key}`);
    } catch (e) {
      errors.push(`${name}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
  console.error("[hifdh-reciter-timing] all sources failed", key, errors);
  return json({ error: "Word timing is not available for this verse", attempts: errors }, 502);
});
