// Ramadan Mushaf reveal adapter.
// Keeps the existing interactive recitation/grading flow available for Quran assignments.
// The page range is supplied by JourneyDaySheet; RevealText progressively reveals and grades
// the assigned ayahs while the printed-page renderer is not part of this feature's interface.
import RevealText, { type RevealResult } from "./RevealText";
import type { RevealAyah } from "@/lib/revealGrading";

export default function MushafReveal({
  ayahs,
  pageNumbers: _pageNumbers,
  title,
  subtitle,
  onFinish,
  onClose,
}: {
  ayahs: RevealAyah[];
  pageNumbers: number[];
  title: string;
  subtitle: string;
  onFinish: (result: RevealResult) => void;
  onClose: () => void;
}) {
  const parts = ayahs.map((ayah, index) => ({
    n: index + 1,
    text: ayah.text,
  }));

  return (
    <RevealText
      parts={parts}
      title={subtitle ? `${title} · ${subtitle}` : title}
      onFinish={onFinish}
      onClose={onClose}
    />
  );
}
