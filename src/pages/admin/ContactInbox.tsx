import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useToast } from "@/hooks/use-toast";
import { useLanguage } from "@/contexts/LanguageContext";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Mail, RefreshCw, Trash2, MessageSquare, Clock3, ExternalLink } from "lucide-react";

const ContactInbox = () => {
  const { t } = useLanguage();
  const { toast } = useToast();
  const qc = useQueryClient();
  const [selected,setSelected] = useState<any>(null);
  const [busy,setBusy] = useState(false);
  const {data:items=[],isLoading,error,refetch} = useQuery({
    queryKey:["admin-public-contact-messages"],
    queryFn:async()=>{
      const {data,error}=await (supabase as any).from("contact_messages").select("*").order("created_at",{ascending:false}).limit(200);
      if(error) throw error;
      return data||[];
    },
    refetchInterval:30000,
  });
  useEffect(()=>{
    const ch=supabase.channel("admin-public-contact-inbox")
      .on("postgres_changes",{event:"INSERT",schema:"public",table:"contact_messages"},payload=>{
        qc.invalidateQueries({queryKey:["admin-public-contact-messages"]});
        toast({title:"New website enquiry",description:String((payload.new as any)?.subject||"A visitor sent a message.")});
      }).subscribe();
    return()=>{supabase.removeChannel(ch);};
  },[qc,toast]);
  const remove=async(row:any)=>{
    if(!window.confirm("Delete this enquiry?")) return;
    setBusy(true);
    const {error}=await (supabase as any).from("contact_messages").delete().eq("id",row.id);
    setBusy(false);
    if(error){toast({title:"Could not delete enquiry",description:error.message,variant:"destructive"});return;}
    setSelected(null); qc.invalidateQueries({queryKey:["admin-public-contact-messages"]});
  };
  return <div className="mx-auto w-full max-w-6xl space-y-5 p-4 md:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="text-sm font-medium text-primary">Tahleem Academy</p><h1 className="text-2xl font-bold">{t("Website enquiries","استفسارات الموقع")}</h1><p className="mt-1 text-sm text-muted-foreground">{t("Messages sent from the public contact form and visitor chat assistant.","الرسائل الواردة من نموذج التواصل ومساعد المحادثة للزوار.")}</p></div>
      <Button variant="outline" size="sm" onClick={()=>refetch()}><RefreshCw className="mr-2 h-4 w-4"/>Refresh</Button>
    </div>
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(280px,0.85fr)]">
      <Card><CardContent className="p-0">
        <div className="flex items-center justify-between border-b px-4 py-3"><span className="font-semibold">Inbox</span><span className="rounded-full bg-primary/10 px-2.5 py-1 text-xs font-bold text-primary">{items.length} messages</span></div>
        {isLoading?<p className="p-5 text-sm text-muted-foreground">Loading enquiries…</p>:error?<p className="p-5 text-sm text-destructive">Unable to load enquiries. Check the contact_messages admin read policy.</p>:items.length===0?<div className="p-8 text-center text-sm text-muted-foreground"><Mail className="mx-auto mb-3 h-8 w-8 opacity-40"/>No website enquiries yet.</div>:<div className="max-h-[70vh] overflow-y-auto divide-y">{items.map((row:any)=><button key={row.id} onClick={()=>setSelected(row)} className={`block w-full px-4 py-4 text-left transition-colors hover:bg-muted/50 ${selected?.id===row.id?"bg-primary/5":""}`}><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate font-semibold">{row.name||"Visitor"}</p><p className="truncate text-xs text-muted-foreground">{row.email}</p></div><span className="shrink-0 text-[11px] text-muted-foreground">{row.created_at?new Date(row.created_at).toLocaleString():""}</span></div><p className="mt-2 truncate text-sm font-medium">{row.subject||"Website enquiry"}</p><p className="mt-1 line-clamp-2 text-xs text-muted-foreground">{row.message}</p></button>)}</div>}
      </CardContent></Card>
      <Card className="h-fit"><CardContent className="p-5">
        {!selected?<div className="py-10 text-center text-sm text-muted-foreground"><MessageSquare className="mx-auto mb-3 h-8 w-8 opacity-40"/>Select an enquiry to read and respond.</div>:<>
          <div className="mb-4 flex items-start justify-between gap-3"><div><h2 className="text-lg font-bold">{selected.subject||"Website enquiry"}</h2><p className="text-sm text-muted-foreground">{selected.name}</p></div><Button size="icon" variant="ghost" onClick={()=>remove(selected)} disabled={busy} aria-label="Delete enquiry"><Trash2 className="h-4 w-4 text-destructive"/></Button></div>
          <div className="mb-4 space-y-2 rounded-xl bg-muted/50 p-3 text-sm"><p><strong>Email:</strong> <a className="text-primary underline" href={`mailto:${selected.email}?subject=${encodeURIComponent("Re: "+(selected.subject||"Tahleem Academy enquiry"))}`}>{selected.email}</a></p><p className="flex items-center gap-2 text-xs text-muted-foreground"><Clock3 className="h-3.5 w-3.5"/>{selected.created_at?new Date(selected.created_at).toLocaleString():"Date unavailable"}</p></div>
          <p className="whitespace-pre-wrap text-sm leading-7">{selected.message}</p>
          <Button asChild className="mt-5 w-full"><a href={`mailto:${selected.email}?subject=${encodeURIComponent("Re: "+(selected.subject||"Tahleem Academy enquiry"))}`}><Mail className="mr-2 h-4 w-4"/>Reply by email <ExternalLink className="ml-2 h-3.5 w-3.5"/></a></Button>
        </>}
      </CardContent></Card>
    </div>
  </div>;
};
export default ContactInbox;
