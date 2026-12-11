// DISABLED: Telegram was removed from Tahleem Academy.
// This stub replaces the old bot poller (account linking via /start <code>).
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve((req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  return new Response(JSON.stringify({ ok: false, disabled: true, reason: "telegram_removed" }), {
    status: 410,
    headers: { ...cors, "Content-Type": "application/json" },
  });
});
