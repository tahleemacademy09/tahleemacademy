import { useRef, useState } from "react";
import { ChevronRight, Plus, Radio, X, Trash2 } from "lucide-react";
import { card, choice, field, primaryBtn } from "./EditorParts";

export const ExamCard = ({ title, published, meta, teacher, scoreLabel, onOpen, onGoLive, onDelete }: {
  title: string; published: boolean; meta: string[]; teacher?: string; scoreLabel: string;
  onOpen: () => void; onGoLive: () => void; onDelete: () => void;
}) => {
  const [deleteRevealed, setDeleteRevealed] = useState(false);
  const touchStartX = useRef<number | null>(null);
  return (
    <div className="relative overflow-hidden rounded-2xl">
      <button
        type="button"
        onClick={onDelete}
        aria-label={`Delete ${title}`}
        className="absolute inset-y-0 right-0 flex w-[76px] flex-col items-center justify-center gap-1 bg-red-600 text-xs font-bold text-white"
      >
        <Trash2 size={19} /> Delete
      </button>
      <article
        className="relative overflow-hidden rounded-2xl border border-stone-200 bg-white transition-transform duration-200"
        style={{ transform: deleteRevealed ? "translateX(-76px)" : "translateX(0)" }}
        onTouchStart={e => { touchStartX.current = e.touches[0]?.clientX ?? null; }}
        onTouchEnd={e => {
          if (touchStartX.current === null) return;
          const delta = e.changedTouches[0].clientX - touchStartX.current;
          if (delta < -35) setDeleteRevealed(true);
          if (delta > 35) setDeleteRevealed(false);
          touchStartX.current = null;
        }}
      >
        <div className="flex items-stretch">
          <button onClick={onOpen} className="flex min-w-0 flex-1 items-center gap-3 p-3 text-left active:bg-stone-50">
            <span className="flex h-[58px] w-[58px] shrink-0 flex-col items-center justify-center rounded-xl border border-emerald-100 bg-emerald-50 text-[#064E3B]">
              <span className="text-[10px] font-bold uppercase tracking-wide">{scoreLabel === "/70" ? "Exam" : "Test"}</span>
              <span className="text-xl font-black leading-tight">{scoreLabel}</span>
            </span>
            <span className="min-w-0 flex-1">
              <span className="block truncate text-sm font-bold text-[#064E3B]">{title}</span>
              <span className="mt-1 block text-xs text-stone-500">{meta.join(" · ")}</span>
              {teacher && <span className="mt-1 block truncate text-xs text-stone-500">{teacher}</span>}
            </span>
            <span className={`shrink-0 rounded-full px-2 py-1 text-[10px] font-bold ${published ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
              {published ? "Published" : "Draft"}
            </span>
            <ChevronRight size={17} className="shrink-0 text-stone-400" />
          </button>
        </div>
        {published && (
          <button onClick={onGoLive} className="flex h-10 w-full items-center justify-center gap-2 border-t border-stone-100 text-xs font-bold text-red-600">
            <Radio size={14} /> Go live
          </button>
        )}
      </article>
    </div>
  );
};

export const CreateExamForm = ({ value, onChange, subjects, onCreate, onClose }: {
  value: any; onChange: (v: any) => void; subjects: any[]; onCreate: () => void; onClose: () => void;
}) => (
  <section className={`${card} space-y-3`}>
    <div className="flex items-center justify-between">
      <h2 className="m-0 font-bold text-[#064E3B]">New examination</h2>
      <button onClick={onClose} aria-label="Close" className="grid h-9 w-9 place-items-center rounded-lg text-stone-500"><X size={18} /></button>
    </div>
    <input value={value.title} onChange={e => onChange({ ...value, title: e.target.value })} placeholder="Exam title" aria-label="Exam title" className={field} />
    <select value={value.subject_id} onChange={e => onChange({ ...value, subject_id: e.target.value })} aria-label="Subject" className={field}>
      <option value="">No subject</option>
      {subjects.map(s => <option key={s.id} value={s.id}>{s.title}</option>)}
    </select>
    <div className="flex gap-2">
      {(["test", "exam"] as const).map(t => (
        <button key={t} type="button" onClick={() => onChange({ ...value, type: t })} className={choice(value.type === t)}>
          {t === "test" ? "Test (/30)" : "Exam (/70)"}
        </button>
      ))}
    </div>
    <label className="block text-xs text-stone-500">Passing score (%)
      <input type="number" min="0" max="100" placeholder="50" value={value.passing_score} onChange={e => onChange({ ...value, passing_score: e.target.value })} className={field} />
    </label>
    <button onClick={onCreate} className={`${primaryBtn} w-full`}><Plus size={15} /> Create and continue</button>
  </section>
);
