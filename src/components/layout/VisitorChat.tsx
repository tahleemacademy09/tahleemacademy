import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { MessageCircle, X, Send, Headset, UserRound, Phone } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type ChatMessage = { role: "visitor" | "academy"; text: string };
const wa = "https://wa.me/2348168184730?text=" + encodeURIComponent("As-salamu alaykum. I have an enquiry about Tahleem Academy.");
const field = "w-full min-w-0 rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30";

const VisitorChat = () => {
  const { pathname } = useLocation();
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([
    { role: "academy", text: "As-salamu alaykum! Welcome to Tahleem Academy. How can we help you today?" },
  ]);
  const [name, setName] = useState("");
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [escalationPending, setEscalationPending] = useState(false);
  const [enquirySent, setEnquirySent] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => { setOpen(false); }, [pathname]);
  useEffect(() => { endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages, open, escalationPending]);

  const validContact = () => !!name.trim();

  const forwardToAdmin = async (conversation: ChatMessage[], contactName = name) => {
    if (!contactName.trim()) {
      setEscalationPending(true);
      setError("Please enter your name so our admin knows who to respond to.");
      return false;
    }
    const transcript = conversation.map(m => `${m.role === "visitor" ? "Visitor" : "Tahleem Assistant"}: ${m.text}`).join("\n\n");
    const { error: failed } = await (supabase as any).from("contact_messages").insert({
      name: contactName.trim(),
      email: null,
      subject: "Website chat — admin follow-up requested",
      message: transcript,
      created_at: new Date().toISOString(),
    });
    if (failed) {
      setError("We couldn't forward this to the admin. Please try again or use WhatsApp.");
      return false;
    }
    setEscalationPending(false);
    setEnquirySent(true);
    setError("");
    setMessages(prev => [...prev, { role: "academy", text: "I'm the Tahleem Assistant. Your conversation has been forwarded to our admin team. An admin will get back to you shortly, in shaa Allah." }]);
    return true;
  };

  const requestAdmin = async () => {
    if (sending || enquirySent) return;
    setError("");
    let contactName = name.trim();
    if (!contactName) {
      const enteredName = window.prompt("What is your name? Our admin will use it to identify your enquiry.");
      if (!enteredName?.trim()) return;
      contactName = enteredName.trim();
      setName(contactName);
    }
    setEscalationPending(true);
    if (validContact()) {
      setSending(true);
      await forwardToAdmin(messages, contactName);
      setSending(false);
    } else {
      setMessages(prev => [...prev, { role: "academy", text: "I'm the Tahleem Assistant. I can pass this conversation to our admin team. Please enter your name below so the admin can get back to you shortly." }]);
    }
  };

  const sendMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    const message = draft.trim();
    if (!message || sending || enquirySent) return;
    let contactName = name.trim();
    if (!contactName) {
      const enteredName = window.prompt("Before sending your message, what is your name?");
      if (!enteredName?.trim()) return;
      contactName = enteredName.trim();
      setName(contactName);
    }
    setError("");
    const nextMessages: ChatMessage[] = [...messages, { role: "visitor", text: message }];
    setMessages(nextMessages);
    setDraft("");
    setSending(true);

    if (escalationPending) {
      const ok = await forwardToAdmin(nextMessages, contactName);
      if (!ok) setMessages(nextMessages);
      setSending(false);
      return;
    }

    try {
      // Keep the request lightweight as conversations grow. The latest six
      // messages are enough context for a public enquiry and reduce latency.
      const history = nextMessages.slice(-6).map(m => ({
        role: m.role === "visitor" ? "user" : "assistant",
        content: m.text,
      }));
      const { data, error: aiError } = await supabase.functions.invoke("tahleem-ai", {
        body: { action: "public_chat", messages: history },
      });
      if (aiError) throw aiError;
      const reply = typeof data?.reply === "string" ? data.reply : "I couldn't confidently answer that. Would you like me to pass your question to our admin team?";
      const assistantMessage: ChatMessage = { role: "academy", text: reply };
      const updated = [...nextMessages, assistantMessage];
      setMessages(updated);
      if (data?.escalate === true) {
        setEscalationPending(true);
        if (validContact()) {
          const ok = await forwardToAdmin(updated, contactName);
          if (!ok) setMessages(updated);
        } else {
          setMessages([...updated, { role: "academy", text: "Please enter your name below so our admin can follow up shortly." }]);
        }
      }
    } catch (err) {
      console.error("Tahleem public chat error:", err);
      setMessages(prev => [...prev, { role: "academy", text: "I couldn't get a reliable answer just now. You can ask our admin to follow up using the button below, or contact us on WhatsApp." }]);
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="fixed bottom-4 right-3 z-[240] flex flex-col items-end gap-2">
      {open && (
        <section aria-label="Tahleem Academy chat" className="flex h-[min(560px,calc(100dvh-110px))] w-[min(360px,calc(100vw-24px))] flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-2xl">
          <header className="flex items-center gap-3 bg-primary px-4 py-3 text-primary-foreground">
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/15"><Headset className="h-5 w-5" /></div>
            <div className="min-w-0 flex-1"><p className="text-sm font-semibold">Tahleem Academy</p><p className="text-[11px] opacity-80">How can we help you?</p></div>
            <button type="button" aria-label="Talk to an admin" title="Talk to an admin" onClick={requestAdmin} disabled={sending} className="rounded-full p-2 hover:bg-white/10 disabled:opacity-50"><UserRound className="h-4 w-4" /></button>
          <a href={wa} target="_blank" rel="noreferrer" aria-label="WhatsApp" title="WhatsApp" className="rounded-full p-2 hover:bg-white/10"><Phone className="h-4 w-4" /></a>
          <button aria-label="Close chat" onClick={() => setOpen(false)} className="rounded-full p-2 hover:bg-white/10"><X className="h-4 w-4" /></button>
          </header>
          <div className="flex-1 space-y-3 overflow-y-auto bg-muted/30 p-3">
            <div className="mx-auto mb-2 w-fit rounded-full bg-background px-3 py-1 text-[10px] text-muted-foreground shadow-sm">Tahleem Academy enquiries</div>
            {messages.map((item, i) => (
              <div key={i} className={`flex ${item.role === "visitor" ? "justify-end" : "justify-start"}`}>
                <div className={`max-w-[88%] rounded-2xl px-3 py-2 text-sm leading-6 shadow-sm ${item.role === "visitor" ? "rounded-br-sm bg-primary text-primary-foreground" : "rounded-bl-sm border border-border bg-background text-foreground"}`}>{item.text}</div>
              </div>
            ))}
            {messages.length === 1 && !sending && !enquirySent && (
              <div className="space-y-2">
                <p className="px-1 text-xs font-medium text-muted-foreground">You might like to ask:</p>
                <div className="flex flex-wrap gap-2">
                  {[
                    "What courses do you offer?",
                    "What are the fees?",
                    "How do I register?",
                    "Which level is right for me?",
                  ].map(question => (
                    <button
                      key={question}
                      type="button"
                      onClick={() => setDraft(question)}
                      className="rounded-full border border-primary/25 bg-background px-3 py-2 text-left text-xs text-foreground transition-colors hover:bg-primary/5"
                    >
                      {question}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {sending && <div className="w-fit rounded-2xl rounded-bl-sm border border-border bg-background px-3 py-2 text-xs text-muted-foreground">Typing…</div>}
            <div ref={endRef} />
          </div>
          <form onSubmit={sendMessage} className="space-y-2 border-t border-border bg-background p-3">
            {!enquirySent && <div className="flex items-end gap-2">
              <textarea className={field + " min-h-[44px] max-h-28 flex-1 resize-y"} rows={1} placeholder="Write your message…" aria-label="Write your message" maxLength={2000} value={draft} onChange={e => setDraft(e.target.value)} />
              <button type="submit" disabled={sending || !draft.trim()} aria-label="Send message" className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-primary text-primary-foreground disabled:opacity-50">{sending ? <span className="text-xs">…</span> : <Send className="h-4 w-4" />}</button>
            </div>}
            {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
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
