/*
  supabase/functions/musabaqah-livekit-token/index.ts
  Generates a LiveKit JWT for the musabaqah competition rooms (room musabaqah-{room_code}).
  POST body: { room_code: string }

  Who may publish (enforced here, not only hidden in the app):
    admin / teacher / assigned judge -> camera and microphone
    the contestant on stage          -> camera and microphone
    a contestant the judge allowed   -> microphone only
    everyone else                    -> listen and watch only
  Any room that is not a general_musabaqah event keeps the old behaviour.
*/

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const reply = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json" } });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return reply({ error: "Not authenticated" }, 401);

    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const anon = Deno.env.get("SUPABASE_ANON_KEY")!;
    const service = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const lkKey = Deno.env.get("LIVEKIT_API_KEY");
    const lkSecret = Deno.env.get("LIVEKIT_API_SECRET");
    const lkUrl = Deno.env.get("LIVEKIT_URL");
    if (!lkKey || !lkSecret || !lkUrl) return reply({ error: "LiveKit not configured" }, 500);

    const supabase = createClient(supabaseUrl, anon, { global: { headers: { Authorization: authHeader } } });
    const serviceClient = createClient(supabaseUrl, service);

    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError || !user) return reply({ error: "Invalid token" }, 401);

    const { room_code } = await req.json();
    if (!room_code) return reply({ error: "room_code required" }, 400);

    const [{ data: roles }, { data: profile }] = await Promise.all([
      serviceClient.from("user_roles").select("role").eq("user_id", user.id),
      serviceClient.from("profiles").select("full_name").eq("user_id", user.id).single(),
    ]);
    const userRoles = roles?.map((r: any) => r.role) || [];
    const isPrivileged = userRoles.includes("admin") || userRoles.includes("teacher");
    const participantName = profile?.full_name || user.email || "Anonymous";

    let canPublish = true;
    let micOnly = false;
    let isJudge = isPrivileged;
    if (!isPrivileged) {
      const { data: gmEvent } = await serviceClient
        .from("general_musabaqah_events")
        .select("id, current_participant_id")
        .eq("room_code", room_code.toUpperCase())
        .maybeSingle();
      if (gmEvent) {
        const [{ data: judge }, { data: mine }, { data: mic }] = await Promise.all([
          serviceClient.from("general_musabaqah_judges").select("id").eq("event_id", gmEvent.id).eq("user_id", user.id).maybeSingle(),
          serviceClient.from("general_musabaqah_participants").select("id").eq("event_id", gmEvent.id).eq("user_id", user.id).maybeSingle(),
          serviceClient.from("general_musabaqah_mics").select("status").eq("event_id", gmEvent.id).eq("user_id", user.id).maybeSingle(),
        ]);
        isJudge = !!judge;
        const onStage = !!mine && mine.id === gmEvent.current_participant_id;
        micOnly = !isJudge && !onStage && mic?.status === "allowed";
        canPublish = isJudge || onStage || micOnly;
      }
    }

    const roomName = `musabaqah-${room_code.toUpperCase()}`;

    // Build JWT. UTF-8 encode first: btoa() throws on Arabic names.
    const enc = new TextEncoder();
    const b64urlBytes = (bytes: Uint8Array) => {
      let binary = "";
      for (const b of bytes) binary += String.fromCharCode(b);
      return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    };
    const b64urlStr = (str: string) => b64urlBytes(enc.encode(str));

    const now = Math.floor(Date.now() / 1000);
    const claims: any = {
      iss: lkKey,
      sub: user.id,
      nbf: now,
      exp: now + 28800,
      jti: `${user.id}-musabaqah-${now}-${Math.random().toString(36).slice(2, 9)}`,
      name: participantName,
      video: {
        roomJoin: true,
        room: roomName,
        canPublish,
        ...(micOnly ? { canPublishSources: ["microphone"] } : {}),
        canSubscribe: true,
        canPublishData: true,
      },
      metadata: JSON.stringify({ role: isJudge ? "judge" : "participant", user_id: user.id, name: participantName }),
    };
    if (isPrivileged) {
      claims.video.roomAdmin = true;
      claims.video.roomRecord = true;
    }

    const sigInput = `${b64urlStr(JSON.stringify({ alg: "HS256", typ: "JWT" }))}.${b64urlStr(JSON.stringify(claims))}`;
    const key = await crypto.subtle.importKey("raw", enc.encode(lkSecret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    const sig = await crypto.subtle.sign("HMAC", key, enc.encode(sigInput));
    const token = `${sigInput}.${b64urlBytes(new Uint8Array(sig))}`;

    return reply({ token, url: lkUrl, room: roomName, role: isJudge ? "judge" : "participant", participant_name: participantName });
  } catch (err: unknown) {
    return reply({ error: err instanceof Error ? err.message : "Unknown error" }, 500);
  }
});
