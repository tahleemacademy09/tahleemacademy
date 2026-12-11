import { useCallback, useEffect, useRef, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { getAyahPage } from "@/lib/quranTextApi";
import { getGlyphPage, loadGlyphFont, type GlyphLine } from "@/components/quran/mushafGlyphs";
import { buildQcfPlan } from "@/lib/qcfPlan";
import { initialState, type RevealState } from "@/lib/revealEngine";
import QcfMushafReveal from "@/components/hifdh/QcfMushafReveal";

type Timing = { wordIndex:number; startMs:number; endMs:number };
type TimingData = { audioUrl:string; verseStartMs:number; verseEndMs:number; segments:Timing[] };

export default function HifdhReciterMushaf({surah,ayah,pageNumber,onStart,onDone,onFail}:{surah:number;ayah:number;pageNumber?:number;onStart?:()=>void;onDone:()=>void;onFail?:()=>void}) {
  const audioRef = useRef<HTMLAudioElement|null>(null);
  const doneRef = useRef(false);
  const [pageNo,setPageNo] = useState(0);
  const [lines,setLines] = useState<GlyphLine[]|null>(null);
  const [plan,setPlan] = useState<ReturnType<typeof buildQcfPlan>|null>(null);
  const [view,setView] = useState<RevealState|null>(null);
  const [timing,setTiming] = useState<TimingData|null>(null);
  const [loading,setLoading] = useState(true);
  const [timingLoading,setTimingLoading] = useState(true);
  const [playing,setPlaying] = useState(false);
  const [error,setError] = useState("");

  useEffect(()=>{
    let cancelled=false;
    setLoading(true); setTimingLoading(true); setError(""); setLines(null); setPlan(null); setView(null); setTiming(null);
    // Load the Mushaf page independently of reciter timing. The student sees
    // the complete concealed page as soon as glyph data/font are ready.
    (async()=>{
      try {
        const page=pageNumber || await getAyahPage(surah,ayah);
        const glyphs=await getGlyphPage(page);
        if(!glyphs?.length) throw new Error("The Mushaf page could not be loaded.");
        await loadGlyphFont(page);
        const qplan=buildQcfPlan([glyphs],surah,ayah,ayah);
        if(!qplan.words.length) throw new Error("The verse could not be matched to its printed Mushaf page.");
        if(!cancelled) {
          setPageNo(page); setLines(glyphs); setPlan(qplan); setView(initialState(qplan.words.length)); setLoading(false);
        }
      } catch(e:any) {
        if(!cancelled) { setError(e?.message || "Unable to load the Mushaf page."); setLoading(false); onFail?.(); }
      }
    })();
    // Fetch word timings in parallel; do not hold the Mushaf page behind this request.
    (async()=>{
      try {
        const {data,error}=await supabase.functions.invoke("hifdh-reciter-timing",{body:{surah,ayah}});
        if(error) throw new Error(error.message || "Unable to load reciter timing");
        const t=data as TimingData;
        if(!t?.audioUrl || !Array.isArray(t.segments) || !t.segments.length) throw new Error("Word timing is not available for this recitation.");
        if(!cancelled) setTiming(t);
      } catch(e:any) {
        if(!cancelled) { setError(e?.message || "Unable to load reciter timing."); onFail?.(); }
      } finally { if(!cancelled) setTimingLoading(false); }
    })();
    return ()=>{cancelled=true; audioRef.current?.pause();};
  },[surah,ayah,pageNumber]);

  const stop = useCallback((completed:boolean)=>{
    const audio=audioRef.current;
    if(audio){audio.pause();audio.onended=null;}
    setPlaying(false);
    if(completed&&!doneRef.current){doneRef.current=true;onDone();}
  },[onDone]);

  const updateWord = useCallback(()=>{
    const audio=audioRef.current;
    if(!audio||!timing||!plan) return;
    const ms=audio.currentTime*1000;
    if(ms>=timing.verseEndMs){ stop(true); return; }
    let active:Timing|undefined;
    for(const segment of timing.segments){ if(segment.startMs<=ms) active=segment; else break; }
    if(!active) return;
    const idx=Math.max(0,Math.min(plan.words.length-1,active.wordIndex-1));
    setView(prev=>{
      if(!prev || idx===prev.cursor) return prev;
      const status=prev.status.slice();
      for(let i=0;i<idx;i++) status[i]="ok";
      // Quran Foundation timing follows playback order; repeated phrases can move back to an earlier word index.
      // Keep already revealed words visible, but move the highlight to the repeated word.
      return {...prev,status,cursor:idx};
    });
  },[timing,plan,stop]);

  const play = async()=>{
    if(!timing||!plan) return;
    const audio=audioRef.current ?? new Audio(timing.audioUrl);
    audioRef.current=audio;
    audio.src=timing.audioUrl;
    audio.preload="auto";
    audio.ontimeupdate=updateWord;
    audio.onended=()=>stop(true);
    audio.onerror=()=>{setError("The reciter audio could not be played. Please retry.");setPlaying(false);};
    doneRef.current=false;
    setView(initialState(plan.words.length));
    setError("");
    try {
      if(audio.readyState<1) await new Promise<void>((resolve,reject)=>{
        audio.addEventListener("loadedmetadata",()=>resolve(),{once:true});
        audio.addEventListener("error",()=>reject(new Error("Audio could not be loaded")),{once:true});
        audio.load();
      });
      audio.currentTime=timing.verseStartMs/1000;
      onStart?.();
      await audio.play();
      setPlaying(true);
    } catch(e:any) {setError(e?.message||"Tap play to start the reciter.");setPlaying(false);onFail?.();}
  };

  useEffect(()=>()=>{audioRef.current?.pause();},[]);
  const initialised=!!lines&&!!plan&&!!view&&!!pageNo;
  return <div style={{display:"flex",flexDirection:"column",gap:8}}>
    <div style={{display:"flex",alignItems:"center",gap:10,justifyContent:"space-between",flexWrap:"wrap",padding:"8px 10px",borderRadius:10,background:"#f5f0ff",border:"1px solid #e9d5ff"}}>
      <div style={{fontSize:12,color:"#6b21a8",fontWeight:700,flex:"1 1 180px"}}>{playing?"Reciter is playing — follow the revealed words":doneRef.current?"Reciter finished — now recite the requested next verses":"Listen carefully. The Mushaf is concealed until the reciter begins."}</div>
      <button type="button" onClick={play} disabled={loading||timingLoading||!timing||!plan||playing} style={{border:0,borderRadius:999,padding:"10px 18px",background:"#6d28d9",color:"#fff",fontWeight:800,opacity:playing||loading?0.6:1}}>{playing?"Playing…":timingLoading?"Preparing audio…":doneRef.current?"Replay recitation":"Play reciter"}</button>
    </div>
    <div style={{height:"min(54vh,470px)",minHeight:290,position:"relative",overflow:"hidden",border:"1px solid #e7dcc3",borderRadius:12,background:"#fffdf8"}}>
      {loading?<div style={{height:"100%",display:"grid",placeItems:"center",color:"#6b7280",fontSize:13}}>Preparing the Mushaf page…</div>
      :initialised?<QcfMushafReveal pageNumbers={[pageNo]} pages={[lines!]} plan={plan!} view={view!} started={playing || doneRef.current || view!.cursor > 0} showAll={false} mode="word" hintOn={false} peeked={new Set()} onPeek={()=>{}} fit peekMode="tap" showContext concealPage/>
      :<div style={{height:"100%",display:"grid",placeItems:"center",padding:20,textAlign:"center",color:"#b91c1c",fontSize:13}}>{error||"Unable to display the Mushaf page."}</div>}
    </div>
    {error&&<p style={{margin:0,color:"#b91c1c",fontSize:12}}>{error}</p>}
  </div>;
}
