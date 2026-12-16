// src/components/ramadan/QcfMushafReveal.tsx
// Printed Madinah Mushaf pages for the live "Read & Reveal" test, drawn with the official per-page QCF fonts:
// every printed line is a row whose words are spread edge to edge, so each word keeps ONE fixed position on its
// line for the whole session — exactly like a physical Quran. Reading never moves a word: unrecited words are
// simply blurred in place and come into focus as they are recited.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { glyphFontFamily, glyphText, type GlyphLine } from "@/components/quran/mushafGlyphs";
import { SURAHS } from "@/components/hifdh/surahData";
import type { RevealState, RevealStatus } from "@/lib/revealEngine";
import type { QcfPlan } from "@/lib/qcfPlan";
import SurahBanner from "@/components/hifdh/SurahBanner";

const GOLD = "#c9a84c";
const AMIRI = "'Amiri Quran','Amiri','Noto Naskh Arabic',serif";
const TINT: Record<Exclude<RevealStatus, "pending" | "ok">, { fg: string; bg: string }> = {
  close:  { fg: "#78350f", bg: "#fef3c7" },
  wrong:  { fg: "#7f1d1d", bg: "#fee2e2" },
  missed: { fg: "#374151", bg: "#e5e7eb" },
};
const toArabicDigits = (n: number) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);
const surahNameAr = (n: number) => SURAHS.find((s) => s.num === n)?.nameAr ?? "";

const BISMILLAH = "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ";
const MIN_GAP = 0.16;        // minimum space between two words, in em
const LINE_H = 1.9;          // printed line height, in em
const LINE_H_FIT = 1.55;     // starting line height when the whole page has to fit on screen
const LH_MIN = 1.4, LH_MAX = 2.9;   // how far the line spacing may stretch / tighten to fill the screen

export default function QcfMushafReveal({
  pageNumbers, pages, plan, view, started, showAll, mode, hintOn, peeked, onPeek, fit = false, peekMode = "tap", showContext = false, concealPage = false, contextVerses, hideOutside = false, onVerse, activeVerse,
}: {
  pageNumbers: number[];            // mushaf page number of each entry in `pages`
  pages: GlyphLine[][];
  plan: QcfPlan;
  view: RevealState;
  started: boolean;
  showAll: boolean;                 // keep the selected verses visible while reciting
  mode: "word" | "ayah";
  hintOn: boolean;
  peeked: Set<number>;
  onPeek: (i: number) => void;
  /** show the WHOLE page at once, static: tighter lines, and the page is scaled down to fit the box (no scrolling) */
  fit?: boolean;
  /** "tap" (default): a tap on a hidden word toggles it open. "longpress": press and hold a hidden word to peek at it. */
  peekMode?: "tap" | "longpress";
  /** Keep the complete printed page readable while the assigned passage reveals word by word. */
  showContext?: boolean;
  /** Completely conceal all non-revealed page text (no blur) for reciter-led test questions. */
  concealPage?: boolean;
  /** Show only the assigned verses; everything else on the page is invisible. */
  hideOutside?: boolean;
  /** Tap on an assigned verse (used to play its audio). */
  onVerse?: (surah: number, ayah: number) => void;
  /** Verse currently being played by a continuous reciter. */
  activeVerse?: { surah: number; ayah: number } | null;
/** With showContext: the ONLY verses outside the assigned passage that stay readable (the verse the reciter just recited).
   *  Every other verse on the page is concealed. When omitted, showContext keeps the whole page readable (old behaviour). */
  contextVerses?: { surah: number; ayah: number }[];
}) {
  const lpTimer = useRef<number | undefined>(undefined);
  const cancelLp = () => { if (lpTimer.current !== undefined) { window.clearTimeout(lpTimer.current); lpTimer.current = undefined; } };
  const startLp = (i: number) => { cancelLp(); lpTimer.current = window.setTimeout(() => { lpTimer.current = undefined; onPeek(i); }, 450); };
  useEffect(() => cancelLp, []);
  const boxRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [fs, setFs] = useState(24);
  const pageRef = useRef<HTMLDivElement>(null);
  const [availH, setAvailH] = useState(0);
  const [k, setK] = useState(1);
  const [fitLh, setFitLh] = useState(LINE_H_FIT);
  const lh = fit ? fitLh : LINE_H;

  useLayoutEffect(() => {
    const el = boxRef.current; if (!el) return;
    const measure = () => { setWidth(Math.max(0, el.clientWidth - 20)); setAvailH(Math.max(0, el.clientHeight - 8)); };
    measure();
    if (typeof ResizeObserver === "undefined") { window.addEventListener("resize", measure); return () => window.removeEventListener("resize", measure); }
    const ro = new ResizeObserver(measure); ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Fit the page to the screen width: the widest printed line (words + minimum gaps) must just fit.
  // Word widths scale linearly with the font size, so one measured correction is enough (repeated until stable).
  useLayoutEffect(() => {
    const el = boxRef.current; if (!el || !width) return;
    let widest = 0;
    el.querySelectorAll<HTMLElement>("[data-line='text']").forEach((row) => {
      const kids = Array.from(row.children) as HTMLElement[];
      const sum = kids.reduce((a, k) => a + k.offsetWidth, 0) + Math.max(0, kids.length - 1) * MIN_GAP * fs;
      if (sum > widest) widest = sum;
    });
    if (!widest) return;
    const next = Math.min(46, Math.max(12, (fs * width) / widest));
    if (Math.abs(next - fs) > 0.25) setFs(next);
  }, [width, fs, pages]);

  // fit mode: the page fills the box exactly. The width fixes the letter size, so the printed LINE SPACING stretches (or, on a very
  // short screen, tightens and finally the whole page scales down) until the last line sits at the bottom — everything on screen, no scrolling.
  useLayoutEffect(() => {
    if (!fit) return;
    const p = pageRef.current; if (!p || !availH) return;
    const h = p.offsetHeight; if (!h) return;
    const ratio = availH / h;
    const nl = Math.min(LH_MAX, Math.max(LH_MIN, fitLh * ratio));
    if (Math.abs(nl - fitLh) > 0.01) setFitLh(nl);
    const nk = fitLh <= LH_MIN + 0.001 && ratio < 1 ? ratio : 1;
    if (Math.abs(nk - k) > 0.004) setK(nk);
  }, [fit, availH, fs, width, pages, plan, k, fitLh]);

  // keep the current word in view while reciting; before starting, show the first selected word
  useEffect(() => {
    if (fit) return;                       // fit mode never scrolls
    const el = boxRef.current?.querySelector(`[data-w="${started ? view.cursor : 0}"]`);
    el?.scrollIntoView({ block: started ? "center" : "start", behavior: started ? "smooth" : "auto" });
  }, [view.cursor, started, pages, fit]);

  const doneAyah = useMemo(() => {
    const m = new Map<number, boolean>();
    if (mode !== "ayah") return m;
    const last = new Map<number, number>();
    plan.words.forEach((w, i) => last.set(w.ayah, i));
    const rem = new Map<number, boolean>();
    plan.words.forEach((w, i) => { if (view.status[i] === "pending") rem.set(w.ayah, true); });
    last.forEach((_, a) => m.set(a, !rem.get(a)));
    return m;
  }, [plan, view.status, mode]);

  const hidden = (ei: number) => {
    if (concealPage && !started) return true;
    if (!started || showAll || peeked.has(ei)) return false;
    if (view.status[ei] === "pending") return true;
    return mode === "ayah" && !doneAyah.get(plan.words[ei].ayah);
  };

  const lineStyle = (centered: boolean): CSSProperties => ({
    display: "flex", flexDirection: "row", direction: "rtl", flexWrap: "nowrap",
    justifyContent: centered ? "center" : "space-between", gap: centered ? `${0.34}em` : 0,
    width, height: `${lh}em`, lineHeight: `${lh}em`, alignItems: "center", margin: "0 auto",
  });

  return (
    <div ref={boxRef} style={fit
      ? { position: "absolute", inset: 0, overflow: "hidden", background: "#fffdf8", padding: "4px 10px", display: "flex", alignItems: "center", justifyContent: "center", touchAction: "none" }
      : { position: "absolute", inset: 0, overflowY: "auto", WebkitOverflowScrolling: "touch", background: "#fffdf8", padding: "10px 10px 30px" }}>
      <div ref={pageRef} style={fit ? { width, flex: "0 0 auto", transform: `scale(${k})`, transformOrigin: "center center" } : { display: "contents" }}>
      {pages.map((lines, pi) => {
        if (!plan.usedPages.has(pi)) return null;
        const pageNo = pageNumbers[pi];
        const family = `${glyphFontFamily(pageNo)}, ${AMIRI}`;
        return (
          <div key={pageNo} dir="rtl" style={fit ? { width, margin: "0 auto", fontSize: fs, color: "#000" } : { width, margin: "0 auto 18px", fontSize: fs, color: "#000", borderBottom: "1px solid #eadfc2", paddingBottom: 10 }}>
            {lines.map((line, li) => {
              if (line.type === "surah-header") {
                return (
                  <div key={li} style={{ ...lineStyle(true), height: `${Math.min(lh, 2.1) * 1.45}em`, justifyContent: "center", fontFamily: AMIRI }}>
                    <SurahBanner name={surahNameAr(line.surah ?? 0).replace(/^سورة\s*/, "")} />
                  </div>
                );
              }
              if (line.type === "basmalah") {
                return <div key={li} style={{ ...lineStyle(true), fontFamily: AMIRI, fontSize: "0.9em", justifyContent: "center" }}>{BISMILLAH}</div>;
              }
              const centered = line.endsSurah || pageNumbers[pi] <= 2;
              return (
                <div key={li} data-line="text" style={lineStyle(centered)}>
                  {line.words.map((w, wi) => {
                    const key = `${pi}:${li}:${wi}`;
                    const ei = plan.idx.get(key);
                    const endIdx = plan.endAfter.get(key);
                    const selected = ei !== undefined || endIdx !== undefined || plan.ungraded.has(key);
                    const isActiveVerse = !!activeVerse && w.surah === activeVerse.surah && w.ayah === activeVerse.ayah;
                    const style: CSSProperties = { flex: "0 0 auto", fontFamily: family, whiteSpace: "nowrap", borderRadius: "0.12em", transition: "filter .25s, background .25s, opacity .25s" };
                    let peekable = false;
                    let dataW: number | undefined;
                    if (!selected) {
                      if (concealPage || hideOutside) style.color = "transparent";
                      else if (showContext && contextVerses) {
                        // only the verse the reciter recited stays visible; later / earlier verses on the page are hidden
                        if (!contextVerses.some((c) => c.surah === w.surah && c.ayah === w.ayah)) style.color = "transparent";
                      }
                      else if (!showContext) { style.filter = "blur(2.5px)"; style.opacity = 0.35; } // other verses on the page
                    } else if (ei !== undefined) {
                      dataW = ei;
                      const st = view.status[ei];
                      const isCur = started && ei === view.cursor;
                      const bad = isCur && view.blocked;
                      if (hidden(ei)) { if (concealPage && !isCur) { style.color = "transparent"; style.filter = "none"; style.opacity = 1; } else { style.filter = "blur(7px)"; style.opacity = 0.55; } peekable = bad || peekMode !== "longpress"; if (peekMode === "longpress" && bad) { style.userSelect = "none"; (style as any).WebkitTouchCallout = "none"; (style as any).WebkitUserSelect = "none"; } }
                      else if (started && !showAll && st !== "pending" && st !== "ok") { style.color = TINT[st as keyof typeof TINT].fg; style.background = TINT[st as keyof typeof TINT].bg; }
                      if (concealPage && st === "pending" && !isCur) { style.color = "transparent"; style.filter = "none"; style.opacity = 1; }
                      if (peeked.has(ei) && st === "pending") style.outline = "2px dashed #d97706";
                      if (isCur) style.background = "#fff2bf";
                      if (bad) { style.background = "#fecaca"; style.outline = "2px solid #dc2626"; }
                    } else if (endIdx !== undefined) {
                      // verse-end sign: appears together with the last word of its verse
                      const shown = !started || showAll || endIdx < 0 || (view.status[endIdx] !== "pending" && !hidden(endIdx));
                      if (!shown) { if (concealPage) { style.color = "transparent"; style.filter = "none"; style.opacity = 1; } else { style.filter = "blur(7px)"; style.opacity = 0.55; } }
                    }
                    if (isActiveVerse) { style.background = "#fff0b3"; style.boxShadow = "0 0 0 1px #d4a72c"; style.borderRadius = "0.16em"; }
                    const isHintWord = ei !== undefined && started && ei === view.cursor && hintOn && hidden(ei);
                    return (
                      <span key={wi} data-w={dataW} onClick={onVerse && selected ? () => onVerse(w.surah, w.ayah) : undefined} {...(peekable && ei !== undefined ? (peekMode === "longpress" ? { onPointerDown: () => startLp(ei), onPointerUp: cancelLp, onPointerLeave: cancelLp, onPointerCancel: cancelLp, onContextMenu: (e: { preventDefault(): void }) => e.preventDefault() } : { onClick: () => onPeek(ei) }) : {})} style={style}>
                        {isHintWord ? <span style={{ fontFamily: AMIRI, color: "#000", filter: "none" }}>{plan.words[ei!].text.slice(0, 2)}…</span> : glyphText(w.code)}
                      </span>
                    );
                  })}
                </div>
              );
            })}
            <div style={{ textAlign: "center", fontFamily: AMIRI, fontSize: "0.5em", color: "#8a7a4a", marginTop: fit ? "0.2em" : 6, lineHeight: 1 }}>{toArabicDigits(pageNo)}</div>
          </div>
        );
      })}
      </div>
    </div>
  );
}
