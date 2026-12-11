// DISABLED: pre-class reminders (15-min heads-up) and Telegram were removed.
// The exact-time class ring is sent by the `ring-live-class` function (cron, every minute).
// Kept as a harmless stub so any leftover caller gets a 200 instead of an error.
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

Deno.serve((req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  return new Response(JSON.stringify({ ok: true, disabled: true }), {
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
});
