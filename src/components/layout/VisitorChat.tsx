import { useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { MessageCircle, X, Send, ArrowUpRight, Minimize2, UserRound, Sparkles } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";

type Msg = { from: "bot" | "visitor"; text: string };
const quick = [
  { label: "Courses and learning", key: "courses" },
  { label: "Registration and fees", key: "registration" },
  { label: "Qur'an and Hifdh", key: "quran" },
  { label: "Technical support", key: "technical" },
];
const answers: Record<string,string> = {
  courses: "Tahleem Academy offers structured learning in Qur'an and Hifdh, Arabic language, and Islamic studies. You can explore the available programmes on our Courses page.",
  registration: "Our registration process begins with the online registration page. Programme fees and payment information are available on the Pricing page. If you tell us what stage you are at, our team can guide you.",
  quran: "Our Qur'an learning includes recitation, Tajwīd, memorisation and revision. The appropriate path depends on your current level and learning goals.",
  technical: "For account, payment or classroom difficulties, please describe what happened and include the email address associated with your account if you have one. Please do not send your password or payment card details.",
};
const VisitorChat = () => {
  const { user } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [open,setOpen] = useState(false);
  const [welcome,setWelcome] = useState(false);
  const [messages,setMessages] = useState<Msg[]>([]);
  const [text,setText] = useState("");
  const [name,setName] = useState("");
  const [email,setEmail] = useState("");
  const [mode,setMode] = useState<"assistant"|"human">("assistant");
  const [sending,setSending] = useState(false);
  const [needDetails,setNeedDetails] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (sessionStorage.getItem("ta_chat_welcomed")) return;
    const timer = window.setTimeout(() => setWelcome(true), 1800);
    const hide = () => { setWelcome(false); sessionStorage.setItem("ta_chat_welcomed","1"); };
    window.addEventListener("scroll",hide,{once:true,passive:true});
    return () => { window.clearTimeout(timer); window.removeEventListener("scroll",hide); };
  }, []);
  useEffect(() => { if (open) { setWelcome(false); sessionStorage.setItem("ta_chat_welcomed","1"); } }, [open]);
  useEffect(() => { if (open && scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; }, [messages,open]);
  useEffect(() => { setOpen(false); setWelcome(false); }, [location.pathname]);

  const send = async (value = text) => {
    const q=value.trim(); if (!q || sending) return;
    setMessages(prev=>[...prev,{from:"visitor",text:q}]); setText("");
    if (mode==="assistant") {
      const lower=q.toLowerCase();
      const topic=lower.match(/fee|price|payment|register|enrol/)?"registration":lower.match(/qur.?an|hifdh|memor|tajweed|tajwīd|recit/)?"quran":lower.match(/course|arabic|study|lesson|class/)?"courses":lower.match(/login|account|app|technical|error|problem/)?"technical":null;
      if(topic) setMessages(prev=>[...prev,{from:"bot",text:answers[topic]}]);
      else { setNeedDetails(true); setMessages(prev=>[...prev,{from:"bot",text:"Jazakum Allahu khayran for your question. I may need a member of our team to give you an accurate answer. You can continue here by leaving your name and email, or switch to a human support conversation."}]); }
      return;
    }
    setNeedDetails(true);
    setMessages(prev=>[...prev,{from:"bot",text:"Please share your name and email address, then send your message. Our team will receive your enquiry and follow up with you."}]);
  };

  const submitToTeam = async () => {
    if (!name.trim() || !email.trim() || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) return;
    const last = [...messages].reverse().find(m=>m.from==="visitor")?.text;
    if (!last) return;
    setSending(true);
    try {
      const {error}=await (supabase as any).from("contact_messages").insert({
        name:name.trim(),email:email.trim(),subject:"Website chat enquiry",message:messages.filter(m=>m.from==="visitor").map(m=>m.text).join("\n\n"),created_at:new Date().toISOString()
      });
      if(error) throw error;
      setMessages(prev=>[...prev,{from:"bot",text:"Alhamdulillah, your message has been sent to Tahleem Academy. Jazakum Allahu khayran. Our team will contact you using the email provided."}]);
      setNeedDetails(false);
    } catch {
      setMessages(prev=>[...prev,{from:"bot",text:"We couldn't send your message just now. Please try again or contact us on WhatsApp."}]);
    } finally {setSending(false);}
  };

  const switchHuman=()=> {
    setMode("human");
    setMessages(prev=>[...prev,{from:"bot",text:user ? "You can continue in your account's live support inbox. Opening it now." : "For a direct conversation with our team, please use WhatsApp. For a reply we can follow up on, leave your details here."}]);
    if(user) navigate("/student/support");
  };
  const wa="https://wa.me/2348168184730?text="+encodeURIComponent("As-salamu alaykum wa rahmatullahi wa barakatuh. I need assistance from Tahleem Academy.");
  return (
    <div className="fixed bottom-5 right-4 z-[240] flex flex-col items-end gap-3 sm:bottom-6 sm:right-6">
      {welcome && !open && <button onClick={()=>setOpen(true)} className="max-w-[265px] rounded-2xl rounded-br-sm border bg-background px-4 py-3 text-left text-sm shadow-xl animate-in fade-in slide-in-from-bottom-2">
        <span className="mb-1 block font-semibold text-primary">As-salamu alaykum!</span>
        <span className="text-muted-foreground">Welcome to Tahleem Academy. How may we help you today?</span>
      </button>}
      {open && <section className="flex h-[min(590px,75vh)] w-[min(360px,calc(100vw-28px))] flex-col overflow-hidden rounded-2xl border bg-background shadow-2xl">
        <header className="flex items-center gap-3 bg-primary px-4 py-3 text-primary-foreground">
          <div className="rounded-full bg-white/15 p-2"><MessageCircle className="h-5 w-5"/></div>
          <div className="min-w-0 flex-1"><p className="font-semibold">Tahleem Academy</p><p className="text-xs opacity-80">How may we assist you?</p></div>
          <button aria-label="Minimise chat" onClick={()=>setOpen(false)} className="rounded-lg p-2 hover:bg-white/10"><Minimize2 className="h-4 w-4"/></button>
          <button aria-label="Close chat" onClick={()=>setOpen(false)} className="rounded-lg p-2 hover:bg-white/10"><X className="h-4 w-4"/></button>
        </header>
        <div ref={scrollRef} className="flex-1 space-y-3 overflow-y-auto bg-muted/20 p-3">
          <div className="max-w-[90%] rounded-2xl rounded-tl-sm bg-background p-3 text-sm shadow-sm">
            <p className="mb-2 font-semibold text-primary">السلام عليكم ورحمة الله وبركاته</p>
            Welcome to Tahleem Academy. We are pleased to help with your learning or enquiry. What would you like to know?
          </div>
          {messages.map((m,i)=><div key={i} className={m.from==="visitor"?"ml-auto max-w-[88%] rounded-2xl rounded-tr-sm bg-primary p-3 text-sm text-primary-foreground":"max-w-[90%] rounded-2xl rounded-tl-sm bg-background p-3 text-sm shadow-sm"}>{m.text}</div>)}
          {messages.length===0 && <div className="flex flex-wrap gap-2">{quick.map(q=><button key={q.key} onClick={()=>send(q.label)} className="rounded-full border bg-background px-3 py-2 text-xs font-medium hover:border-primary hover:text-primary">{q.label}</button>)}</div>}
          {needDetails && <div className="space-y-2 rounded-xl border bg-background p-3">
            <p className="text-xs font-semibold">Your contact details</p>
            <input value={name} onChange={e=>setName(e.target.value)} placeholder="Your name" className="w-full rounded-lg border bg-background px-3 py-2 text-sm"/>
            <input value={email} onChange={e=>setEmail(e.target.value)} placeholder="Email address" type="email" className="w-full rounded-lg border bg-background px-3 py-2 text-sm"/>
            <button disabled={sending||!name.trim()||!email.trim()} onClick={submitToTeam} className="w-full rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">{sending?"Sending…":"Send to Tahleem team"}</button>
          </div>}
          <div className="flex flex-wrap gap-2"><button onClick={switchHuman} className="inline-flex items-center gap-1 rounded-full border bg-background px-3 py-2 text-xs font-semibold"><UserRound className="h-3.5 w-3.5"/>Talk to our team</button><a href={wa} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 rounded-full border bg-background px-3 py-2 text-xs font-semibold text-primary"><ArrowUpRight className="h-3.5 w-3.5"/>WhatsApp</a></div>
        </div>
        <form onSubmit={e=>{e.preventDefault();send();}} className="flex items-end gap-2 border-t bg-background p-3">
          <textarea value={text} onChange={e=>setText(e.target.value)} onKeyDown={e=>{if(e.key==="Enter"&&!e.shiftKey){e.preventDefault();send();}}} rows={1} placeholder="Write your question…" className="max-h-24 min-h-10 flex-1 resize-none rounded-xl border bg-muted/30 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-primary/30"/>
          <button type="submit" disabled={!text.trim()} aria-label="Send message" className="rounded-xl bg-primary p-3 text-primary-foreground disabled:opacity-40"><Send className="h-4 w-4"/></button>
        </form>
        <div className="border-t px-3 py-1.5 text-center text-[10px] text-muted-foreground"><Sparkles className="mr-1 inline h-3 w-3"/>Automated guidance · Human follow-up available</div>
      </section>}
      <button onClick={()=>setOpen(v=>!v)} aria-label={open?"Close chat":"Chat with Tahleem Academy"} className="flex h-14 w-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xl ring-4 ring-primary/10 transition-transform hover:scale-105">
        {open?<X className="h-6 w-6"/>:<MessageCircle className="h-6 w-6"/>}
      </button>
    </div>
  );
};
export default VisitorChat;
