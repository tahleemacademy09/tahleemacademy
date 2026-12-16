import { useCallback, useEffect, useRef, useState, type MutableRefObject } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getAyahPage } from "@/lib/quranTextApi";
import { getGlyphPage, loadGlyphFont, type GlyphLine } from "@/components/quran/mushafGlyphs";
import { buildQcfPlan } from "@/lib/qcfPlan";
import { initialState, type RevealState } from "@/lib/revealEngine";
import QcfMushafReveal from "@/components/hifdh/QcfMushafReveal";
import { audioUrl as everyAyahUrl } from "@/components/hifdh/surahData";

// The printed Mushaf page, fully concealed; only the verse the reciter is reading uncovers, word by word, in time with
// the audio. Word timing comes from the `hifdh-reciter-timing` edge function (Quran Foundation, Alafasy). If that
// fails, the same reciter's single-verse file is played and the words are uncovered evenly across its length — the
// reciter always plays; a timing error is never shown to the student.

type Timing = { wordIndex:number; startMs:number; endMs:number };
type TimingData = { audioUrl:string; verseStartMs:number; verseEndMs:number; segments:Timing[]; even?:boolean };
export type ReciterStatus = "loading" | "ready" | "playing" | "blocked" | "done" | "error";
export type ReciterHandle = { replay: () => void };

export default function HifdhReciterMushaf({
  surah, ayah, pageNumber, onStart, onDone, onFail, bare = false, autoPlay = false, controlRef, onStatus, previewAyah,
}: {
  surah:number; ayah:number; pageNumber?:number;
  onStart?:()=>void; onDone:()=>void; onFail?:()=>void;
  /** page only, filling its container — no instruction bar or button (the test screen puts those in its header/footer) */
  bare?:boolean;
  /** start the reciter as soon as the page and audio are ready */
  autoPlay?:boolean;
  controlRef?:MutableRefObject<ReciterHandle|null>;
  onStatus?:(s:ReciterStatus)=>void;
  /** Briefly play the opening of the verse the student must continue with, as an audio cue. */
  previewAyah?:{surah:number;ayah:number};
}) {
  const audioRef = useRef<HTMLAudioElement|null>(null);
  const doneRef = useRef(false);
  const autoTriedRef = useRef(false);
  const [pageNo,setPageNo] = useState(0);
  const [lines,setLines] = useState<GlyphLine[]|null>(null);
  const [plan,setPlan] = useState<ReturnType<typeof buildQcfPlan>|null>(null);
  const [view,setView] = useState<RevealState|null>(null);
  const [timing,setTiming] = useState<TimingData|null>(null);
  const [loading,setLoading] = useState(true);
  const [timingLoading,setTimingLoading] = useState(true);
  const [playing,setPlaying] = useState(false);
  const [blocked,setBlocked] = useState(false);
  const [error,setError] = useState("");
  const statusRef = useRef(onStatus); statusRef.current = onStatus;
  const failRef = useRef(onFail); failRef.current = onFail;

  useEffect(()=>{
    let cancelled=false;
    doneRef.current=false; autoTriedRef.current=false;
    setLoading(true); setTimingLoading(true); setError(""); setBlocked(false); setLines(null); setPlan(null); setView(null); setTiming(null);
    statusRef.current?.("loading");
    (async()=>{
      try {
        const page=pageNumber || await getAyahPage(surah,ayah);
        const glyphs=await getGlyphPage(page);
        if(!glyphs?.length) throw new Error("The Mushaf page could not be loaded.");
        await loadGlyphFont(page);
        const qplan=buildQcfPlan([glyphs],surah,ayah,ayah);
        if(!qplan.words.length) throw new Error("The verse could not be matched to its printed Mushaf page.");
        if(!cancelled) { setPageNo(page); setLines(glyphs); setPlan(qplan); setView(initialState(qplan.words.length)); setLoading(false); }
      } catch(e:any) {
        if(!cancelled) { setError(e?.message || "Unable to load the Mushaf page."); setLoading(false); }
      }
    })();
    (async()=>{
      try {
        const {data,error}=await supabase.functions.invoke("hifdh-reciter-timing",{body:{surah,ayah}});
        if(error) throw error;
        const t=data as TimingData;
        if(!t?.audioUrl || !Array.isArray(t.segments) || !t.segments.length) throw new Error("no timing");
        if(!cancelled) setTiming(t);
      } catch(e) {
        // Same reciter, single-verse file; words uncover evenly over its length.
        console.warn("[HifdhReciterMushaf] word timing unavailable — using the verse file", e);
        if(!cancelled) setTiming({ audioUrl: everyAyahUrl(surah,ayah,"Alafasy_128kbps"), verseStartMs:0, verseEndMs:Number.POSITIVE_INFINITY, segments:[], even:true });
      } finally { if(!cancelled) setTimingLoading(false); }
    })();
    return ()=>{cancelled=true; const a=audioRef.current; if(a){a.pause();a.ontimeupdate=null;a.onended=null;a.onerror=null;} audioRef.current=null;};
  },[surah,ayah,pageNumber]);

  const finish = useCallback((completed:boolean)=>{
    const audio=audioRef.current;
    if(audio){audio.pause();audio.onended=null;audio.ontimeupdate=null;}
    setPlaying(false);
    if(completed){
      if(plan) setView(prev=>prev?{...prev,status:prev.status.map(()=> "ok" as const),cursor:plan.words.length}:prev);
      if(!doneRef.current){doneRef.current=true;statusRef.current?.("done");onDone();}
    }
  },[onDone,plan]);

  const updateWord = useCallback(()=>{
    const audio=audioRef.current;
    if(!audio||!timing||!plan) return;
    const ms=audio.currentTime*1000;
    const n=plan.words.length;
    let idx:number;
    if(timing.even){
      const dur=(audio.duration||0)*1000;
      if(!dur||!isFinite(dur)) return;
      idx=Math.min(n-1,Math.floor((ms/dur)*n));
    } else {
      if(ms>=timing.verseEndMs){ finish(true); return; }
      let active:Timing|undefined;
      for(const s of timing.segments){ if(s.startMs<=ms) active=s; else break; }
      if(!active) return;
      idx=Math.max(0,Math.min(n-1,active.wordIndex-1));
    }
    setView(prev=>{
      if(!prev || idx===prev.cursor) return prev;
      const status=prev.status.slice();
      for(let i=0;i<idx;i++) status[i]="ok";
      return {...prev,status,cursor:idx};
    });
  },[timing,plan,finish]);

  const play = useCallback(async()=>{
    if(!timing||!plan) return;
    const old=audioRef.current; if(old){old.pause();old.ontimeupdate=null;old.onended=null;old.onerror=null;}
    const audio=new Audio();
    audioRef.current=audio;
    audio.preload="auto";
    audio.src=timing.audioUrl;
    audio.ontimeupdate=updateWord;
    audio.onended=()=>{
      if(!previewAyah){ finish(true); return; }
      // Briefly cue the opening of the next verse before handing over to the student.
      const preview=new Audio(everyAyahUrl(previewAyah.surah,previewAyah.ayah,"Alafasy_128kbps"));
      audioRef.current=preview;
      preview.preload="auto";
      preview.onended=()=>finish(true);
      preview.onerror=()=>finish(true);
      preview.play().then(()=>{ window.setTimeout(()=>{ if(audioRef.current===preview) finish(true); },850); }).catch(()=>finish(true));
    };
    audio.onerror=()=>{ if(audioRef.current!==audio) return; setPlaying(false); setError("The reciter audio could not be played."); statusRef.current?.("error"); failRef.current?.(); };
    doneRef.current=false;
    setView(initialState(plan.words.length));
    setError(""); setBlocked(false);
    try {
      if(audio.readyState<1) await new Promise<void>((resolve,reject)=>{
        audio.addEventListener("loadedmetadata",()=>resolve(),{once:true});
        audio.addEventListener("error",()=>reject(new Error("Audio could not be loaded")),{once:true});
        audio.load();
      });
      if(audioRef.current!==audio) return;
      if(!timing.even) audio.currentTime=timing.verseStartMs/1000;
      await audio.play();
      onStart?.();
      setPlaying(true); statusRef.current?.("playing");
    } catch(e:any) {
      if(audioRef.current!==audio) return;
      setPlaying(false);
      if(e?.name==="NotAllowedError"){ setBlocked(true); statusRef.current?.("blocked"); return; }   // the browser wants a tap first
      setError("The reciter audio could not be played."); statusRef.current?.("error"); failRef.current?.();
    }
  },[timing,plan,updateWord,finish,onStart,previewAyah]);

  if(controlRef) controlRef.current={ replay:()=>{ void play(); } };

  const initialised=!!lines&&!!plan&&!!view&&!!pageNo;
  useEffect(()=>{
    if(!initialised||timingLoading||!timing) return;
    statusRef.current?.("ready");
    if(autoPlay&&!autoTriedRef.current){ autoTriedRef.current=true; void play(); }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[initialised,timingLoading,timing,autoPlay]);
  useEffect(()=>{ if(error&&!initialised&&!loading){ statusRef.current?.("error"); failRef.current?.(); } },[error,initialised,loading]);

  const page = loading
    ? <div style={{height:"100%",display:"grid",placeItems:"center",color:"#6b7280",fontSize:13}}>Preparing the Mushaf page…</div>
    : initialised
      ? <QcfMushafReveal pageNumbers={[pageNo]} pages={[lines!]} plan={plan!} view={view!} started={playing || doneRef.current || view!.cursor > 0} showAll={false} mode="word" hintOn={false} peeked={new Set()} onPeek={()=>{}} fit peekMode="tap" showContext concealPage/>
      : <div style={{height:"100%",display:"grid",placeItems:"center",padding:20,textAlign:"center",color:"#b91c1c",fontSize:13}}>{error||"Unable to display the Mushaf page."}</div>;

  if(bare) {
    return <div style={{position:"relative",width:"100%",height:"100%",overflow:"hidden",background:"#fffdf8"}}>
      {page}
      {initialised&&(blocked||(error&&!playing))&&(
        <button type="button" onClick={()=>void play()}
          style={{position:"absolute",top:10,left:"50%",transform:"translateX(-50%)",zIndex:5,border:0,borderRadius:999,padding:"8px 16px",
            background:"#6d28d9",color:"#fff",fontWeight:800,fontSize:13,boxShadow:"0 3px 12px rgba(109,40,217,.35)",fontFamily:"inherit",cursor:"pointer"}}>
          ▶ {blocked?"Tap to hear the reciter":"Retry the reciter"}
        </button>
      )}
    </div>;
  }

  return <div style={{display:"flex",flexDirection:"column",gap:8}}>
    <div style={{display:"flex",alignItems:"center",gap:10,justifyContent:"space-between",flexWrap:"wrap",padding:"8px 10px",borderRadius:10,background:"#f5f0ff",border:"1px solid #e9d5ff"}}>
      <div style={{fontSize:12,color:"#6b21a8",fontWeight:700,flex:"1 1 180px"}}>{playing?"Reciter is playing — follow the revealed words":doneRef.current?"Reciter finished — now recite the requested next verses":"Listen carefully. The Mushaf is concealed until the reciter begins."}</div>
      <button type="button" onClick={()=>void play()} disabled={loading||timingLoading||!timing||!plan||playing} style={{border:0,borderRadius:999,padding:"10px 18px",background:"#6d28d9",color:"#fff",fontWeight:800,opacity:playing||loading?0.6:1}}>{playing?"Playing…":timingLoading?"Preparing audio…":doneRef.current?"Replay recitation":"Play reciter"}</button>
    </div>
    <div style={{height:"min(54vh,470px)",minHeight:290,position:"relative",overflow:"hidden",border:"1px solid #e7dcc3",borderRadius:12,background:"#fffdf8"}}>{page}</div>
  </div>;
}
