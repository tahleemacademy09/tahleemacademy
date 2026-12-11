import "jsr:@supabase/functions-js/edge-runtime.d.ts";

// Returns Quran Foundation chapter audio and word-level timing for one verse.
// QF credentials remain server-side; the browser receives only the public audio URL
// and the selected verse's timing segments.
const QF_ENV = Deno.env.get("QF_ENV") ?? "prelive";
const TOKEN_HOST = QF_ENV === "production" ? "https://oauth2.quran.foundation" : "https://prelive-oauth2.quran.foundation";
const API_HOST = QF_ENV === "production" ? "https://apis.quran.foundation" : "https://apis-prelive.quran.foundation";
const CLIENT_ID = Deno.env.get("QF_CLIENT_ID");
const CLIENT_SECRET = Deno.env.get("QF_CLIENT_SECRET");
const CORS: Record<string,string> = {
  "Access-Control-Allow-Origin":"*",
  "Access-Control-Allow-Headers":"authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods":"POST, OPTIONS",
};
let tokenCache: {value:string; expiresAt:number} | null = null;
async function getToken() {
  if (tokenCache && tokenCache.expiresAt - 60_000 > Date.now()) return tokenCache.value;
  if (!CLIENT_ID || !CLIENT_SECRET) throw new Error("Quran Foundation credentials are not configured");
  const res = await fetch(TOKEN_HOST + "/oauth2/token", {
    method:"POST",
    headers:{Authorization:"Basic " + btoa(CLIENT_ID + ":" + CLIENT_SECRET), "Content-Type":"application/x-www-form-urlencoded"},
    body:"grant_type=client_credentials&scope=content",
  });
  if (!res.ok) throw new Error("Quran Foundation token request failed: " + res.status);
  const data = await res.json();
  tokenCache = {value:data.access_token, expiresAt:Date.now() + (data.expires_in ?? 3600) * 1000};
  return tokenCache.value;
}
Deno.serve(async (req:Request) => {
  if (req.method === "OPTIONS") return new Response(null,{headers:CORS});
  try {
    if (req.method !== "POST") return new Response(JSON.stringify({error:"POST required"}),{status:405,headers:{...CORS,"Content-Type":"application/json"}});
    const body = await req.json();
    const surah = Number(body?.surah), ayah = Number(body?.ayah);
    if (!Number.isInteger(surah) || surah < 1 || surah > 114 || !Number.isInteger(ayah) || ayah < 1 || ayah > 286) {
      return new Response(JSON.stringify({error:"Valid surah and ayah are required"}),{status:400,headers:{...CORS,"Content-Type":"application/json"}});
    }
    const accessToken = await getToken();
    const upstream = await fetch(API_HOST + "/content/api/v4/chapter_recitations/7/" + surah + "?segments=true", {
      headers:{"x-auth-token":accessToken,"x-client-id":CLIENT_ID!,"Accept":"application/json"},
    });
    if (!upstream.ok) {
      if (upstream.status === 401) tokenCache = null;
      const detail = await upstream.text().catch(()=>"");
      return new Response(JSON.stringify({error:"Quran Foundation audio timing request failed",status:upstream.status,detail}),{status:502,headers:{...CORS,"Content-Type":"application/json"}});
    }
    const data = await upstream.json();
    const audio = data?.audio_file ?? data?.audioFile ?? {};
    const row = (audio.timestamps ?? []).find((t:any)=>t.verse_key === surah + ":" + ayah);
    if (!audio.audio_url || !row || !Array.isArray(row.segments)) {
      return new Response(JSON.stringify({error:"Word timing is not available for this verse and reciter"}),{status:404,headers:{...CORS,"Content-Type":"application/json"}});
    }
    return new Response(JSON.stringify({
      surah, ayah, audioUrl:audio.audio_url,
      verseStartMs:row.timestamp_from, verseEndMs:row.timestamp_to,
      segments:row.segments.filter((s:any)=>Array.isArray(s)&&s.length===3).map((s:any)=>({wordIndex:Number(s[0]),startMs:Number(s[1]),endMs:Number(s[2])})),
    }),{headers:{...CORS,"Content-Type":"application/json","Cache-Control":"public, max-age=86400"}});
  } catch (error) {
    console.error("[hifdh-reciter-timing]",error);
    return new Response(JSON.stringify({error:error instanceof Error?error.message:String(error)}),{status:500,headers:{...CORS,"Content-Type":"application/json"}});
  }
});