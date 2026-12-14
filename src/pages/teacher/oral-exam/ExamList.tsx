import { ChevronRight, Plus, Radio, X } from "lucide-react";
import { card, choice, field, primaryBtn } from "./EditorParts";

export const ExamCard = ({ title, published, meta, teacher, onOpen, onGoLive }: {
  title: string; published: boolean; meta: string[]; teacher?: string; onOpen: () => void; onGoLive: () => void;
}) => (
  <article className="overflow-hidden rounded-2xl border border-stone-200 bg-white">
    <button onClick={onOpen} className="flex w-full items-center gap-3 p-4 text-left active:bg-stone-50">
      <span className="min-w-0 flex-1">
        <span className="block truncate text-base font-bold text-[#064E3B]">{title}</span>
        <span className="mt-0.5 block text-xs text-stone-500">{meta.join(" · ")}</span>
        {teacher && <span className="mt-0.5 block truncate text-xs text-stone-500">{teacher}</span>}
      </span>
      <span className={`shrink-0 rounded-full px-2.5 py-1 text-[11px] font-bold ${published ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
        {published ? "Published" : "Draft"}
      </span>
      <ChevronRight size={18} className="shrink-0 text-stone-400" />
    </button>
    {published && (
      <button onClick={onGoLive} className="flex h-11 w-full items-center justify-center gap-2 border-t border-stone-100 text-sm font-bold text-red-600">
        <Radio size={15} /> Go live
      </button>
    )}
  </article>
);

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
