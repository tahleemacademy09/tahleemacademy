import { useEffect, useMemo, useRef, useState } from "react";
import { Q_ARABIC_FONT } from "./quranReaderTokens";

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
};

const PAGE_CDN = "https://cdn.quran.ws/svg/pages/v1.1.1/hafs-kfqc";
const padPage = (page: number) => String(page).padStart(3, "0");
const svgMemoryCache = new Map<number, string>();
const SVG_CACHE_NAME = "tahleem-mushaf-pages-v2";
async function loadMushafSvg(page: number, signal?: AbortSignal): Promise<string> {
  const cached = svgMemoryCache.get(page);
  if (cached) return cached;
  const url = `${PAGE_CDN}/${padPage(page)}.svg`;
  if ("caches" in window) {
    try {
      const cache = await caches.open(SVG_CACHE_NAME);
      const response = await cache.match(url);
      if (response) {
        const svg = await response.text();
        svgMemoryCache.set(page, svg);
        return svg;
      }
    } catch { /* Continue with network when Cache API is unavailable. */ }
  }
  const response = await fetch(url, { signal, cache: "force-cache" });
  if (!response.ok) throw new Error(`Page unavailable (${response.status})`);
  const svg = await response.text();
  svgMemoryCache.set(page, svg);
  if ("caches" in window) {
    caches.open(SVG_CACHE_NAME).then(cache => cache.put(url, new Response(svg, {
      headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=31536000, immutable" },
    }))).catch(() => {});
  }
  return svg;
}
function warmMushafSvg(page: number) {
  if (page >= 1 && page <= 604 && !svgMemoryCache.has(page)) loadMushafSvg(page).catch(() => {});
}

// A printed Madinah Mushaf page is ~0.70 wide : 1 tall (frame included).
const PAGE_ASPECT = 0.7;
// The text block may stretch / squeeze a little so the frame can touch every
// edge of a tall phone without visibly distorting the letters.
const MAX_STRETCH = 1.2;
const MIN_SQUEEZE = 0.9;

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
      {/* header: Juz' (right) and Surah name(s) (left) */}
      {pill(w - t * 1.2 - rightW, rightW, juz)}
      {pill(t * 1.2, leftW, names)}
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
}: PrintedMushafPageProps) {
  const boxRef = useRef<HTMLDivElement | null>(null);
  const hostRef = useRef<HTMLDivElement | null>(null);
  const clickRef = useRef(onAyahClick);
  const [markup, setMarkup] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [boxW, setBoxW] = useState(0);
  const [ink, setInk] = useState<Ink | null>(null);
  const [zoom, setZoom] = useState(1);
  const pinchRef = useRef<{ distance: number; zoom: number } | null>(null);

  useEffect(() => { clickRef.current = onAyahClick; }, [onAyahClick]);

  // measure available width
  useEffect(() => {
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
    const controller = new AbortController();
    let active = true;
    setLoading(!svgMemoryCache.has(page));
    setError("");
    setInk(null);

    loadMushafSvg(page, controller.signal)
      .then((svg) => { if (active) setMarkup(svg); })
      .catch((cause: unknown) => {
        if (!active || controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : "Unable to load this Mushaf page.");
      })
      .finally(() => { if (active) setLoading(false); });

    return () => { active = false; controller.abort(); };
  }, [page]);

  // Warm adjacent pages in the background so normal page turns use local cache.
  useEffect(() => {
    const warm = () => { warmMushafSvg(page - 1); warmMushafSvg(page + 1); };
    const timer = window.setTimeout(warm, 120);
    return () => window.clearTimeout(timer);
  }, [page]);

  // inject the SVG, measure its real ink box, wire up verse taps
  useEffect(() => {
    const host = hostRef.current;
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
        const pad = Math.max(x1 - x0, y1 - y0) * 0.012;
        box = { x: x0 - pad, y: y0 - pad, w: x1 - x0 + 2 * pad, h: y1 - y0 + 2 * pad, selfFramed: false };
      }
    } catch { /* keep full viewBox */ }
    root.setAttribute("viewBox", `${box.x} ${box.y} ${box.w} ${box.h}`);
    root.setAttribute("preserveAspectRatio", "none");
    root.style.cssText = "display:block;width:100%;height:100%;max-width:none;background:transparent;";
    setInk(box);

    const paths = Array.from(root.querySelectorAll<SVGPathElement>(".ayahPolygon"));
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
  }, [markup, page]);

  // highlight selected / playing ayah
  useEffect(() => {
    const root = hostRef.current?.querySelector("svg");
    if (!root) return;
    const active = highlight ?? selected;
    root.querySelectorAll<SVGPathElement>(".ayahPolygon").forEach((path) => {
      const isActive = active != null &&
        Number(path.getAttribute("surah")) === active.surah &&
        Number(path.getAttribute("ayah")) === active.ayah;
      path.setAttribute("fill", "#D6AD64");
      path.setAttribute("fill-opacity", isActive ? "0.38" : "0");
    });
  }, [markup, ink, selected, highlight]);

  // ── layout ─────────────────────────────────────────────────────────────
  const layout = useMemo(() => {
    if (!boxW) return null;
    const pageH = height && height > 0 ? height : boxW / PAGE_ASPECT;
    // wide screens: keep a page-shaped sheet in the middle instead of a giant stretched one
    const pageW = Math.min(boxW, pageH * PAGE_ASPECT * MAX_STRETCH);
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
    const pad = panelW * 0.03;
    const availW = panelW - 2 * pad;
    const availH = panelH - 2 * pad;
    const aspect = ink ? ink.w / ink.h : PAGE_ASPECT;
    const naturalH = availW / aspect;
    const s = availH / naturalH;
    let w = availW;
    let h: number;
    if (s < MIN_SQUEEZE) { h = availH; w = (availH * aspect) / MIN_SQUEEZE; }
    else h = naturalH * Math.min(s, MAX_STRETCH);
    const x = t + pad + (availW - w) / 2;
    const y = top + pad + (availH - h) / 2;
    return { pageW, pageH, left, t, top, bottom, host: { x, y, w, h }, drawFrame: true };
  }, [boxW, height, ink, frame]);

  const juzLabel = `الجزء ${JUZ_AR[juzOfPage(page) - 1]}`;
  const names = surahNames.map((n) => (n.startsWith("سورة") ? n : `سورة ${n}`)).join("  ");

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
            ref={hostRef}
            style={{
              position: "absolute", left: layout.host.x, top: layout.host.y,
              width: layout.host.w, height: layout.host.h, lineHeight: 0,
            }}
          />
        </div>
      )}
      <div style={{ position: "absolute", right: 8, top: 8, zIndex: 8, display: "flex", gap: 4, padding: 4, borderRadius: 18, background: "rgba(255,253,246,.94)", boxShadow: "0 1px 5px rgba(0,0,0,.18)" }}>
        <button type="button" aria-label="Zoom out" onClick={() => setZoom(v => Math.max(1, +(v - .25).toFixed(2)))} style={{ width: 30, height: 30, border: 0, borderRadius: 16, background: "#f1e6cf", color: INK, fontSize: 20 }}>−</button>
        <button type="button" aria-label="Zoom in" onClick={() => setZoom(v => Math.min(3, +(v + .25).toFixed(2)))} style={{ width: 30, height: 30, border: 0, borderRadius: 16, background: "#f1e6cf", color: INK, fontSize: 20 }}>+</button>
        {zoom > 1.01 && <button type="button" onClick={() => setZoom(1)} style={{ padding: "0 8px", border: 0, borderRadius: 16, background: "#f1e6cf", color: INK, fontSize: 11 }}>Fit</button>}
      </div>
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
