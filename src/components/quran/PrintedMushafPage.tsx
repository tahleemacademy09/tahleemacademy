import { useEffect, useRef, useState } from "react";

type PrintedMushafPageProps = {
  page: number;
  selected?: { surah: number; ayah: number } | null;
  highlight?: { surah: number; ayah: number } | null;
  onAyahClick?: (surah: number, ayah: number) => void;
};

const PAGE_CDN = "https://cdn.quran.ws/svg/pages/v1.1.1/hafs-kfqc";
const padPage = (page: number) => String(page).padStart(3, "0");

export default function PrintedMushafPage({
  page,
  selected = null,
  highlight = null,
  onAyahClick,
}: PrintedMushafPageProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const clickRef = useRef(onAyahClick);
  const [markup, setMarkup] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => { clickRef.current = onAyahClick; }, [onAyahClick]);

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    setLoading(true);
    setError("");
    setMarkup("");

    fetch(`${PAGE_CDN}/${padPage(page)}.svg`, {
      signal: controller.signal,
      cache: "force-cache",
    })
      .then((response) => {
        if (!response.ok) throw new Error(`Page unavailable (${response.status})`);
        return response.text();
      })
      .then((svg) => {
        if (active) setMarkup(svg);
      })
      .catch((cause: unknown) => {
        if (!active || controller.signal.aborted) return;
        setError(cause instanceof Error ? cause.message : "Unable to load this Mushaf page.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [page]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    if (!markup) {
      host.innerHTML = "";
      return;
    }

    host.innerHTML = markup;
    const root = host.querySelector("svg");
    if (!root) {
      setError("The Mushaf page source returned an invalid page.");
      return;
    }

    root.setAttribute("role", "img");
    root.setAttribute("aria-label", `Madinah Mushaf page ${page}`);
    root.setAttribute("preserveAspectRatio", "xMidYMid meet");
    root.style.cssText = "display:block;width:100%;height:auto;max-width:none;margin:0 auto;";

    // The publisher's first two pages use a shared opening-spread viewBox.
    // Fit the actual ink so those pages do not appear tiny on a phone.
    const fitFrame = window.requestAnimationFrame(() => {
      try {
        const bounds = root.getBBox();
        if (bounds.width > 0 && bounds.height > 0) {
          const pad = Math.max(bounds.width, bounds.height) * 0.018;
          root.setAttribute(
            "viewBox",
            `${bounds.x - pad} ${bounds.y - pad} ${bounds.width + pad * 2} ${bounds.height + pad * 2}`,
          );
        }
      } catch {
        // Keep the publisher-supplied viewBox if measurement is unavailable.
      }
    });

    // Keep the transparent verse hit regions interactive above the printed ink.
    root.querySelector("#content")?.setAttribute("pointer-events", "none");
    root.querySelector("#ayah_markers")?.setAttribute("pointer-events", "none");

    const paths = Array.from(root.querySelectorAll<SVGPathElement>(".ayahPolygon"));
    const handleClick = (event: Event) => {
      const target = event.currentTarget as SVGPathElement;
      const surah = Number(target.getAttribute("surah"));
      const ayah = Number(target.getAttribute("ayah"));
      if (Number.isInteger(surah) && surah > 0 && Number.isInteger(ayah) && ayah > 0) {
        clickRef.current?.(surah, ayah);
      }
    };

    paths.forEach((path) => {
      path.style.cursor = "pointer";
      path.addEventListener("click", handleClick);
    });

    return () => {
      window.cancelAnimationFrame(fitFrame);
      paths.forEach((path) => path.removeEventListener("click", handleClick));
      host.innerHTML = "";
    };
  }, [markup, page]);

  useEffect(() => {
    const root = hostRef.current?.querySelector("svg");
    if (!root) return;
    const active = highlight ?? selected;
    root.querySelectorAll<SVGPathElement>(".ayahPolygon").forEach((path) => {
      const isActive =
        active != null &&
        Number(path.getAttribute("surah")) === active.surah &&
        Number(path.getAttribute("ayah")) === active.ayah;
      path.setAttribute("fill", "#D6AD64");
      path.setAttribute("fill-opacity", isActive ? "0.38" : "0");
    });
  }, [markup, selected, highlight]);

  return (
    <div
      style={{
        width: "100%",
        maxWidth: "none",
        minHeight: "100%",
        margin: 0,
        padding: 0,
        background: "#fefdf7",
      }}
    >
      {loading && (
        <div role="status" style={{ padding: 24, textAlign: "center", color: "#66736a", fontSize: 13 }}>
          Loading printed Mushaf page…
        </div>
      )}
      {error && (
        <div role="alert" style={{ padding: 24, textAlign: "center", color: "#8a3b32", fontSize: 13 }}>
          {error}
        </div>
      )}
      <div ref={hostRef} style={{ width: "100%", maxWidth: "none", lineHeight: 0, background: "#fefdf7" }} />
    </div>
  );
}
