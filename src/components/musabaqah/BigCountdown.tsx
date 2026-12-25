/*
  Shared Musabaqah countdown for the student Register page,
  Waiting Room, and admin Event Detail.
*/
import { useEffect, useRef, useState } from "react";
import { formatCountdownParts } from "@/lib/musabaqahTiming";

export default function BigCountdown({
  targetMs,
  onArrive,
  color = "#c9a84c",
  label,
}: {
  targetMs: number;
  onArrive?: () => void;
  color?: string;
  label?: string;
}) {
  const [now, setNow] = useState(() => Date.now());
  const firedRef = useRef(false);

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (!firedRef.current && now >= targetMs) {
      firedRef.current = true;
      onArrive?.();
    }
  }, [now, targetMs, onArrive]);

  const parts = formatCountdownParts(targetMs - now);
  const units = [
    { value: parts.days, short: "DAYS" },
    { value: parts.hours, short: "HOURS" },
    { value: parts.minutes, short: "MINUTES" },
    { value: parts.seconds, short: "SECONDS" },
  ];

  return (
    <div style={{ textAlign: "center", width: "100%" }}>
      {label && <p style={{ color: "rgba(255,255,255,0.65)", fontSize: 13, margin: "0 0 10px" }}>{label}</p>}
      <div
        style={{
          display: "grid",
          gridTemplateColumns: "repeat(4, minmax(0, 1fr))",
          gap: "clamp(3px, 1.5vw, 10px)",
          width: "100%",
          maxWidth: 460,
          margin: "0 auto",
        }}
      >
        {units.map((unit) => (
          <div
            key={unit.short}
            style={{
              minWidth: 0,
              padding: "clamp(7px, 2.2vw, 13px) 1px",
              border: "1px solid rgba(201,168,76,0.28)",
              borderRadius: 12,
              background: "rgba(255,255,255,0.06)",
            }}
          >
            <div
              style={{
                color,
                fontWeight: 900,
                fontFamily: "monospace",
                fontVariantNumeric: "tabular-nums",
                fontSize: "clamp(18px, 5.5vw, 34px)",
                lineHeight: 1.15,
              }}
            >
              {String(unit.value).padStart(2, "0")}
            </div>
            <div style={{ color: "rgba(255,255,255,0.62)", fontSize: "clamp(7px, 1.8vw, 10px)", fontWeight: 700, letterSpacing: "0.02em", marginTop: 5, whiteSpace: "nowrap" }}>
              {unit.short}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
