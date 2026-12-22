import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Q_ARABIC_FONT } from "./quranReaderTokens";
import { SURAHS } from "@/components/hifdh/surahData";

type PrintedMushafPageProps = {
  page: number;
  selected?: { surah: number; ayah: number } | null;
  highlight?: { surah: number; ayah: number } | null;
  onAyahClick?: (surah: number, ayah: number) => void;
  /** Height (px) of the reading area. The page frame is stretched to cover it edge to edge. */
  height?: number;
  /** Arabic names of the surahs on this page, shown in the header like the printed Mushaf. */
  surahNames?: string[];
  /** Draw the printed ornamental frame + header + page number (default true). */
  frame?: boolean;
  /** Stretch the printed page to the full available width in live-room views. */
  fillWidth?: boolean;
  /** Softly tint every ayah of a surah between from…to (e.g. the verses about to be recited). */
  rangeHighlight?: { surah: number; from: number; to: number } | null;
};

const PAGE_CDN = "https://cdn.quran.ws/svg/pages/v1.1.1/hafs-kfqc";
const padPage = (page: number) => String(page).padStart(3, "0");
const svgMemoryCache = new Map<number, string>();
const SVG_CACHE_NAME = "tahleem-mushaf-pages-v2";
// Requests in progress, shared so a page is never downloaded twice. They are not
// aborted on page turns: a page swiped past still finishes and stays cached.
const inFlight = new Map<number, Promise<string>>();

function loadMushafSvg(page: number): Promise<string> {
  const cached = svgMemoryCache.get(page);
  if (cached) return Promise.resolve(cached);
  let pending = inFlight.get(page);
  if (!pending) {
    pending = fetchMushafSvg(page).finally(() => inFlight.delete(page));
    inFlight.set(page, pending);
  }
  return pending;
}

async function fetchMushafSvg(page: number): Promise<string> {
  const url = `${PAGE_CDN}/${padPage(page)}.svg`;
  let cache: Cache | null = null;
  try {
    cache = await caches.open(SVG_CACHE_NAME);
    const hit = await cache.match(url);
    if (hit) {
      const svg = await hit.text();
      svgMemoryCache.set(page, svg);
      return svg;
    }
  } catch { /* Cache API unavailable: use the network. */ }
  const response = await fetch(url, { cache: "force-cache" });
  if (!response.ok) throw new Error(`Page unavailable (${response.status})`);
  const svg = await response.text();
  svgMemoryCache.set(page, svg);
  cache?.put(url, new Response(svg, { headers: { "Content-Type": "image/svg+xml" } })).catch(() => {});
  return svg;
}

// Download the pages around the reader, nearest first, a few at a time.
const WARM_RADIUS = 8;
let warmQueue: number[] = [];
let warmActive = 0;
function pumpWarmQueue() {
  while (warmActive < 3 && warmQueue.length) {
    const next = warmQueue.shift()!;
    if (svgMemoryCache.has(next)) continue;
    warmActive++;
    loadMushafSvg(next).catch(() => {}).finally(() => { warmActive--; pumpWarmQueue(); });
  }
}
function warmAround(page: number) {
  warmQueue = [];
  for (let d = 1; d <= WARM_RADIUS; d++) {
    for (const p of [page + d, page - d]) if (p >= 1 && p <= 604) warmQueue.push(p);
  }
  pumpWarmQueue();
}

// A printed Madinah Mushaf page is ~0.70 wide : 1 tall (frame included).
const PAGE_ASPECT = 0.7;
// Caps how wide the sheet may get relative to a printed page on wide screens.
const MAX_STRETCH = 1.2;

const PAPER = "#fffdf6";
const OUTER_BG = "#efe3c6";
const INK = "#3a2b1a";
const GOLD = "#b8893b";

const JUZ_AR = [
  "الأول", "الثاني", "الثالث", "الرابع", "الخامس", "السادس", "السابع", "الثامن", "التاسع", "العاشر",
  "الحادي عشر", "الثاني عشر", "الثالث عشر", "الرابع عشر", "الخامس عشر", "السادس عشر", "السابع عشر",
  "الثامن عشر", "التاسع عشر", "العشرون", "الحادي والعشرون", "الثاني والعشرون", "الثالث والعشرون",
  "الرابع والعشرون", "الخامس والعشرون", "السادس والعشرون", "السابع والعشرون", "الثامن والعشرون",
  "التاسع والعشرون", "الثلاثون",
];
const juzOfPage = (p: number) => (p <= 21 ? 1 : Math.min(30, Math.floor((p - 2) / 20) + 1));
const AR_DIGITS = ["٠", "١", "٢", "٣", "٤", "٥", "٦", "٧", "٨", "٩"];
const arNum = (n: number) => String(n).split("").map((d) => AR_DIGITS[Number(d)] ?? d).join("");

type Ink = { x: number; y: number; w: number; h: number; selfFramed: boolean };

/** The printed frame: tiled border band, double rule, header pills and page-number badge. */
function PageFrame({
  w, h, t, top, bottom, juz, names, page,
}: { w: number; h: number; t: number; top: number; bottom: number; juz: string; names: string; page: number }) {
  const px = t; // pattern tile size
  const fs = top * 0.36;
  const pillH = top * 0.62;
  const pillY = (top - pillH) / 2 + t * 0.05;
  const rightW = w * 0.28;
  const leftW = w * 0.5;
  const edge = t * 1.2;
  const badgeW = bottom * 1.5;
  const badgeH = bottom * 0.78;
  const pill = (x: number, width: number, text: string) => {
    // shrink the label so it always sits inside its box
    const avail = width - pillH * 0.9;
    const est = Math.max(1, text.length) * fs * 0.5;
    const size = est > avail ? fs * (avail / est) : fs;
    return (
    <g>
      <rect x={x} y={pillY} width={width} height={pillH} rx={pillH / 2} fill="#fbf3de" stroke={INK} strokeWidth={1.1} />
      <rect x={x + 2.5} y={pillY + 2.5} width={width - 5} height={pillH - 5} rx={(pillH - 5) / 2} fill="none" stroke={GOLD} strokeWidth={0.8} />
      <text
        x={x + width / 2} y={pillY + pillH / 2 - size * 0.1} textAnchor="middle" dominantBaseline="central"
        fontFamily={Q_ARABIC_FONT} fontSize={size} fill={INK} direction="rtl"
        style={{ unicodeBidi: "isolate" }}
      >{text}</text>
    </g>
    );
  };
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={{ position: "absolute", inset: 0, display: "block" }} aria-hidden="true">
      <defs>
        <pattern id="mf-tile" x="0" y="0" width={px} height={px} patternUnits="userSpaceOnUse">
          <rect width={px} height={px} fill="#dcb582" />
          <path d={`M${px / 2} 0 L${px} ${px / 2} L${px / 2} ${px} L0 ${px / 2}Z`} fill="none" stroke="#9a7442" strokeWidth={0.6} />
          <circle cx={px / 2} cy={px / 2} r={px * 0.27} fill="#7452a6" />
          <circle cx={px / 2} cy={px / 2} r={px * 0.12} fill="#f6e8c9" />
          <circle cx={0} cy={0} r={px * 0.09} fill="#2f6f69" />
          <circle cx={px} cy={0} r={px * 0.09} fill="#2f6f69" />
          <circle cx={0} cy={px} r={px * 0.09} fill="#2f6f69" />
          <circle cx={px} cy={px} r={px * 0.09} fill="#2f6f69" />
        </pattern>
      </defs>
      {/* tiled border band — fills the whole sheet, edge to edge */}
      <rect x={0} y={0} width={w} height={h} fill="url(#mf-tile)" />
      <rect x={0.75} y={0.75} width={w - 1.5} height={h - 1.5} fill="none" stroke={INK} strokeWidth={1.5} />
      <rect x={edge * 0.28} y={edge * 0.28} width={w - edge * 0.56} height={h - edge * 0.56} fill="none" stroke={GOLD} strokeWidth={0.9} />
      {/* paper panel */}
      <rect x={t} y={top} width={w - 2 * t} height={h - top - bottom} fill={PAPER} stroke={INK} strokeWidth={1.4} />
      <rect x={t + 3} y={top + 3} width={w - 2 * t - 6} height={h - top - bottom - 6} fill="none" stroke={GOLD} strokeWidth={0.8} />
      {/* header: Juz' cartouche (right) and ornamental Surah title plaque (left) */}
      {pill(w - t * 1.2 - rightW, rightW, juz)}
      <g>
        <path
          d={`M ${t * 1.2 + 9} ${pillY + pillH / 2} Q ${t * 1.2} ${pillY + pillH / 2} ${t * 1.2 + 5} ${pillY + 5} Q ${t * 1.2 + 8} ${pillY} ${t * 1.2 + 18} ${pillY} L ${t * 1.2 + leftW - 18} ${pillY} Q ${t * 1.2 + leftW - 8} ${pillY} ${t * 1.2 + leftW - 5} ${pillY + 5} Q ${t * 1.2 + leftW} ${pillY + pillH / 2} ${t * 1.2 + leftW - 5} ${pillY + pillH - 5} Q ${t * 1.2 + leftW - 8} ${pillY + pillH} ${t * 1.2 + leftW - 18} ${pillY + pillH} L ${t * 1.2 + 18} ${pillY + pillH} Q ${t * 1.2 + 8} ${pillY + pillH} ${t * 1.2 + 5} ${pillY + pillH - 5} Q ${t * 1.2} ${pillY + pillH / 2} ${t * 1.2 + 9} ${pillY + pillH / 2} Z`}
          fill="#fbf3de" stroke={INK} strokeWidth={1.2}
        />
        <path
          d={`M ${t * 1.2 + 17} ${pillY + 4} L ${t * 1.2 + leftW - 17} ${pillY + 4} Q ${t * 1.2 + leftW - 10} ${pillY + 4} ${t * 1.2 + leftW - 9} ${pillY + 10} L ${t * 1.2 + leftW - 9} ${pillY + pillH - 10} Q ${t * 1.2 + leftW - 10} ${pillY + pillH - 4} ${t * 1.2 + leftW - 17} ${pillY + pillH - 4} L ${t * 1.2 + 17} ${pillY + pillH - 4} Q ${t * 1.2 + 10} ${pillY + pillH - 4} ${t * 1.2 + 9} ${pillY + pillH - 10} L ${t * 1.2 + 9} ${pillY + 10} Q ${t * 1.2 + 10} ${pillY + 4} ${t * 1.2 + 17} ${pillY + 4} Z`}
          fill="none" stroke={GOLD} strokeWidth={0.9}
        />
        <path d={`M ${t * 1.2 + 7} ${pillY + pillH / 2} l 5 -4 l 5 4 l -5 4 Z M ${t * 1.2 + leftW - 7} ${pillY + pillH / 2} l -5 -4 l -5 4 l 5 4 Z`} fill={GOLD}/>
        <text
          x={t * 1.2 + leftW / 2} y={pillY + pillH / 2 - fs * 0.1} textAnchor="middle" dominantBaseline="central"
          fontFamily={Q_ARABIC_FONT} fontSize={Math.min(fs, (leftW - 46) / Math.max(1, names.length * 0.52))} fill={INK} direction="rtl"
          style={{ unicodeBidi: "isolate" }}
        >{names}</text>
      </g>
      {/* page number badge */}
      <g>
        <rect x={(w - badgeW) / 2} y={h - bottom + (bottom - badgeH) / 2} width={badgeW} height={badgeH} rx={badgeH / 2} fill="#fbf3de" stroke={INK} strokeWidth={1.1} />
        <text x={w / 2} y={h - bottom / 2} textAnchor="middle" dominantBaseline="central" fontFamily={Q_ARABIC_FONT} fontSize={badgeH * 0.62} fill={INK} fontWeight={700}>
          {arNum(page)}
        </text>
      </g>
    </svg>
  );
}

export default function PrintedMushafPage({
  page,
  selected = null,
  highlight = null,
  onAyahClick,
  height,
  surahNames = [],
  frame = true,
  fillWidth = false,
  rangeHighlight = null,
}: PrintedMushafPageProps) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  // State copy of the host node: the host only mounts once the box has a width,
  // which can be AFTER the SVG arrives, so injection must re-run when it appears.
  const [hostEl, setHostEl] = useState<HTMLDivElement | null>(null);
  const setHost = useCallback((el: HTMLDivElement | null) => { hostRef.current = el; setHostEl(el); }, []);
  const clickRef = useRef(onAyahClick);
  const [markup, setMarkup] = useState(() => svgMemoryCache.get(page) ?? "");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(() => !svgMemoryCache.has(page));
  const [boxW, setBoxW] = useState(0);
  const [ink, setInk] = useState<Ink | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pageSurahs, setPageSurahs] = useState<string[]>([]);
  const pinchRef = useRef<{ distance: number; zoom: number } | null>(null);

  useEffect(() => { clickRef.current = onAyahClick; }, [onAyahClick]);

  // measure available width (before first paint, so cached pages show at once)
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const upd = () => setBoxW(el.clientWidth);
    upd();
    const ro = new ResizeObserver(upd);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // fetch the printed page SVG
  useEffect(() => {
    let active = true;
    setLoading(!svgMemoryCache.has(page));
    setError("");

    loadMushafSvg(page)
      .then((svg) => { if (active) setMarkup(svg); })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : "Unable to load this Mushaf page.");
      })
      .finally(() => {
        if (!active) return;
        setLoading(false);
        warmAround(page); // only after the visible page is in
      });

    return () => { active = false; };
  }, [page]);

  // inject the SVG, measure its real ink box, wire up verse taps
  useLayoutEffect(() => {
    const host = hostEl;
    if (!host) return;
    if (!markup) { host.innerHTML = ""; return; }

    host.innerHTML = markup;
    const root = host.querySelector("svg");
    if (!root) { setError("The Mushaf page source returned an invalid page."); return; }

    root.setAttribute("role", "img");
    root.setAttribute("aria-label", `Madinah Mushaf page ${page}`);
    root.querySelector("#content")?.setAttribute("pointer-events", "none");
    root.querySelector("#ayah_markers")?.setAttribute("pointer-events", "none");

    // page box in user units
    const vbl = root.viewBox?.baseVal;
    const ow = parseFloat(root.getAttribute("width") || "");
    const oh = parseFloat(root.getAttribute("height") || "");
    const vb = vbl && vbl.width > 0
      ? { x: vbl.x, y: vbl.y, w: vbl.width, h: vbl.height }
      : { x: 0, y: 0, w: ow > 0 ? ow : 1000, h: oh > 0 ? oh : 1500 };
    root.removeAttribute("width");
    root.removeAttribute("height");
    root.setAttribute("viewBox", `${vb.x} ${vb.y} ${vb.w} ${vb.h}`);

    // Measure the real ink (glyphs, banners) in root coordinates. Anything that
    // covers ~the whole sheet is a background layer: hide it and ignore it, so it
    // can never hide our frame or fool the measurement.
    let box = { ...vb, selfFramed: false };
    try {
      const inv = root.getScreenCTM()?.inverse();
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
      root.querySelectorAll<SVGGraphicsElement>("path, rect, image, text, use").forEach((el) => {
        if (el.closest("defs, clipPath, mask, pattern")) return;
        let bb: DOMRect;
        try { bb = el.getBBox(); } catch { return; }
        if (!(bb.width > 0 || bb.height > 0)) return;
        const m = el.getScreenCTM();
        if (!inv || !m) return;
        const r = inv.multiply(m);
        const pts = [[bb.x, bb.y], [bb.x + bb.width, bb.y], [bb.x, bb.y + bb.height], [bb.x + bb.width, bb.y + bb.height]]
          .map(([px, py]) => new DOMPoint(px, py).matrixTransform(r));
        const ex0 = Math.min(...pts.map((q) => q.x)), ex1 = Math.max(...pts.map((q) => q.x));
        const ey0 = Math.min(...pts.map((q) => q.y)), ey1 = Math.max(...pts.map((q) => q.y));
        if ((ex1 - ex0) / vb.w > 0.9 && (ey1 - ey0) / vb.h > 0.9) {
          // only a plain <rect> is a background; big paths/groups can be the text itself
          if (el.tagName.toLowerCase() === "rect") { el.style.display = "none"; return; }
        }
        x0 = Math.min(x0, ex0); y0 = Math.min(y0, ey0); x1 = Math.max(x1, ex1); y1 = Math.max(y1, ey1);
      });
      if (x1 - x0 > 10 && y1 - y0 > 10) {
        const pad = Math.max(x1 - x0, y1 - y0) * 0.004;
        box = { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad, selfFramed: false };
      }
    } catch { /* keep full viewBox */ }
    root.setAttribute("viewBox", `${box.x} ${box.y} ${box.w} ${box.h}`);
    root.setAttribute("preserveAspectRatio", "none");
    root.style.cssText = "display:block;width:100%;height:100%;max-width:none;background:transparent;";
    setInk(box);

    const paths = Array.from(root.querySelectorAll<SVGPathElement>(".ayahPolygon"));
    const nums = Array.from(new Set(paths.map((p) => Number(p.getAttribute("surah")))));
    setPageSurahs(nums.map((n) => SURAHS.find((s) => s.num === n)?.nameAr).filter(Boolean) as string[]);

    const handleClick = (event: Event) => {
      const target = event.currentTarget as SVGPathElement;
      const surah = Number(target.getAttribute("surah"));
      const ayah = Number(target.getAttribute("ayah"));
      if (Number.isInteger(surah) && surah > 0 && Number.isInteger(ayah) && ayah > 0) clickRef.current?.(surah, ayah);
    };
    paths.forEach((path) => { path.style.cursor = "pointer"; path.addEventListener("click", handleClick); });

    return () => {
      paths.forEach((path) => path.removeEventListener("click", handleClick));
      host.innerHTML = "";
    };
  }, [markup, page, hostEl]);

  // highlight selected / playing ayah (strong) and the chosen range (soft)
  const rangeKey = rangeHighlight ? `${rangeHighlight.surah}:${rangeHighlight.from}-${rangeHighlight.to}` : "";
  useLayoutEffect(() => {
    const root = hostRef.current?.querySelector("svg");
    if (!root) return;
    const active = highlight ?? selected;
    root.querySelectorAll<SVGPathElement>(".ayahPolygon").forEach((path) => {
      const sN = Number(path.getAttribute("surah")), aN = Number(path.getAttribute("ayah"));
      const isActive = active != null && sN === active.surah && aN === active.ayah;
      const inRange = !!rangeHighlight && sN === rangeHighlight.surah && aN >= rangeHighlight.from && aN <= rangeHighlight.to;
      path.setAttribute("fill", "#D6AD64");
      path.setAttribute("fill-opacity", isActive ? "0.38" : inRange ? "0.24" : "0");
    });
  }, [markup, ink, selected, highlight, rangeKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── layout ─────────────────────────────────────────────────────────────
  const layout = useMemo(() => {
    if (!boxW) return null;
    const pageH = height && height > 0 ? height : boxW / PAGE_ASPECT;
    // wide screens: keep a page-shaped sheet in the middle instead of a giant stretched one
    const pageW = fillWidth ? boxW : Math.min(boxW, pageH * PAGE_ASPECT * MAX_STRETCH);
    const left = (boxW - pageW) / 2;

    const selfFramed = !!ink?.selfFramed || !frame;
    if (selfFramed) {
      return { pageW, pageH, left, t: 0, top: 0, bottom: 0, host: { x: 0, y: 0, w: pageW, h: pageH }, drawFrame: false };
    }
    const t = Math.max(14, Math.min(30, pageW * 0.05));
    const top = t * 1.9;
    const bottom = t * 1.6;
    const panelW = pageW - 2 * t;
    const panelH = pageH - top - bottom;
    // The text block fills the whole panel, just inside the gold inner rule.
    const pad = 5;
    const w = panelW - 2 * pad;
    const h = panelH - 2 * pad;
    const x = t + pad;
    const y = top + pad;
    return { pageW, pageH, left, t, top, bottom, host: { x, y, w, h }, drawFrame: true };
  }, [boxW, height, ink, frame, fillWidth]);

  const juzLabel = `الجزء ${JUZ_AR[juzOfPage(page) - 1]}`;
  const names = (pageSurahs.length ? pageSurahs : surahNames).map((n) => (n.startsWith("سورة") ? n : `سورة ${n}`)).join("  ");

  const touchDistance = (touches: TouchList) => Math.hypot(touches[0].clientX - touches[1].clientX, touches[0].clientY - touches[1].clientY);
  return (
    <div
      ref={boxRef}
      data-mushaf-zoomed={zoom > 1.01 ? "true" : "false"}
      onTouchStart={(event) => { if (event.touches.length === 2) { pinchRef.current = { distance: touchDistance(event.touches), zoom }; event.stopPropagation(); } }}
      onTouchMove={(event) => {
        if (event.touches.length === 2 && pinchRef.current) {
          event.preventDefault(); event.stopPropagation();
          const next = pinchRef.current.zoom * touchDistance(event.touches) / Math.max(1, pinchRef.current.distance);
          setZoom(Math.max(1, Math.min(3, next)));
        }
      }}
      onTouchEnd={(event) => { if (event.touches.length < 2) pinchRef.current = null; }}
      onTouchCancel={() => { pinchRef.current = null; }}
      style={{
        position: "relative", width: "100%", margin: 0, padding: 0, overflow: zoom > 1.01 ? "auto" : "hidden",
        height: layout ? layout.pageH : height || undefined, minHeight: height ? undefined : 200,
        background: OUTER_BG, touchAction: zoom > 1.01 ? "pan-x pan-y" : "pan-y",
      }}
    >
      {layout && (
        <div style={{ position: "absolute", left: layout.left, top: 0, width: layout.pageW, height: layout.pageH, background: PAPER, zoom }}>
          {layout.drawFrame && (
            <PageFrame
              w={layout.pageW} h={layout.pageH} t={layout.t} top={layout.top} bottom={layout.bottom}
              juz={juzLabel} names={names || ""} page={page}
            />
          )}
          <div
            ref={setHost}
            style={{
              position: "absolute", left: layout.host.x, top: layout.host.y,
              width: layout.host.w, height: layout.host.h, lineHeight: 0,
            }}
          />
        </div>
      )}
      {loading && !markup && (
        <div role="status" style={{ position: "absolute", left: 8, bottom: 8, zIndex: 6, padding: "5px 9px", borderRadius: 12, background: "rgba(255,253,246,.92)", color: "#66736a", fontSize: 11 }}>
          Loading page…
        </div>
      )}
      {error && (
        <div role="alert" style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", padding: 24, textAlign: "center", color: "#8a3b32", fontSize: 13 }}>
          {error}
        </div>
      )}
    </div>
  );
}
