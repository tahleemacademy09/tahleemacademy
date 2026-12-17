import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import PrintedMushafPage from "./PrintedMushafPage";
import { mvWarmPages } from "@/components/hifdh/MushafPageView";

/**
 * The same page-turning view as the Al-Qur'an reader: full-width printed Madinah Mushaf pages in a strip that
 * follows the finger. Swipe RIGHT = next page (Arabic reading order), swipe LEFT = previous page.
 * `range` softly highlights the ayahs the student is about to recite. Fills its parent's height.
 */
export interface MushafRange { surah: number; from: number; to: number }
const TOTAL = 604, THRESHOLD = 60;

export default function MushafSwipeViewer({ page, onPage, range, dir = "ltr" }: { page: number; onPage: (p: number) => void; range?: MushafRange | null; dir?: string }) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const [boxH, setBoxH] = useState(0);
  const [dragX, setDragX] = useState(0);
  const [settling, setSettling] = useState(false);
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const axis = useRef<"h" | "v" | null>(null);
  const delta = useRef(0);
  const timer = useRef<number | null>(null);

  useLayoutEffect(() => {
    const el = boxRef.current; if (!el) return;
    const upd = () => setBoxH(el.clientHeight);
    upd();
    const ro = new ResizeObserver(upd); ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => { mvWarmPages([page - 1, page, page + 1, page + 2]); }, [page]);
  useEffect(() => () => { if (timer.current != null) clearTimeout(timer.current); }, []);

  const go = useCallback((target: number) => onPage(Math.min(TOTAL, Math.max(1, target))), [onPage]);

  const down = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('[data-mushaf-zoomed="true"]') || timer.current != null) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    start.current = { x: e.clientX, y: e.clientY, id: e.pointerId }; axis.current = null; delta.current = 0;
  };
  const move = (e: React.PointerEvent) => {
    const s = start.current; if (!s || s.id !== e.pointerId) return;
    const dx = e.clientX - s.x, dy = e.clientY - s.y;
    if (axis.current == null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
      axis.current = Math.abs(dx) > Math.abs(dy) * 1.3 ? "h" : "v";
      if (axis.current === "h") e.currentTarget.setPointerCapture(e.pointerId);
    }
    if (axis.current === "h") {
      // do not drag past the first / last page
      const blocked = (dx > 0 && page >= TOTAL) || (dx < 0 && page <= 1);
      delta.current = blocked ? dx * 0.25 : dx; setDragX(delta.current);
    }
  };
  const end = () => {
    const dx = delta.current, horizontal = axis.current === "h";
    start.current = null; axis.current = null; delta.current = 0;
    if (!horizontal) { setDragX(0); return; }
    const W = boxRef.current?.clientWidth || window.innerWidth;
    const turn = dx >= THRESHOLD ? 1 : dx <= -THRESHOLD ? -1 : 0;
    const target = page + turn, can = turn !== 0 && target >= 1 && target <= TOTAL;
    setSettling(true); setDragX(can ? turn * W : 0);
    timer.current = window.setTimeout(() => { timer.current = null; if (can) go(target); setSettling(false); setDragX(0); }, 200);
  };

  const pane = (p: number, side: "cur" | "next" | "prev") => {
    if (p < 1 || p > TOTAL) return null;
    const pos = side === "cur" ? { left: 0 } : side === "next" ? { right: "100%" } : { left: "100%" };
    return (
      <div key={p} aria-hidden={side !== "cur"} style={{ position: "absolute", top: 0, width: "100%", height: boxH || "100%", overflow: "hidden", background: "#fdf8ee", pointerEvents: side === "cur" ? "auto" : "none", ...pos } as React.CSSProperties}>
        <PrintedMushafPage page={p} height={boxH || undefined} rangeHighlight={range ?? null} onAyahClick={() => {}} />
        {side !== "cur" && <div style={{ position: "absolute", top: 0, bottom: 0, [side === "next" ? "right" : "left"]: 0, width: 1, background: "rgba(105,75,35,.55)" }} />}
      </div>
    );
  };
  const moving = dragX !== 0 || settling;
  const flip = dir === "rtl" ? "scaleX(-1)" : undefined;

  return (
    <div ref={boxRef} onPointerDown={down} onPointerMove={move} onPointerUp={end} onPointerCancel={end}
      style={{ position: "relative", flex: 1, minHeight: 0, overflow: "hidden", background: "#fdf8ee", touchAction: "pan-y", cursor: "grab" }}>
      <div style={{ position: "absolute", inset: 0, transform: dragX ? `translate3d(${dragX}px,0,0)` : "none", transition: settling ? "transform .2s ease-out" : "none", willChange: moving ? "transform" : "auto" }}>
        {pane(page, "cur")}
        {moving && pane(page + 1, "next")}
        {moving && pane(page - 1, "prev")}
      </div>
      {/* page controls — for mouse / keyboard users, and as a hint that the page can be turned */}
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 10, display: "flex", justifyContent: "center", pointerEvents: "none", zIndex: 6 }}>
        <div style={{ display: "inline-flex", alignItems: "center", gap: 2, padding: 3, borderRadius: 999, background: "rgba(18,55,42,.88)", color: "#fff", boxShadow: "0 4px 14px rgba(0,0,0,.25)", pointerEvents: "auto", backdropFilter: "blur(6px)" }} dir="ltr">
          <button aria-label="Next page" disabled={page >= TOTAL} onClick={() => go(page + 1)} style={ctl}><ChevronLeft size={18} style={{ transform: flip }} /></button>
          <span style={{ minWidth: 74, textAlign: "center", fontSize: 12, fontWeight: 800, letterSpacing: ".02em" }}>Page {page}</span>
          <button aria-label="Previous page" disabled={page <= 1} onClick={() => go(page - 1)} style={ctl}><ChevronRight size={18} style={{ transform: flip }} /></button>
        </div>
      </div>
    </div>
  );
}
const ctl: React.CSSProperties = { width: 36, height: 34, border: "none", background: "transparent", color: "#fff", display: "grid", placeItems: "center", cursor: "pointer", borderRadius: 999 };
