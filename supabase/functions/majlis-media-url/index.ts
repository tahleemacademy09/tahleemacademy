// Private Al-Majlis media access through Cloudflare R2.
// POST { action: "upload-url", channelId, path, contentType, size }
// POST { action: "read-url", channelId, path, expiresIn? }
// POST { action: "delete", channelId, path }
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { AwsClient } from "https://esm.sh/aws4fetch@1.0.20";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...cors, "Content-Type": "application/json" } });
const env = (k: string) => (Deno.env.get(k) || "").trim();
const MAX_BYTES = 60 * 1024 * 1024;
const allowed = new Set([
  "image/jpeg", "image/png", "image/webp", "image/gif",
  "video/mp4", "video/webm", "audio/webm", "audio/mp4",
  "audio/ogg", "audio/mpeg", "application/pdf",
  "text/plain", "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
]);
const validPath = (p: unknown) =>
  typeof p === "string" && p.startsWith("majlis/") && p.length < 420 &&
  !p.includes("..") && /^[\w\-./]+$/.test(p) && p.split("/").length === 5;

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Method not allowed" }, 405);
  try {
    const auth = req.headers.get("Authorization");
    if (!auth) return json({ error: "Sign in required" }, 401);
    const body = await req.json();
    const { action, channelId, path } = body || {};
    if (!channelId || !validPath(path)) return json({ error: "Invalid channel or media path" }, 400);

    const url = env("SUPABASE_URL");
    const anon = env("SUPABASE_ANON_KEY");
    const userClient = createClient(url, anon, { global: { headers: { Authorization: auth } } });
    const { data: { user }, error: authErr } = await userClient.auth.getUser();
    if (authErr || !user) return json({ error: "Invalid session" }, 401);

    const segments = path.split("/");
    if (segments[0] !== "majlis" || segments[1] !== channelId) return json({ error: "Path/channel mismatch" }, 400);

    const service = createClient(url, env("SUPABASE_SERVICE_ROLE_KEY"));
    const { data: roles } = await service.from("user_roles").select("role").eq("user_id", user.id);
    const privileged = (roles || []).some((r: any) => r.role === "admin" || r.role === "teacher");
    const { data: channel } = await userClient.from("chat_channels").select("type").eq("id", channelId).maybeSingle();
    const { data: membership, error: memberErr } = await userClient
      .from("chat_members").select("user_id").eq("channel_id", channelId).eq("user_id", user.id).maybeSingle();
    const staffCanAccessGroup = privileged && channel?.type !== "dm" && channel?.type !== "direct";
    if ((memberErr || !membership) && !staffCanAccessGroup) return json({ error: "You are not a member of this conversation" }, 403);

    const endpoint = env("R2_ENDPOINT") || (env("R2_ACCOUNT_ID") ? `https://${env("R2_ACCOUNT_ID")}.r2.cloudflarestorage.com` : "");
    const access = env("R2_ACCESS_KEY") || env("R2_ACCESS_KEY_ID");
    const secret = env("R2_SECRET_KEY") || env("R2_SECRET_ACCESS_KEY");
    const bucket = env("R2_BUCKET") || env("R2_BUCKET_NAME") || "tahleem-recordings";
    if (!endpoint || !access || !secret) return json({ error: "Cloudflare R2 is not configured on this project" }, 503);
    const client = new AwsClient({ accessKeyId: access, secretAccessKey: secret, service: "s3", region: "auto" });
    const objectUrl = `${endpoint.replace(/\/+$/, "")}/${bucket}/${encodeURI(path)}`;

    if (action === "upload-url") {
      const contentType = String(body.contentType || "application/octet-stream").toLowerCase();
      const size = Number(body.size || 0);
      if (!allowed.has(contentType)) return json({ error: "This file type is not allowed" }, 415);
      if (!Number.isFinite(size) || size < 1 || size > MAX_BYTES) return json({ error: "File exceeds the 60 MB limit" }, 413);
      if (segments[2] !== user.id) return json({ error: "Uploads must belong to the signed-in user" }, 403);
      const signed = await client.sign(new Request(objectUrl + "?X-Amz-Expires=600", {
        method: "PUT", headers: { "Content-Type": contentType },
      }), { aws: { signQuery: true } });
      return json({ uploadUrl: signed.url, method: "PUT", headers: { "Content-Type": contentType }, path, expiresIn: 600 });
    }

    if (action === "read-url") {
      const ttl = Math.min(Math.max(Number(body.expiresIn) || 3600, 60), 86400);
      const signed = await client.sign(new Request(objectUrl + `?X-Amz-Expires=${ttl}`), { aws: { signQuery: true } });
      return json({ url: signed.url, expiresIn: ttl });
    }

    if (action === "delete") {
      if (segments[2] !== user.id && !privileged) return json({ error: "Not authorized to delete this media" }, 403);
      const deleted = await client.fetch(objectUrl, { method: "DELETE" });
      if (!deleted.ok && deleted.status !== 404) throw new Error(`R2 delete failed: ${deleted.status}`);
      return json({ success: true });
    }

    return json({ error: "Unknown action" }, 400);
  } catch (error: any) {
    console.error("[majlis-media-url]", error?.message || error);
    return json({ error: error?.message || "Media operation failed" }, 500);
  }
});
