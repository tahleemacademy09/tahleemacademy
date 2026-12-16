// The memorisation view: the printed Mushaf page with only the assigned verses showing. Tap a verse to hear it.
import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Pause, Play } from "lucide-react";
import { getGlyphPage, loadGlyphFont, type GlyphLine } from "@/components/quran/mushafGlyphs";
import { buildQcfPlanRanges, rangesOf } from "@/lib/qcfPlan";
import { initialState } from "@/lib/revealEngine";
import { audioUrl } from "./surahData";
import QcfMushafReveal from "./QcfMushafReveal";

export default function PortionStudy({ pages, ranges }: { pages: number[]; ranges: { surah: number; from: number; to: number }[] }) {
  const verses = useMemo(() => ranges.flatMap(r => Array.from({ length: r.to - r.from + 1 }, (_, i) => ({ surah: r.surah, ayah: r.from + i }))), [ranges]);
  const [lines, setLines] = useState<GlyphLine[][] | null>(null);
  const [failed, setFailed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [activeVerse, setActiveVerse] = useState<{ surah:number; ayah:number } | null>(null);
  const audio = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    let off = false;
    Promise.all(pages.map(async p => (await Promise.all([getGlyphPage(p), loadGlyphFont(p)]))[0]))
      .then(got => { if (!off) got.every(g => g?.length) ? setLines(got as GlyphLine[][]) : setFailed(true); })
      .catch(() => { if (!off) setFailed(true); });
    return () => { off = true; };
  }, [pages.join(",")]); // eslint-disable-line react-hooks/exhaustive-deps

  // leaving this screen (e.g. Start Reciting) must silence the audio before the microphone listens
  useEffect(() => () => { audio.current?.pause(); }, []);

  const stop = () => { audio.current?.pause(); setPlaying(false); setActiveVerse(null); };
  const play = (i: number, chain: boolean) => {
    const v = verses[i];
    if (!v) return stop();
    setActiveVerse(v);
    const a = (audio.current ??= new Audio());
    a.src = audioUrl(v.surah, v.ayah);
    a.onended = () => { if (chain) play(i + 1, true); else { setPlaying(false); setActiveVerse(null); } };
    setPlaying(true);
    a.play().catch(() => setPlaying(false));
  };

  const plan = useMemo(() => (lines ? buildQcfPlanRanges(lines, rangesOf(verses)) : null), [lines, verses]);
  if (failed) return <p style={{ padding: 24, textAlign: "center" }}>The Mushaf page could not be loaded. Check your connection and open it again.</p>;
  if (!lines || !plan) return <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }}><Loader2 className="animate-spin" /></div>;
  return (
    <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column" }}>
      <button onClick={() => (playing ? stop() : play(0, true))} style={{ display: "flex", gap: 8, justifyContent: "center", alignItems: "center", padding: 10, background: "#0f2d1f", color: "#fff", fontWeight: 800, fontSize: 13, border: "none" }}>
        {playing ? <Pause size={15} /> : <Play size={15} />} {playing ? "Stop audio" : "Listen to all, or tap a verse"}
      </button>
      <div style={{ flex: 1, position: "relative" }}>
        <QcfMushafReveal pageNumbers={pages} pages={lines} plan={plan} view={initialState(plan.words.length)} started={false} showAll mode="word"
          hintOn={false} peeked={new Set()} onPeek={() => {}} hideOutside activeVerse={activeVerse} onVerse={(s, a) => play(verses.findIndex(v => v.surah === s && v.ayah === a), false)} />
      </div>
    </div>
  );
}
