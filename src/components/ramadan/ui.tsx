import type { ReactNode } from "react";
import { Check, Info, AlertCircle } from "lucide-react";

/* One look for every Ramadan / Hifdh admin screen: cream paper, deep-green ink, a thread of gold. */
export const C = { paper: "#f6f1e3", ink: "#12372a", green: "#14452f", greenD: "#0b3524", gold: "#e9a93b", goldD: "#a9731a", line: "#e7dfc8", muted: "#6b7280", soft: "#e8f1ea" };
export const SERIF = "'Playfair Display','Fraunces',Georgia,'Times New Roman',serif";

export const inputCls = "h-11 w-full rounded-xl border border-[#e2d9bd] bg-white px-3 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20";
export const areaCls = "min-h-24 w-full rounded-xl border border-[#e2d9bd] bg-white p-3 text-sm text-gray-900 outline-none transition placeholder:text-gray-400 focus:border-emerald-700 focus:ring-2 focus:ring-emerald-700/20";
export const btnPrimary = "inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[#14452f] px-4 py-2 text-sm font-extrabold text-white shadow-sm transition active:scale-[0.98] disabled:opacity-50";
export const btnGhost = "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl border border-[#d9ceab] bg-white px-4 py-2 text-sm font-bold text-[#12372a] transition active:scale-[0.98] disabled:opacity-50";

/** dark green banner that opens every tool */
export function Hero({ icon, eyebrow, title, sub, right }: { icon: ReactNode; eyebrow?: string; title: string; sub?: string; right?: ReactNode }) {
  return (
    <div className="relative overflow-hidden rounded-3xl p-5 text-white" style={{ background: "linear-gradient(155deg,#0b3524 0%,#14532d 65%,#1b6b46 100%)", boxShadow: "0 12px 28px rgba(18,55,42,.25)" }}>
      <span aria-hidden className="pointer-events-none absolute -end-10 -top-12 h-40 w-40 rounded-full" style={{ border: "24px solid rgba(233,169,59,.10)" }} />
      <div className="relative flex items-center gap-3.5">
        <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl" style={{ background: "rgba(255,255,255,.14)", border: "1px solid rgba(255,255,255,.18)" }}>{icon}</span>
        <div className="min-w-0 flex-1">
          {eyebrow && <p className="text-[10.5px] font-extrabold uppercase tracking-[.16em]" style={{ color: "#f3d58a" }}>{eyebrow}</p>}
          <h1 className="text-[22px] font-bold leading-tight" style={{ fontFamily: SERIF }}>{title}</h1>
          {sub && <p className="mt-0.5 text-[12.5px] leading-snug" style={{ color: "rgba(255,255,255,.78)" }}>{sub}</p>}
        </div>
        {right}
      </div>
    </div>
  );
}

/** a white card with a numbered/iconed title */
export function Panel({ step, title, hint, right, children }: { step?: number | ReactNode; title: string; hint?: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-3xl border bg-white p-4 shadow-sm" style={{ borderColor: C.line }}>
      <header className="mb-3 flex items-start gap-3">
        {step !== undefined && <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[13px] font-black" style={{ background: C.soft, color: C.green }}>{step}</span>}
        <div className="min-w-0 flex-1">
          <h3 className="text-[16px] font-bold leading-tight" style={{ color: C.ink, fontFamily: SERIF }}>{title}</h3>
          {hint && <p className="mt-0.5 text-[12px] leading-snug text-gray-500">{hint}</p>}
        </div>
        {right}
      </header>
      <div className="space-y-3">{children}</div>
    </section>
  );
}

export function Field({ label, hint, children, className = "" }: { label: string; hint?: string; children: ReactNode; className?: string }) {
  return (
    <label className={`block ${className}`}>
      <span className="mb-1 block text-[11.5px] font-extrabold uppercase tracking-wide text-gray-500">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-gray-400">{hint}</span>}
    </label>
  );
}

export function StatusPill({ on, onLabel, offLabel }: { on: boolean; onLabel: string; offLabel: string }) {
  return (
    <span className="inline-flex shrink-0 items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-extrabold" style={on ? { background: "#dcefe2", color: "#14532d" } : { background: "#fdf1d3", color: "#8a5a0a" }}>
      {on && <Check size={11} strokeWidth={3.4} />} {on ? onLabel : offLabel}
    </span>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "error" | "ok"; children: ReactNode }) {
  const m = { info: ["#fdf6e3", "#8a5a0a", "#f1e2b4"], error: ["#fef2f2", "#991b1b", "#fecaca"], ok: ["#e8f5ec", "#14532d", "#bfe0c9"] }[tone];
  const Icon = tone === "error" ? AlertCircle : tone === "ok" ? Check : Info;
  return (
    <div role={tone === "error" ? "alert" : "status"} className="flex items-start gap-2.5 rounded-2xl border p-3 text-[12.5px] leading-relaxed" style={{ background: m[0], color: m[1], borderColor: m[2] }}>
      <Icon size={16} className="mt-0.5 shrink-0" /> <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}

export function Tabs<T extends string>({ value, onChange, items }: { value: T; onChange: (v: T) => void; items: [T, string][] }) {
  return (
    <div role="tablist" className="grid gap-1 rounded-2xl p-1" style={{ background: "#ece4cc", gridTemplateColumns: `repeat(${items.length},1fr)` }}>
      {items.map(([id, label]) => (
        <button key={id} role="tab" aria-selected={value === id} onClick={() => onChange(id)} className="h-10 rounded-xl text-sm font-extrabold transition" style={value === id ? { background: C.green, color: "#fff", boxShadow: "0 2px 8px rgba(20,69,47,.3)" } : { color: "#5b523a" }}>{label}</button>
      ))}
    </div>
  );
}
