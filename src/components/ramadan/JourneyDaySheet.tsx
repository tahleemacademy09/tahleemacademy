import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { motion } from "framer-motion";
import { BookOpen, Check, Flag, GraduationCap, Loader2, Mic, RotateCcw, ScrollText, Sparkles, X } from "lucide-react";
import { CHAPTERS, STAGES, type JourneyDay } from "@/lib/ramadanJourney";
import { PASS_SCORE, TRACK_LABEL, itemsFor, type MemoItem, type Track } from "@/lib/ramadanMemo";
import { fetchAyahs, fetchSurahs, type SurahInfo } from "@/lib/quranCheck";
import { getAyahPage } from "@/lib/quranTextApi";
import type { RevealAyah } from "@/lib/revealGrading";
import type { RevealResult } from "./RevealText";
import { startListening } from "@/lib/browserSpeech";
import { wordsMatch } from "@/lib/recitationCompare";
import { audioUrl } from "@/components/hifdh/surahData";
import StoryReader from "./StoryReader";

const RevealText = lazy(() => import("./RevealText"));
const MushafReveal = lazy(() => import("./MushafReveal"));
type T = (en: string, ar: string) => string;

/* cream paper, deep green ink, a thread of gold — same as the main road */
const PAPER = "#f6f1e3", INK = "#12372a", MUTED = "#8b8470", LINE = "#cfc3a3", GOLDW = "#e9a93b", GREENX = "#14452f";
const SERIF = "'Playfair Display','Fraunces',Georgia,'Times New Roman',serif";
const ARABIC = "'Amiri Quran','Amiri','Noto Naskh Arabic',serif";
const STAGE_ICON = [GraduationCap, BookOpen, ScrollText, Sparkles];
const STAGE_TRACK: (Track | null)[] = [null, "quran", "hadith", "matn"];

export interface DaySheetProps {
  day: JourneyDay; done: ReadonlySet<string>; toggle: (id: string, force?: boolean) => void;
  scores: Record<string, number>; saveScore: (day: number, track: Track, score: number, mistakes: number) => void;
  memo: MemoItem[]; canEdit: boolean; streak: number; userId?: string; onClose: () => void; t: T; dir: string;
}
type Part = { n: number; text: string };

/** the text a student memorises today: verses (fetched, with their printed pages) or the written hadith / matn */
function useParts(items: MemoItem[], track: Track) {
  const [parts, setParts] = useState<Part[] | null>(null);
  const [ayahs, setAyahs] = useState<RevealAyah[]>([]);
  const [pages, setPages] = useState<number[]>([]);
  const [label, setLabel] = useState("");
  const key = items.map((i) => i.id).join("|");
  useEffect(() => {
    let off = false;
    setParts(null);
    (async () => {
      if (track !== "quran") { if (!off) { setParts(items.map((i, k) => ({ n: k + 1, text: i.arabic }))); setAyahs([]); setPages([]); setLabel(""); } return; }
      const out: Part[] = [], ra: RevealAyah[] = [], labels: string[] = [];
      let surahs: SurahInfo[] = [], lo = 999, hi = 0;
      try { surahs = await fetchSurahs(); } catch { /* names are optional */ }
      for (const it of items) {
        if (!it.surah) continue;
        try {
          const all = await fetchAyahs(it.surah);
          const a = all.filter((x) => x.n >= (it.from ?? 1) && x.n <= (it.to ?? 999));
          a.forEach((x) => { out.push({ n: out.length + 1, text: x.text }); ra.push({ text: x.text, numberInSurah: x.n, surah: { number: it.surah as number } }); });
          labels.push(`${surahs.find((s) => s.number === it.surah)?.name ?? `Surah ${it.surah}`} ${it.from}–${it.to}`);
          if (a.length) {
            const p1 = await getAyahPage(it.surah, a[0].n), p2 = await getAyahPage(it.surah, a[a.length - 1].n);
            lo = Math.min(lo, p1, p2); hi = Math.max(hi, p1, p2);
          }
        } catch { /* shown as empty below */ }
      }
      if (off) return;
      setParts(out); setAyahs(ra); setLabel(labels.join(" · "));
      setPages(hi >= lo && hi - lo < 12 ? Array.from({ length: hi - lo + 1 }, (_, i) => lo + i) : []);
    })();
    return () => { off = true; };
  }, [key, track]);   // eslint-disable-line react-hooks/exhaustive-deps
  return { parts, ayahs, pages, label };
}

const card = { background: "#fff", border: `1.5px solid ${LINE}`, borderRadius: 20 } as const;

function RamadanAfterTest({ ayahs, t, onComplete }: { ayahs: RevealAyah[]; t:T; onComplete:(score:number,mistakes:number)=>void }) {
 const [qs,setQs]=useState<{kind:"continuation"|"tafseer"|"listen"|"recite";prompt:string;options?:string[];correct?:number;audioAyah?:RevealAyah;target?:string}[]>([]);
 const [idx,setIdx]=useState(0),[choice,setChoice]=useState<number|null>(null),[answers,setAnswers]=useState<boolean[]>([]);
 const [loading,setLoading]=useState(true),[listening,setListening]=useState(false),[heard,setHeard]=useState(""),[speechError,setSpeechError]=useState("");
 const listener=useRef<ReturnType<typeof startListening>|null>(null);
 useEffect(()=>{let live=true;(async()=>{
   const out:any[]=[];
   const sameSurah=ayahs.filter((a)=>a.surah.number===ayahs[0]?.surah.number);
   // Continuation questions are drawn only from the assigned passage.
   for(let i=0;i<ayahs.length-1;i++){const a=ayahs[i],n=ayahs[i+1];if(a.surah.number!==n.surah.number)continue;
     const distract=ayahs.filter(x=>x.surah.number===a.surah.number&&x.numberInSurah!==a.numberInSurah&&x.numberInSurah!==n.numberInSurah).slice(0,3);
     if(distract.length>=2){const opts=[n.text,...distract.map(x=>x.text)];for(let k=opts.length-1;k>0;k--){const j=Math.floor(Math.random()*(k+1));[opts[k],opts[j]]=[opts[j],opts[k]];}out.push({kind:"continuation",prompt:a.text,options:opts,correct:opts.indexOf(n.text)});}
   }
   // Listening: play one selected ayah, then identify it from the same selected portion.
   if(ayahs.length>=2){const chosen=ayahs.filter((_,i)=>i%2===0).slice(0,4);for(const a of chosen){const opts=[a.text,...ayahs.filter(x=>x!==a).slice(0,3).map(x=>x.text)];for(let k=opts.length-1;k>0;k--){const j=Math.floor(Math.random()*(k+1));[opts[k],opts[j]]=[opts[j],opts[k]];}out.push({kind:"listen",prompt:t("Listen to the recitation and choose the verse.","استمع إلى التلاوة واختر الآية."),audioAyah:a,options:opts,correct:opts.indexOf(a.text)});}}
   // Spoken recitation: browser speech recognition grades the student's spoken selected ayah.
   if(ayahs.length){for(const a of ayahs.filter((_,i)=>i%Math.max(1,Math.ceil(ayahs.length/3))===0).slice(0,3))out.push({kind:"recite",prompt:t("Recite this selected passage from memory.","سمّع هذا المقطع من حفظك."),target:a.text});}
   // Tafseer: fetch explanations for the selected ayahs only.
   for(const a of ayahs){try{const r=await fetch("https://api.quran.com/api/v4/tafsirs/169/by_ayah/"+a.surah.number+":"+a.numberInSurah);if(!r.ok)continue;const j=await r.json(),meaning=String(j?.tafsir?.text??"").replace(/<[^>]*>/g," ").replace(/&amp;/g,"&").replace(/\\s+/g," ").trim();if(meaning.length>40){const pool=[a,...ayahs.filter(x=>x!==a&&x.surah.number===a.surah.number)].slice(0,4);const opts=pool.map(x=>x.text);for(let k=opts.length-1;k>0;k--){const z=Math.floor(Math.random()*(k+1));[opts[k],opts[z]]=[opts[z],opts[k]];}out.push({kind:"tafseer",prompt:meaning.slice(0,360),options:opts,correct:opts.indexOf(a.text)});}}catch{}}
   // Keep all four skills represented while limiting the test length.
   const order=["continuation","listen","recite","tafseer"];const picked:any[]=[];
   for(const kind of order){const first=out.find(x=>x.kind===kind);if(first)picked.push(first);}
   for(const q of out){if(picked.length>=12)break;if(!picked.includes(q))picked.push(q);}
   if(live){setQs(picked);setLoading(false);}
 })();return()=>{live=false;listener.current?.cancel();}},[ayahs,t]);
 const q=qs[idx];
 const finishAnswer=(ok:boolean)=>{const a=[...answers,ok];setAnswers(a);setChoice(null);setHeard("");setSpeechError("");setListening(false);if(idx+1>=qs.length){const good=a.filter(Boolean).length;onComplete(Math.round(good/a.length*100),a.length-good);}else setIdx(idx+1);};
 const startRecitation=()=>{const l=startListening();if(!l){setSpeechError(t("Speech recognition is not supported on this device/browser.","التعرف على الكلام غير مدعوم على هذا الجهاز."));return;}listener.current=l;setListening(true);setHeard("");setSpeechError("");};
 const stopRecitation=async()=>{const l=listener.current;if(!l)return;const r=await l.stop();listener.current=null;setListening(false);setHeard(r.text);const ref=String(q?.target??"");const expected=ref.split(/\\s+/).filter(Boolean);const actual=r.text.split(/\\s+/).filter(Boolean);const matched=expected.filter(w=>actual.some(v=>wordsMatch(w,v))).length;const pct=expected.length?matched/expected.length:0;setSpeechError(r.error?t("Speech recognition ended with an error.","انتهى التعرف على الكلام بخطأ."):pct>=0.65?t("Good recitation match.","تطابق جيد في التلاوة."):t("Some words were not recognised. You can try again.","لم يتم التعرف على بعض الكلمات. يمكنك المحاولة مرة أخرى."));};
 const next=()=>{if(choice===null)return;finishAnswer(choice===q.correct);};
 if(loading)return <p className="p-5 text-center text-xs">{t("Preparing your selected-passage test…","جارٍ إعداد اختبار المقطع المحدد…")}</p>;
 if(!qs.length)return <div className="rounded-2xl bg-white p-4 text-center text-sm" style={{border:"1px solid "+LINE}}><p>{t("The test could not be prepared. Please return and try again.","تعذر إعداد الاختبار. يرجى الرجوع والمحاولة مرة أخرى.")}</p><button onClick={()=>onComplete(0,1)} className="mt-3 rounded-xl px-4 py-2" style={{background:GREENX,color:"#fff"}}>{t("Finish","إنهاء")}</button></div>;
 return <div className="mt-3 rounded-2xl bg-white p-4" style={{border:"1px solid "+LINE}}>
 <div className="mb-3 flex justify-between text-xs font-bold"><span>{t("After-Revision Test","اختبار ما بعد المراجعة")} · {t(q.kind==="tafseer"?"Tafseer":q.kind==="listen"?"Listening":q.kind==="recite"?"Recitation":"Continuation",q.kind==="tafseer"?"التفسير":q.kind==="listen"?"الاستماع":q.kind==="recite"?"التسميع":"الإكمال")}</span><span>{idx+1}/{qs.length}</span></div>
 <p dir={q.kind==="tafseer"?"ltr":"rtl"} className="mb-3 text-sm leading-8" style={{fontFamily:q.kind==="tafseer"?"inherit":ARABIC}}>{q.prompt}</p>
 
 {q.kind==="recite"?<div><p dir="rtl" className="mb-3 text-right text-xl leading-loose" style={{fontFamily:ARABIC}}>{t("Listen to the cue, then recite it from memory.","استمع إلى الآية ثم سمّعها من حفظك.")}</p><button onClick={()=>{const a=ayahs.find(x=>x.text===q.target);if(a)new Audio(audioUrl(a.surah.number,a.numberInSurah)).play().catch(()=>setSpeechError(t("Audio could not be played.","تعذر تشغيل الصوت.")));}} className="mb-3 w-full rounded-xl py-3 text-sm font-bold" style={{background:"#edf3ed",color:GREENX}}>▶ {t("Play recitation cue","تشغيل الآية")}</button><div className="flex gap-2"><button onClick={startRecitation} disabled={listening} className="flex-1 rounded-xl py-3 text-sm font-bold disabled:opacity-40" style={{background:GREENX,color:"#fff"}}>{t("Start microphone","ابدأ الميكروفون")}</button><button onClick={stopRecitation} disabled={!listening} className="flex-1 rounded-xl py-3 text-sm font-bold disabled:opacity-40" style={{background:"#eee",color:INK}}>{t("Stop & check","إيقاف وتقييم")}</button></div>{heard&&<p dir="rtl" className="mt-3 rounded-lg bg-stone-50 p-3 text-sm" style={{fontFamily:ARABIC}}>{heard}</p>}{speechError&&<p className="mt-2 text-xs">{speechError}</p>}{heard&&<button onClick={()=>finishAnswer(speechError===t("Good recitation match.","تطابق جيد في التلاوة."))} className="mt-3 w-full rounded-xl py-3 text-sm font-bold" style={{background:GREENX,color:"#fff"}}>{t("Continue","متابعة")}</button>}</div>:<>{q.kind==="listen"&&q.audioAyah&&<button onClick={()=>{const a=q.audioAyah!;const audio=new Audio(audioUrl(a.surah.number,a.numberInSurah));audio.play().catch(()=>setSpeechError(t("Audio could not be played. Try again.","تعذر تشغيل الصوت. حاول مرة أخرى.")));}} className="mb-3 flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-bold" style={{background:"#edf3ed",color:GREENX}}>▶ {t("Play recitation","تشغيل التلاوة")}</button>}{(q.options??[]).map((o,i)=><button key={i} onClick={()=>setChoice(i)} dir="rtl" className="mb-2 w-full rounded-xl p-3 text-right text-sm" style={{fontFamily:ARABIC,border:"1px solid "+LINE,background:choice===i?"#e8f0e9":"#fff"}}>{o}</button>)}<button disabled={choice===null} onClick={next} className="w-full rounded-xl py-3 text-sm font-bold disabled:opacity-40" style={{background:GREENX,color:"#fff"}}>{t("Next","التالي")}</button></>}
 </div>;
}
function MemoStage({ day, track, taskId, items, done, best, canEdit, toggle, saveScore, onBack, t }: {
  day: number; track: Track; taskId: string; items: MemoItem[]; done: boolean; best?: number; canEdit: boolean;
  toggle: DaySheetProps["toggle"]; saveScore: DaySheetProps["saveScore"]; onBack: () => void; t: T;
}) {
  const { parts, ayahs, pages, label } = useParts(items, track);
  const [phase, setPhase] = useState<"learn" | "reveal" | "post_test" | "result">("learn");
  const [res, setRes] = useState<RevealResult | null>(null);
  const L = TRACK_LABEL[track];
  const empty = items.length === 0;

  // nothing assigned for this track today → the stage passes by itself
  useEffect(() => { if (empty && canEdit && !done) toggle(taskId, true); }, [empty, canEdit, done, taskId, toggle]);

  const finish = (r: RevealResult) => {
    setRes(r); setPhase(track === "quran" ? "post_test" : "result");
    if (track !== "quran") { saveScore(day, track, r.score, r.mistakes); if (r.score >= PASS_SCORE && canEdit) toggle(taskId, true); }
  };
  const passed = res ? res.score >= PASS_SCORE : done;
  const title = `${t(L.en, L.ar)} · ${t("Day", "اليوم")} ${day}`;

  return (
    <div>
      <div className="flex items-center gap-2">
        <button onClick={onBack} className="rounded-full px-3 py-1.5 text-xs font-bold" style={{ background: "#fff", border: `1px solid ${LINE}`, color: INK }}>← {t("Road", "الطريق")}</button>
        <h3 className="text-lg font-bold" style={{ fontFamily: SERIF, color: INK }}>{t(L.en, L.ar)} {t("memorisation", "حفظ")}</h3>
      </div>

      {empty ? (
        <div className="mt-6 p-5 text-center" style={card}>
          <Check size={30} color={GREENX} className="mx-auto" />
          <p className="mt-2 text-sm font-bold" style={{ color: INK }}>{t(`No ${L.en.toLowerCase()} assigned for today — this stage is complete.`, `لا يوجد ${L.ar} لهذا اليوم — اكتملت هذه المرحلة.`)}</p>
          <button onClick={onBack} className="mt-4 w-full rounded-xl py-3 text-sm font-black" style={{ background: GREENX, color: "#fff" }}>{t("Back to the road", "العودة إلى الطريق")}</button>
        </div>
      ) : phase === "learn" ? (
        parts === null ? <Loader2 className="mx-auto mt-10 animate-spin" color={GOLDW} /> : (
          <div className="mt-3 space-y-3">
            {label && <p className="text-xs font-bold" style={{ color: MUTED }}>{label}</p>}
            {track === "quran" ? (
              <p dir="rtl" className="p-4" style={{ ...card, fontFamily: ARABIC, fontSize: 28, lineHeight: 2.2, color: INK }}>
                {parts.map((p) => <span key={p.n}>{p.text} </span>)}
              </p>
            ) : items.map((it) => (
              <div key={it.id} className="p-4" style={card}>
                {(it.title || it.titleAr) && <p className="mb-1 text-sm font-black" style={{ color: "#a9731a" }}>{t(it.title || it.titleAr, it.titleAr || it.title)}</p>}
                <p dir="rtl" style={{ fontFamily: ARABIC, fontSize: 26, lineHeight: 2.2, color: INK }}>{it.arabic}</p>
                {(it.meaning || it.meaningAr) && <p className="mt-2 text-[13px] leading-relaxed" style={{ color: "#4b5563" }}>{t(it.meaning || it.meaningAr, it.meaningAr || it.meaning)}</p>}
                {it.source && <p className="mt-1 text-[11px]" style={{ color: MUTED }}>{it.source}</p>}
              </div>
            ))}
            <p className="text-xs" style={{ color: MUTED }}>{t(`Read it aloud until you know it by heart. Then recite it from memory — you need ${PASS_SCORE}% to pass.`, `اقرأه بصوت عالٍ حتى تحفظه، ثم سمّعه من حفظك — تحتاج ${PASS_SCORE}% للنجاح.`)}</p>
            {best !== undefined && <p className="text-xs font-bold" style={{ color: "#a9731a" }}>{t(`Your best: ${best}%`, `أفضل نتيجة لك: ${best}%`)}</p>}
            <button onClick={() => setPhase("reveal")} disabled={!parts.length} className="flex w-full items-center justify-center gap-2 rounded-2xl py-3.5 text-base font-black disabled:opacity-50" style={{ background: GREENX, color: "#fff" }}>
              <Mic size={18} color={GOLDW} /> {t("Test me — Read & Reveal", "اختبرني — اقرأ وستظهر")}
            </button>
          </div>
        )
      ) : phase === "result" && res ? (
        <div className="mt-6 text-center">
          <div className="mx-auto flex h-24 w-24 items-center justify-center rounded-full text-3xl font-bold" style={{ background: passed ? GREENX : "#fff", color: passed ? GOLDW : INK, border: `3px solid ${passed ? GREENX : LINE}`, fontFamily: SERIF }}>{res.score}%</div>
          <p className="mt-3 text-lg font-bold" style={{ fontFamily: SERIF, color: INK }}>{passed ? t("Passed — well done!", "نجحت — أحسنت!") : t(`Not yet — you need ${PASS_SCORE}%`, `ليس بعد — تحتاج ${PASS_SCORE}%`)}</p>
          <p className="mt-1 text-xs" style={{ color: MUTED }}>{t(`${res.checked} of ${res.total} words · ${res.mistakes} mistakes · ${res.score} points`, `${res.checked} من ${res.total} كلمة · ${res.mistakes} أخطاء · ${res.score} نقطة`)}</p>
          <div className="mt-5 flex gap-2">
            <button onClick={() => setPhase("learn")} className="flex flex-1 items-center justify-center gap-2 rounded-2xl py-3 text-sm font-black" style={{ background: "#fff", border: `1.5px solid ${LINE}`, color: INK }}><RotateCcw size={16} />{t("Try again", "حاول مرة أخرى")}</button>
            <button onClick={onBack} className="flex flex-1 items-center justify-center rounded-2xl py-3 text-sm font-black" style={{ background: GREENX, color: "#fff" }}>{t("Back to the road", "العودة إلى الطريق")}</button>
          </div>
        </div>
      ) : null}

      {phase === "post_test" && track === "quran" && ayahs.length ? <RamadanAfterTest ayahs={ayahs} t={t} onComplete={(score,mistakes)=>{const combined=Math.round(((res?.score??0)+score)/2);const totalMistakes=(res?.mistakes??0)+mistakes;setRes({score:combined,mistakes:totalMistakes,checked:res?.checked??0,total:res?.total??0});saveScore(day,track,combined,totalMistakes);if(combined>=PASS_SCORE&&canEdit)toggle(taskId,true);setPhase("result");}} /> : null}
      {phase === "reveal" && parts && (
        <Suspense fallback={null}>
          {track === "quran" && ayahs.length && pages.length
            ? <MushafReveal ayahs={ayahs} pageNumbers={pages} title={title} subtitle={label} onFinish={finish} onClose={() => setPhase("learn")} />
            : <RevealText parts={parts} title={title} onFinish={finish} onClose={() => setPhase("learn")} />}
        </Suspense>
      )}
    </div>
  );
}

/* ── the mini road: the day's four stages, bottom → top, in any order; all four make the day complete ── */
const MW = 320, MSTEP = 98, MPAD = 62, MAMP = 70, MNODE = 56;
const mx = (k: number) => MW / 2 + (k % 2 === 0 ? -MAMP : MAMP);
const MH = MPAD * 2 + 4 * MSTEP;               // 4 stages + the flag at the top
const my = (k: number) => MH - MPAD - k * MSTEP;   // k = 0…3 stages, 4 = flag
const mseg = (k: number) => { const x1 = k === 4 ? MW / 2 : mx(k), y1 = my(k), x2 = k + 1 === 4 ? MW / 2 : mx(k + 1), y2 = my(k + 1), m = (y2 - y1) * 0.5; return `M ${x1} ${y1} C ${x1} ${y1 + m}, ${x2} ${y2 - m}, ${x2} ${y2}`; };

export default function JourneyDaySheet(p: DaySheetProps) {
  const { day, done, toggle, scores, saveScore, memo, canEdit, streak, userId, onClose, t, dir } = p;
  const taskDone = (k: number) => done.has(day.tasks[k].id);
  const allDone = day.tasks.every((x) => done.has(x.id));
  const [stage, setStage] = useState<number | null>(null);
  const chapter = CHAPTERS[day.chapter];
  const total = day.tasks.reduce((a, x) => a + x.xp, 0);
  const itemsByStage = useMemo(() => STAGE_TRACK.map((tr) => (tr ? itemsFor(memo, day.day, tr) : [])), [memo, day.day]);

  useEffect(() => { const prev = document.body.style.overflow; document.body.style.overflow = "hidden"; return () => { document.body.style.overflow = prev; }; }, []);

  if (stage === 0) {
    return <StoryReader day={day} done={done} toggle={toggle} onClose={() => setStage(null)} canEdit={canEdit} streak={streak} userId={userId} t={t} dir={dir}
      onStoryDone={() => setStage(null)} />;
  }

  return (
    <motion.div dir={dir} role="dialog" aria-modal="true" className="fixed inset-0 z-50 flex flex-col overflow-y-auto"
      style={{ background: PAPER, color: INK }} initial={{ opacity: 0, y: 40 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 40 }}>
      <div className="mx-auto w-full max-w-md px-4 pb-10 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <div className="flex items-center gap-3">
          <button onClick={onClose} aria-label={t("Close", "إغلاق")} className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full" style={{ background: "#fff", border: `1px solid ${LINE}` }}><X size={19} /></button>
          <div className="min-w-0 flex-1">
            <p className="truncate text-[11px] font-bold" style={{ color: "#a9731a" }}>{t(chapter.name.en, chapter.name.ar)} · {t(`Day ${day.day}`, `اليوم ${day.day}`)}</p>
            <h2 className="truncate text-xl font-bold leading-tight" style={{ fontFamily: SERIF }}>{t(day.title.en, day.title.ar)}</h2>
          </div>
        </div>

        {stage === null ? (
          <>
            <p className="mt-4 text-xs" style={{ color: MUTED }}>{t(`Do the four stages in any order. When all four are done the day is complete; the next day opens on its own date. ${total} XP in all.`, `أنجز المراحل الأربع بأي ترتيب. عند اكتمالها يكتمل اليوم ويُفتح اليوم التالي في موعده. المجموع ${total} نقطة خبرة.`)}</p>
            <div dir="ltr" className="relative mx-auto mt-2" style={{ width: "100%", maxWidth: MW, aspectRatio: `${MW} / ${MH}` }}>
              <svg className="absolute inset-0 h-full w-full" viewBox={`0 0 ${MW} ${MH}`} preserveAspectRatio="none" aria-hidden>
                {[0, 1, 2, 3].map((k) => <path key={`b${k}`} d={mseg(k)} fill="none" stroke={LINE} strokeWidth="4.5" strokeLinecap="round" strokeDasharray="0.5 11" />)}
                {[0, 1, 2, 3].map((k) => <motion.path key={`g${k}`} d={mseg(k)} fill="none" stroke={GOLDW} strokeWidth="5.5" strokeLinecap="round" initial={false}
                  animate={{ pathLength: taskDone(k) && (k === 3 ? allDone : taskDone(k)) ? 1 : 0, opacity: taskDone(k) ? 1 : 0 }} transition={{ duration: 0.8 }} />)}
              </svg>
              {day.tasks.map((task, k) => {
                const isDone = taskDone(k), Icon = STAGE_ICON[k], tr = STAGE_TRACK[k], sc = tr ? scores[`${day.day}-${tr}`] : undefined;
                const left = mx(k) < MW / 2, firstTodo = !isDone && day.tasks.findIndex((x) => !done.has(x.id)) === k;
                return (
                  <div key={task.id} className="absolute z-[2]" style={{ left: `${(mx(k) / MW) * 100}%`, top: `${(my(k) / MH) * 100}%`, transform: "translate(-50%,-50%)", width: MNODE, height: MNODE }}>
                    <motion.button onClick={() => (canEdit || isDone) && setStage(k)} whileTap={{ scale: 0.92 }} aria-label={STAGES[k].en}
                      className="relative flex h-full w-full items-center justify-center rounded-full"
                      style={{ background: isDone ? GREENX : "#fff", color: isDone ? GOLDW : INK, border: `2.5px solid ${isDone ? "#0e3322" : firstTodo ? GOLDW : LINE}`, boxShadow: firstTodo ? "0 0 0 6px rgba(233,169,59,.25)" : "0 2px 8px rgba(18,55,42,.1)" }}>
                      {isDone ? <Check size={26} strokeWidth={3.4} /> : <Icon size={23} />}
                    </motion.button>
                    <div className="pointer-events-none absolute top-1/2 w-[112px] -translate-y-1/2" style={{ [left ? "right" : "left"]: "calc(100% + 10px)", textAlign: left ? "right" : "left" } as any}>
                      <p className="text-[10.5px] font-bold" style={{ color: MUTED }}>{t(`Stage ${k + 1}`, `المرحلة ${k + 1}`)}</p>
                      <p className="text-[14px] font-bold leading-tight" style={{ fontFamily: SERIF }}>{t(STAGES[k].en, STAGES[k].ar)}</p>
                      <p className="text-[11px] font-extrabold" style={{ color: "#a9731a" }}>{sc !== undefined ? `${sc}%` : `+${task.xp} XP`}</p>
                    </div>
                  </div>
                );
              })}
              {/* the flag at the top of the mini road: the day is complete */}
              <div className="absolute z-[2] text-center" style={{ left: "50%", top: `${(my(4) / MH) * 100}%`, transform: "translate(-50%,-50%)" }}>
                <span className="mx-auto flex items-center justify-center rounded-full" style={{ width: MNODE, height: MNODE, background: allDone ? `radial-gradient(circle at 35% 30%,#ffe9a8,${GOLDW})` : "#fff", border: `2.5px solid ${allDone ? "#fff" : LINE}`, boxShadow: allDone ? "0 0 22px rgba(233,169,59,.7)" : undefined }}>
                  <Flag size={24} color={allDone ? "#7c4a12" : INK} fill={allDone ? "#7c4a12" : "none"} />
                </span>
                <span className="mt-1 block text-[12px] font-bold" style={{ fontFamily: SERIF }}>{allDone ? t("Day complete!", "اكتمل اليوم!") : t(`Finish all 4 stages`, `أنجز المراحل الأربع`)}</span>
              </div>
            </div>
          </>
        ) : (
          <div className="mt-4">
            <MemoStage key={stage} day={day.day} track={STAGE_TRACK[stage] as Track} taskId={day.tasks[stage].id} items={itemsByStage[stage]}
              done={taskDone(stage)} best={scores[`${day.day}-${STAGE_TRACK[stage]}`]} canEdit={canEdit} toggle={toggle} saveScore={saveScore}
              onBack={() => setStage(null)} t={t} />
          </div>
        )}
      </div>
    </motion.div>
  );
}
