import { useEffect, useMemo, useState } from "react";
import { getGlyphPage, loadGlyphFont, type GlyphLine } from "@/components/quran/mushafGlyphs";
import QcfMushafReveal from "@/components/hifdh/QcfMushafReveal";
import { buildQcfPlanRanges, rangesOf, type QcfPlan } from "@/lib/qcfPlan";
import { initialState, type RevealState } from "@/lib/revealEngine";

/**
 * Static preview of a printed Mushaf page using the exact same QCF glyph/font
 * renderer as DailyReadReveal. This keeps the pre-recitation page visually
 * consistent with the word-by-word Reveal screen.
 */
export default function QcfMushafStaticPage({ page }: { page: number }) {
  const [lines, setLines] = useState<GlyphLine[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let alive = true;
    setLines(null);
    setError(false);

    (async () => {
      try {
        const [pageLines] = await Promise.all([getGlyphPage(page), loadGlyphFont(page)]);
        if (!pageLines?.length) throw new Error("Mushaf page unavailable");
        if (alive) setLines(pageLines);
      } catch {
        if (alive) setError(true);
      }
    })();

    return () => { alive = false; };
  }, [page]);

  const plan: QcfPlan | null = useMemo(() => {
    if (!lines) return null;
    const versePairs = lines.flatMap((line) =>
      line.type === "text"
        ? line.words.filter((word) => word.kind === "word").map((word) => ({ surah: word.surah, ayah: word.ayah }))
        : [],
    );
    const ranges = rangesOf(versePairs);
    return ranges.length ? buildQcfPlanRanges([lines], ranges) : null;
  }, [lines]);

  const view: RevealState | null = useMemo(
    () => plan ? initialState(plan.words.length) : null,
    [plan],
  );

  if (error) {
    return <div style={{ height: "100%", display: "grid", placeItems: "center", padding: 20, textAlign: "center", color: "#9ca3af", fontSize: 13 }}>
      The Mushaf page could not be loaded. Check your connection and try again.
    </div>;
  }

  if (!lines || !plan || !view) {
    return <div style={{ height: "100%", display: "grid", placeItems: "center", color: "#6b7280", fontSize: 13 }}>
      Preparing the Mushaf page…
    </div>;
  }

  return (
    <div style={{ position: "relative", width: "100%", height: "100%", minHeight: 0, overflow: "hidden", background: "#fffdf8" }}>
      <QcfMushafReveal
        pageNumbers={[page]}
        pages={[lines]}
        plan={plan}
        view={view}
        started={false}
        showAll
        mode="word"
        hintOn={false}
        peeked={new Set<number>()}
        onPeek={() => {}}
        fit
      />
    </div>
  );
}
