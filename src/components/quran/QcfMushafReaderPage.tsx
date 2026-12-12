import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { getGlyphPage, glyphFontFamily, glyphText, loadGlyphFont, type GlyphLine } from "@/components/quran/mushafGlyphs";
import SurahBanner from "@/components/hifdh/SurahBanner";

const BISMILLAH = "بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ";
const AMIRI = "'Amiri Quran','Amiri','Noto Naskh Arabic',serif";
const ARABIC_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const toArabicDigits = (n: number) => String(n).replace(/\d/g, d => ARABIC_DIGITS[Number(d)]);

type VerseRef = { surah: number; ayah: number };

export default function QcfMushafReaderPage({
  page, height, selected, highlight, onAyahClick,
}: {
  page: number;
  height?: number;
  selected?: VerseRef | null;
  highlight?: VerseRef | null;
  onAyahClick: (surah: number, ayah: number) => void;
}) {
  const [lines, setLines] = useState<GlyphLine[] | null>(null);
  const [error, setError] = useState(false);
  const [width, setWidth] = useState(0);
  const [fontSize, setFontSize] = useState(25);
  const boxRef = useRef<HTMLDivElement>(null);
  const lineRefs = useRef<HTMLDivElement[]>([]);

  useEffect(() => {
    let alive = true;
    setLines(null);
    setError(false);
    Promise.all([getGlyphPage(page), loadGlyphFont(page)]).then(([data]) => {
      if (!alive) return;
      if (!data?.length) throw new Error("QCF page unavailable");
      setLines(data);
    }).catch(() => { if (alive) setError(true); });
    return () => { alive = false; };
  }, [page]);

  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const measure = () => setWidth(el.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", measure);
      return () => window.removeEventListener("resize", measure);
    }
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const family = useMemo(() => glyphFontFamily(page), [page]);

  useLayoutEffect(() => {
    if (!lines || !width) return;
    const frame = requestAnimationFrame(() => {
      let widest = 0;
      lineRefs.current.forEach(el => { if (el) widest = Math.max(widest, el.scrollWidth); });
      if (!widest) return;
      const available = Math.max(120, width - 20);
      const next = Math.max(13, Math.min(42, fontSize * available / widest));
      if (Math.abs(next - fontSize) > 0.25) setFontSize(next);
    });
    return () => cancelAnimationFrame(frame);
  }, [lines, width, fontSize]);

  if (error) return <div style={{ height: "100%", display: "grid", placeItems: "center", padding: 20, textAlign: "center", color: "#9ca3af" }}>The Mushaf page could not be loaded. Please check your connection.</div>;
  if (!lines) return <div style={{ height: "100%", display: "grid", placeItems: "center", color: "#6b7280" }}>Preparing the Mushaf page…</div>;

  return (
    <div ref={boxRef} dir="rtl" lang="ar" style={{ width: "100%", height: height ? height : "100%", minHeight: 0, overflow: "hidden", boxSizing: "border-box", background: "#fffdf8", padding: "4px 8px 2px", display: "flex", flexDirection: "column", justifyContent: "space-evenly", color: "#111" }}>
      {lines.map((line, li) => {
        if (line.type === "surah-header") {
          const name = line.surah ? (line.surah === 1 ? "الفاتحة" : "") : "";
          return <div key={li} style={{ height: "2.35em", flex: "0 0 auto", display: "flex", alignItems: "center", justifyContent: "center", width: "100%" }}>
            <SurahBanner name={name || (line.surah ? (["","الفاتحة","البقرة","آل عمران","النساء","المائدة","الأنعام","الأعراف","الأنفال","التوبة","يونس","هود","يوسف","الرعد","إبراهيم","الحجر","النحل","الإسراء","الكهف","مريم","طه","الأنبياء","الحج","المؤمنون","النور","الفرقان","الشعراء","النمل","القصص","العنكبوت","الروم","لقمان","السجدة","الأحزاب","سبأ","فاطر","يس","الصافات","ص","الزمر","غافر","فصلت","الشورى","الزخرف","الدخان","الجاثية","الأحقاف","محمد","الفتح","الحجرات","ق","الذاريات","الطور","النجم","القمر","الرحمن","الواقعة","الحديد","المجادلة","الحشر","الممتحنة","الصف","الجمعة","المنافقون","التغابن","الطلاق","التحريم","الملك","القلم","الحاقة","المعارج","نوح","الجن","المزمل","المدثر","القيامة","الإنسان","المرسلات","النبأ","النازعات","عبس","التكوير","الانفطار","المطففين","الانشقاق","البروج","الطارق","الأعلى","الغاشية","الفجر"][line.surah] || "") : "")} />
          </div>;
        }
        if (line.type === "basmalah") {
          return <div key={li} style={{ flex: "0 0 auto", textAlign: "center", fontFamily: AMIRI, fontSize: Math.min(fontSize, 26), lineHeight: 1.5, color: "#111" }}>{BISMILLAH}</div>;
        }
        const lineWords = line.words;
        return <div key={li} ref={el => { if (el) lineRefs.current[li] = el; }} style={{ width: "100%", flex: "1 1 0", minHeight: 0, display: "flex", flexDirection: "row", direction: "rtl", alignItems: "center", justifyContent: line.endsSurah ? "center" : "space-between", whiteSpace: "nowrap", fontFamily: family, fontSize, lineHeight: 1.5, overflow: "visible" }}>
          {lineWords.map((word, wi) => {
            const isSelected = selected?.surah === word.surah && selected?.ayah === word.ayah;
            const isCurrent = highlight?.surah === word.surah && highlight?.ayah === word.ayah;
            return <span key={wi} onClick={() => onAyahClick(word.surah, word.ayah)} style={{ cursor: "pointer", display: "inline-block", whiteSpace: "nowrap", borderRadius: 4, padding: "0 1px", background: isCurrent ? "#f5d98b" : isSelected ? "#efe2bd" : "transparent", color: "inherit" }}>{glyphText(word.code)}</span>;
          })}
        </div>;
      })}
      <div style={{ textAlign: "center", fontFamily: AMIRI, fontSize: 12, lineHeight: 1, color: "#8a7a4a", flex: "0 0 auto", paddingTop: 1 }}>{toArabicDigits(page)}</div>
    </div>
  );
}
