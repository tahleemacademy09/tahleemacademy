import { useEffect, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { MessageCircle, X, ArrowUpRight, ArrowLeft } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

const topics = [
  { q: "Courses", a: "Qur'an and Hifdh, Arabic, writing and Islamic studies.", to: "/courses" },
  { q: "Fees", a: "Monthly and term fees for every level.", to: "/pricing" },
  { q: "Register", a: "Create an account to begin your placement.", to: "/register" },
];
const wa = "https://wa.me/2348168184730?text=" + encodeURIComponent("As-salamu alaykum. I have an enquiry about Tahleem Academy.");
const field = "w-full rounded-xl border border-primary/15 bg-background/70 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/40";
const row = "flex w-full items-center justify-between rounded-xl border border-primary/15 bg-background/60 px-3 py-2.5 text-sm font-medium";
const empty = { name: "", email: "", message: "" };

const VisitorChat = () => {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"home" | "form" | "sent">("home");
  const [picked, setPicked] = useState<(typeof topics)[number] | null>(null);
  const [form, setForm] = useState(empty);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { setOpen(false); }, [pathname]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.message.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(form.email.trim())) {
      setError("Enter your name, a valid email and your question.");
      return;
    }
    setSending(true);
    setError("");
    const { error: failed } = await (supabase as any).from("contact_messages").insert({
      name: form.name.trim(), email: form.email.trim(), subject: "Website chat enquiry",
      message: form.message.trim(), created_at: new Date().toISOString(),
    });
    setSending(false);
    if (failed) { setError("Not sent. Please try again or use WhatsApp."); return; }
    setForm(empty);
    setView("sent");
  };

  return (
    <div className="fixed bottom-4 right-3 z-[240] flex flex-col items-end gap-2">
      {open && (
        <section aria-label="Enquiries" className="max-h-[60vh] w-[min(290px,calc(100vw-24px))] overflow-y-auto rounded-3xl border border-primary/15 bg-background/85 p-4 shadow-2xl backdrop-blur-xl">
          <header className="mb-3 flex items-center gap-2">
            {view !== "home" && <button aria-label="Back" onClick={() => setView("home")}><ArrowLeft className="h-4 w-4" /></button>}
            <p className="flex-1 font-semibold text-primary">{view === "form" ? "Send an enquiry" : "As-salamu alaykum"}</p>
            <button aria-label="Close" onClick={() => setOpen(false)} className="rounded-full p-1 hover:bg-primary/10"><X className="h-4 w-4" /></button>
          </header>

          {view === "home" && (
            <div className="space-y-2">
              <div className="flex gap-2">
                {topics.map(t => (
                  <button key={t.q} onClick={() => setPicked(t)} aria-pressed={picked?.q === t.q}
                    className={`flex-1 rounded-full border border-primary/20 py-1.5 text-xs font-medium ${picked?.q === t.q ? "bg-primary text-primary-foreground" : "bg-background/60"}`}>{t.q}</button>
                ))}
              </div>
              {picked && (
                <button onClick={() => navigate(picked.to)} className={row + " gap-2 text-left"}>
                  <span className="font-normal">{picked.a}</span><ArrowUpRight className="h-4 w-4 shrink-0 text-primary" />
                </button>
              )}
              <button onClick={() => (user ? navigate("/student/support") : setView("form"))} className={row}>
                {user ? "Open support inbox" : "Send an enquiry"}<ArrowUpRight className="h-4 w-4 text-primary" />
              </button>
              <a href={wa} target="_blank" rel="noreferrer" className={row}>WhatsApp us<ArrowUpRight className="h-4 w-4 text-primary" /></a>
            </div>
          )}

          {view === "form" && (
            <form onSubmit={submit} className="space-y-2" noValidate>
              <input className={field} placeholder="Name" aria-label="Name" maxLength={100} value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} />
              <input className={field} type="email" placeholder="Email" aria-label="Email" value={form.email} onChange={e => setForm({ ...form, email: e.target.value })} />
              <textarea className={field} rows={3} placeholder="Your question" aria-label="Your question" maxLength={2000} value={form.message} onChange={e => setForm({ ...form, message: e.target.value })} />
              {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
              <button disabled={sending} className="w-full rounded-xl bg-primary py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60">{sending ? "Sending…" : "Send"}</button>
            </form>
          )}

          {view === "sent" && <p className="text-sm">Sent. Jazakum Allahu khayran, we will reply by email.</p>}
        </section>
      )}
      <button onClick={() => setOpen(v => !v)} aria-label={open ? "Close enquiries" : "Open enquiries"} aria-expanded={open}
        className="flex h-12 w-12 items-center justify-center rounded-2xl border border-white/30 bg-primary/80 text-primary-foreground shadow-lg backdrop-blur-md transition-transform hover:scale-105">
        {open ? <X className="h-5 w-5" /> : <MessageCircle className="h-5 w-5" />}
      </button>
    </div>
  );
};

export default VisitorChat;
