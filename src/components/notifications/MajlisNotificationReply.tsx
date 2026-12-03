import { useState } from "react";
import { Send } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

export default function MajlisNotificationReply({ messageId, onSent }: { messageId: string; onSent?: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const body = text.trim();
    if (!body || busy) return;
    setBusy(true); setError("");
    try {
      const { data: original, error: lookupError } = await supabase
        .from("chat_messages").select("channel_id,class_level_id").eq("id", messageId).maybeSingle();
      if (lookupError || !original?.channel_id || !original.class_level_id) throw new Error("This message is no longer available. Open Al-Majlis to reply.");
      const { data: auth } = await supabase.auth.getUser();
      if (!auth.user) throw new Error("Please sign in again.");
      const { error: sendError } = await supabase.from("chat_messages").insert({
        user_id: auth.user.id, channel_id: original.channel_id,
        class_level_id: original.class_level_id, content_type: "text", text: body,
      });
      if (sendError) throw sendError;
      setText(""); onSent?.();
    } catch (err: any) {
      setError(err?.message || "Could not send reply.");
    } finally { setBusy(false); }
  };
  return <form onClick={e => e.stopPropagation()} onSubmit={send} className="mt-2 flex flex-wrap items-center gap-2">
    <input value={text} onChange={e => setText(e.target.value)} placeholder="Reply to this message…"
      aria-label="Reply to Al-Majlis notification"
      className="h-9 min-w-0 flex-1 rounded-full border border-border bg-background px-3 text-xs outline-none focus:ring-2 focus:ring-primary/30"/>
    <button type="submit" disabled={!text.trim() || busy} aria-label="Send reply"
      className="flex h-9 w-9 items-center justify-center rounded-full bg-primary text-primary-foreground disabled:opacity-40">
      <Send size={14}/>
    </button>
    {error && <span className="w-full text-[10px] text-destructive">{error}</span>}
  </form>;
}
