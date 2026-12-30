import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { MessageCircle, X, Send, Headset, CheckCircle2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type ChatMessage = { role: "visitor" | "academy"; text: string };
const wa = "https://wa.me/2348168184730?text=" + encodeURIComponent("As-salamu alaykum. I have an enquiry about Tahleem Academy.");
const field = "w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30";

const VisitorChat = () => {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: "academy", text: "As-salamu alaykum! Welcome to Tahleem Academy. How can we help you today?" },
  ]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState("");
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages, open]);

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const message = draft.trim();
    if (!message || sending || sent) return;
    if (!name.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError("Please enter your name and a valid email so our team can reply.");
      return;
    }
    setSending(true);
    setError("");
    const { error: failed } = await (supabase as any).from("contact_messages").insert({
      name: name.trim(), email: email.trim(), subject: "Website chat enquiry",
      message, created_at: new Date().toISOString(),
    });
    setSending(false);
    if (failed) { setError("Your message could not be sent. Please try again or contact us on WhatsApp."); return; }
    setMessages(prev => [...prev, { role: "visitor", text: message }, { role: "academy", text: "Jazakum Allahu khayran. Your enquiry has been sent to our team. We will get back to you by email." }]);
    setDraft("");
    setSent(true);
  };

  return (
    <div className="fixed bottom-4 right-3 z-[240] flex flex-col items-end gap-2">
      {open && (
        <section aria-label="Tahleem Academy chat" className="flex h-[min( min(620px,calc(100dvh-110px)),560px)] w-[min(360px,calc(100vw-24px))] flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-2xl">
          <header className="flex items-center gap-3 bg-primary px-4 py-3 text-primary-foreground">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15"><Headset className="h-5 w-5" /></div>
            <div className="min-w-0 flex-1"><p className="text-sm font-semibold">Tahleem Academy</p><p className="text-[11px] opacity-80">Enquiries and support</p></div>
            <button aria-label="Close chat" onClick={() => setOpen(false)} className="rounded-full p-2 hover:bg-white/10"><X className="h-4 w-4" /></button>
          </header>
          <div className="flex-1 space-y-3 overflow-y-auto bg-muted/30 p-3">
            <div className="mx-auto mb-2 w-fit rounded-full bg-background px-3 py-1 text-[10px] text-muted-foreground shadow-sm">Start a conversation</div>
            {messages.map((item, i) => (
              <div key={i} className={`flex ${item.role === "visitor" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[85%] rounded-2xl px-3 py-2 text-sm leading-6 shadow-sm ${item.role === "visitor" ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm border border-border bg-background text-foreground"}`}>{item.text}</div>
              </div>
            ))}
            {sent && <div className="flex items-center justify-center gap-1 text-xs text-green-700"><CheckCircle2 className="h-3.5 w-3.5" /> Enquiry received</div>}
            <div ref={endRef} />
          </div>
          <form onSubmit={sendMessage} className="space-y-2 border-t border-border bg-background p-3">
            {!sent && <div className="grid grid-cols-2 gap-2">
              <input className={field} placeholder="Your name" aria-label="Your name" maxLength={100} value={name} onChange={e => setName(e.target.value)} />
              <input className={field} type="email" placeholder="Email for reply" aria-label="Email for reply" value={email} onChange={e => setEmail(e.target.value)} />
            </div>}
            {!sent && <div className="flex items-end gap-2">
              <textarea className={field + " min-h-[44px] max-h-28 flex-1 resize-y"} rows={1} placeholder="Write your message…" aria-label="Write your message" maxLength={2000} value={draft} onChange={e => setDraft(e.target.value)} />
              <button type="submit" disabled={sending || !draft.trim()} aria-label="Send message" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground disabled:opacity-50">{sending ? <span className="text-xs">…</span> : <Send className="h-4 w-4" />}</button>
            </div>}
            {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
            {sent && <a href={wa} target="_blank" rel="noreferrer" className="block text-center text-xs font-medium text-primary underline">Continue on WhatsApp</a>}
          </form>
        </section>
      )}
      <button onClick={() => setOpen(v => !v)} aria-label={open ? "Close chat" : "Chat with Tahleem Academy"} aria-expanded={open}
        className="flex h-12 w-12 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg transition-transform hover:scale-105">
        {open ? <X className="h-5 w-5" /> : <MessageCircle className="h-5 w-5" />}
      </button>
    </div>
  );
};

export default VisitorChat;
