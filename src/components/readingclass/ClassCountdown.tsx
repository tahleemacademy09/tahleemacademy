import { useEffect, useState } from "react";
import { countdownParts } from "@/lib/readingClass";

export function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

const pad = (n: number) => String(n).padStart(2, "0");

/** Days / hours / minutes / seconds boxes counting down to `targetMs`. */
export default function ClassCountdown({ targetMs, labels }: { targetMs: number; labels: [string, string, string, string] }) {
  const now = useNow();
  const p = countdownParts(targetMs - now);
  const vals = [p.d, p.h, p.m, p.s];
  return (
    <div className="grid grid-cols-4 gap-1.5 text-center" dir="ltr" role="timer" aria-live="off">
      {vals.map((v, i) => (
        <div key={i} className="rounded-xl px-1 py-2" style={{ background: "rgba(0,0,0,.28)", border: "1px solid rgba(255,255,255,.14)" }}>
          <div className="font-mono text-2xl font-black text-amber-200 sm:text-3xl">{i === 0 ? v : pad(v)}</div>
          <div className="mt-1 text-[11px] font-bold uppercase tracking-wide text-emerald-100/80">{labels[i]}</div>
        </div>
      ))}
    </div>
  );
}
