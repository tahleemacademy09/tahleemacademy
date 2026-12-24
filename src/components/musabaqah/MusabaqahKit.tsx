/*
  src/components/musabaqah/MusabaqahKit.tsx
  ─────────────────────────────────────────────────────────────
  ONE shared interface for every Musābaqah screen (Qur'an recitation,
  Qur'an quiz, Subject competitions, hubs). Screens only supply content
  (title, Arabic title, items, handlers) and an accent colour — layout,
  background, spacing, buttons and cards are identical everywhere.

  Accent identity (so each competition is recognisable but they feel like
  one family):
    ACCENT.quran   green  – Qur'an recitation + Qur'an quiz
    ACCENT.quiz    gold   – Quiz hub / general
    ACCENT.subject blue   – Subject competitions
*/
import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type ReactNode, type TouchEvent } from "react";
import { Trash2 } from "lucide-react";
import { useLocation } from "react-router-dom";
import { ArrowLeft, ChevronRight, Trophy } from "lucide-react";

export const MK_GOLD = "#c9a84c";
export const MK_GOLD_D = "#8a6b28";
export const MK_BG_DEEP = "#0a1f12";
export const MK_BG = "linear-gradient(160deg,#0f2d1f 0%,#0a1f12 60%,#050f09 100%)";

export const ACCENT = {
  quran: "#4ade80",
  quiz: MK_GOLD,
  subject: "#60a5fa",
} as const;

const FONT = "'Cairo',sans-serif";
const SERIF = "'Playfair Display',serif";

/* ── Shell: full-height green background on every device/layout ───────── */
export function MusabaqahShell({
  children, maxWidth = 640,
}: { children: ReactNode; maxWidth?: number }) {
  const { pathname } = useLocation();
  // Pages rendered inside Student/Teacher/Admin layouts sit in a scroll area
  // that reserves bottom-nav padding (pb-24 on mobile). We extend the green
  // over that padding so no light strip is ever visible under the content.
  const inLayout = /^\/(student|teacher|admin)(\/|$)/.test(pathname);

  // Overscroll / short pages: paint the page itself dark green while mounted.
  useEffect(() => {
    const html = document.documentElement, body = document.body;
    const prev = [html.style.background, body.style.background];
    html.style.background = MK_BG_DEEP;
    body.style.background = MK_BG_DEEP;
    return () => { html.style.background = prev[0]; body.style.background = prev[1]; };
  }, []);

  return (
    <>
      <style>{`@import url('https://fonts.googleapis.com/css2?family=Cairo:wght@400;600;700;800;900&family=Playfair+Display:wght@700;900&display=swap');`}</style>
      <div aria-hidden="true" className="pointer-events-none fixed inset-0 z-0" style={{ background: MK_BG }} />
      <div
        className={
          inLayout
            ? "relative z-10 w-full -mb-24 min-h-[calc(100%+6rem)] md:mb-0 md:min-h-full"
            : "relative z-10 w-full min-h-[100dvh]"
        }
        style={{ background: MK_BG, fontFamily: FONT }}
      >
        <div
          className={`mx-auto w-full px-4 pt-5 sm:px-5 sm:pt-7 ${inLayout ? "pb-32 md:pb-10" : "pb-12"}`}
          style={{ maxWidth }}
        >
          {children}
        </div>
      </div>
    </>
  );
}

/* ── Header: back pill + icon tile + title + Arabic + subtitle ────────── */
export function MusabaqahHeader({
  title, arabic, subtitle, icon, accent = MK_GOLD, onBack, backLabel = "Back",
}: {
  title: string; arabic?: string; subtitle?: string; icon?: ReactNode;
  accent?: string; onBack?: () => void; backLabel?: string;
}) {
  return (
    <>
      {onBack && (
        <div className="sticky top-0 z-30 -mx-4 mb-4 px-4 pt-2 pb-2"
          style={{ background: "linear-gradient(180deg,#0a1f12 75%,rgba(10,31,18,0))" }}>
          <button type="button" onClick={onBack}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 py-2 text-sm font-semibold text-white/90 transition hover:bg-white/10"
            style={{ background: "rgba(255,255,255,.08)", borderColor: "rgba(255,255,255,.18)" }}>
            <ArrowLeft size={17} /> {backLabel}
          </button>
        </div>
      )}
      <header className="mb-6 text-center">
        <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-2xl"
          style={{ background: `linear-gradient(135deg,${accent},${accent}aa)`, color: "#0f2d1f", boxShadow: `0 10px 30px ${accent}44` }}>
          {icon ?? <Trophy size={30} />}
        </div>
        <h1 className="text-[28px] font-black leading-tight text-white" style={{ fontFamily: SERIF }}>{title}</h1>
        {arabic && <p className="mt-1 text-lg font-bold" style={{ color: accent }} dir="rtl">{arabic}</p>}
        {subtitle && <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-white/60">{subtitle}</p>}
      </header>
    </>
  );
}

/* ── Buttons ───────────────────────────────────────────────────────────── */
type BtnProps = {
  children?: ReactNode; onClick?: (e: MouseEvent<HTMLButtonElement>) => void;
  variant?: "primary" | "secondary" | "icon"; accent?: string; disabled?: boolean;
  title?: string; grow?: boolean;
};
export function MusabaqahButton({
  children, onClick, variant = "secondary", accent = MK_GOLD, disabled, title, grow = true,
}: BtnProps) {
  const base: CSSProperties = {
    display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
    borderRadius: 14, fontWeight: 800, fontSize: 14, cursor: disabled ? "not-allowed" : "pointer",
    opacity: disabled ? 0.5 : 1, fontFamily: FONT, transition: "transform .12s",
  };
  const style: CSSProperties =
    variant === "primary"
      ? { ...base, flex: grow ? 1 : undefined, padding: "13px 16px", border: "none", color: "#0f2d1f",
          background: `linear-gradient(135deg,${accent},${accent}bb)`, boxShadow: `0 6px 20px ${accent}33` }
      : variant === "icon"
      ? { ...base, padding: "13px 15px", color: "rgba(255,255,255,.6)",
          background: "rgba(255,255,255,.06)", border: "1.5px solid rgba(255,255,255,.12)" }
      : { ...base, flex: grow ? 1 : undefined, padding: "13px 16px", color: "#fff",
          background: "rgba(255,255,255,.07)", border: `1.5px solid ${accent}55` };
  return <button type="button" title={title} disabled={disabled} onClick={onClick} style={style} className="active:scale-[.98]">{children}</button>;
}

export function MusabaqahActionBar({ children }: { children: ReactNode }) {
  return <div className="mb-5 flex gap-2">{children}</div>;
}

/* ── Option card (hub pages) ───────────────────────────────────────────── */
export function MusabaqahOptionCard({
  icon, title, arabic, description, action, accent = MK_GOLD, onClick,
}: {
  icon: ReactNode; title: string; arabic?: string; description?: string;
  action?: string; accent?: string; onClick: () => void;
}) {
  return (
    <button type="button" onClick={onClick}
      className="flex w-full items-center gap-3 rounded-2xl border p-4 text-left transition active:scale-[.99] hover:bg-white/[.08]"
      style={{ background: "rgba(255,255,255,.055)", borderColor: accent + "66" }}>
      <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl"
        style={{ background: accent + "1c", color: accent }}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-extrabold text-white">{title}</span>
        {arabic && <span className="block text-xs" style={{ color: accent }}>{arabic}</span>}
        {description && <span className="mt-1 block text-xs leading-relaxed text-white/60">{description}</span>}
        {action && <span className="mt-2 block text-xs font-bold" style={{ color: accent }}>{action}</span>}
      </span>
      <ChevronRight size={19} className="shrink-0 text-white/50" />
    </button>
  );
}

/* ── Status pill ───────────────────────────────────────────────────────── */
const TONES = {
  live:    { c: "#22c55e", bg: "rgba(34,197,94,.14)" },
  open:    { c: MK_GOLD,  bg: "rgba(201,168,76,.14)" },
  done:    { c: "#60a5fa", bg: "rgba(96,165,250,.14)" },
  draft:   { c: "#94a3b8", bg: "rgba(148,163,184,.14)" },
  warn:    { c: "#fbbf24", bg: "rgba(251,191,36,.14)" },
  danger:  { c: "#f87171", bg: "rgba(248,113,113,.14)" },
} as const;
export type MusabaqahTone = keyof typeof TONES;

export function MusabaqahPill({ label, tone = "draft", children }: { label?: string; tone?: MusabaqahTone; children?: ReactNode }) {
  const t = TONES[tone];
  return (
    <span className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[10px] font-extrabold uppercase tracking-wide"
      style={{ background: t.bg, color: t.c, border: `1px solid ${t.c}55` }}>
      {children}{label}
    </span>
  );
}

/* ── List item (competitions / events / saved quizzes) ─────────────────── */
export function MusabaqahListItem({
  icon, title, pills, subtitle, meta, actions, onClick, onDelete, accent = MK_GOLD, highlight = false, dot = false,
}: {
  icon: ReactNode; title: string; pills?: ReactNode; subtitle?: ReactNode; meta?: ReactNode;
  actions?: ReactNode; onClick?: () => void; onDelete?: () => void; accent?: string; highlight?: boolean; dot?: boolean;
}) {
  const [revealed, setRevealed] = useState(false);
  const touchStart = useRef<number | null>(null);
  const suppressSwipeClick = useRef(false);
  const handleTouchStart = (e: TouchEvent<HTMLDivElement>) => {
    touchStart.current = e.touches[0]?.clientX ?? null;
  };
  const handleTouchEnd = (e: TouchEvent<HTMLDivElement>) => {
    if (touchStart.current === null) return;
    const dx = e.changedTouches[0].clientX - touchStart.current;
    if (dx < -45) {
      suppressSwipeClick.current = true;
      setRevealed(true);
      window.setTimeout(() => { suppressSwipeClick.current = false; }, 450);
    }
    if (dx > 45) setRevealed(false);
    touchStart.current = null;
  };
  return (
    <div className="relative mb-3 overflow-hidden rounded-2xl" onTouchStart={onDelete ? handleTouchStart : undefined} onTouchEnd={onDelete ? handleTouchEnd : undefined}>
      {onDelete && <button type="button" aria-label={`Delete ${title}`} title="Delete competition"
        onClick={(e) => { e.stopPropagation(); setRevealed(false); onDelete(); }}
        className="absolute inset-y-0 right-0 z-20 flex w-[76px] items-center justify-center bg-red-600 text-white transition-opacity"
        style={{ opacity: revealed ? 1 : 0, pointerEvents: revealed ? "auto" : "none" }}>
        <Trash2 size={20} />
      </button>}
      <div role={onClick ? "button" : undefined} tabIndex={onClick ? 0 : undefined} onClick={(e) => { if (suppressSwipeClick.current) { e.preventDefault(); e.stopPropagation(); suppressSwipeClick.current = false; return; } if (revealed) { setRevealed(false); return; } onClick?.(); }}
        className="relative rounded-2xl border p-4 transition-transform duration-200 active:scale-[.99] hover:bg-white/[.07]"
        style={{
          transform: revealed ? "translateX(-76px)" : "translateX(0)",
          background: "rgba(22,61,40,.55)", borderColor: highlight ? accent + "99" : accent + "33",
          boxShadow: highlight ? `0 0 28px ${accent}22` : "none", cursor: onClick ? "pointer" : "default",
        }}>
        <div dir="rtl" style={{display:"flex",alignItems:"center",justifyContent:"flex-start",gap:8,minWidth:0,width:"100%",whiteSpace:"nowrap",overflow:"hidden",marginBottom:10}}>
          <span className="text-[15px] font-extrabold text-white" style={{direction:"rtl",unicodeBidi:"plaintext",whiteSpace:"nowrap",overflow:"hidden",textOverflow:"ellipsis",textAlign:"right",lineHeight:1.5}}>{title}</span>
          {pills}
        </div>
        <div className="flex items-center gap-3 min-w-0">
          <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-xl"
            style={{ background: accent + "1c", color: accent, border: `1.5px solid ${accent}44` }}>
            {icon}
            {dot && <span className="absolute -right-1 -top-1 h-3 w-3 rounded-full border-2" style={{ background: "#ef4444", borderColor: MK_BG_DEEP }} />}
          </span>
          <span className="min-w-0 flex-1">
            {subtitle && <span className="block text-[13px] font-semibold" style={{ color: accent }}>{subtitle}</span>}
            {meta && <span className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-white/55">{meta}</span>}
          </span>
          {actions}
          {onClick && <ChevronRight size={18} className="shrink-0 text-white/40" />}
        </div>
      </div>
    </div>
  );
}

/* small square icon-button used inside list items (stops row click) */
export function MusabaqahIconAction({
  children, onClick, color = "rgba(255,255,255,.55)", title,
}: { children: ReactNode; onClick: (e: MouseEvent<HTMLButtonElement>) => void; color?: string; title?: string }) {
  return (
    <button type="button" title={title} onClick={(e) => { e.stopPropagation(); onClick(e); }}
      className="flex shrink-0 items-center justify-center rounded-lg p-2 transition hover:bg-white/10"
      style={{ color, background: "rgba(255,255,255,.06)", border: "1px solid rgba(255,255,255,.1)" }}>
      {children}
    </button>
  );
}

export function MusabaqahMeta({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return <span className="inline-flex items-center gap-1">{icon}{children}</span>;
}

/* ── Empty / loading states ────────────────────────────────────────────── */
export function MusabaqahEmpty({
  icon, title, hint, children,
}: { icon?: ReactNode; title: string; hint?: string; children?: ReactNode }) {
  return (
    <div className="rounded-2xl border px-6 py-10 text-center"
      style={{ background: "rgba(22,61,40,.45)", borderColor: MK_GOLD + "33" }}>
      <div className="mx-auto mb-3 flex justify-center" style={{ color: MK_GOLD + "88" }}>{icon ?? <Trophy size={38} />}</div>
      <p className="m-0 font-bold text-white/70">{title}</p>
      {hint && <p className="mt-1.5 text-sm text-white/45">{hint}</p>}
      {children && <div className="mt-4 flex justify-center">{children}</div>}
    </div>
  );
}

export function MusabaqahNote({ icon, children }: { icon?: ReactNode; children: ReactNode }) {
  return (
    <div className="mt-2 flex items-start gap-2.5 rounded-xl border px-4 py-3 text-xs leading-relaxed text-white/50"
      style={{ background: "rgba(201,168,76,.06)", borderColor: "rgba(201,168,76,.18)" }}>
      {icon}<p className="m-0">{children}</p>
    </div>
  );
}
