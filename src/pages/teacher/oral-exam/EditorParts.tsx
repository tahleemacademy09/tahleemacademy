// Shared oral examination editor components.
import { ArrowLeft, Check, ClipboardPaste, Clock, Loader2, Plus, Radio, Trash2, Wand2 } from "lucide-react";

export const card = "rounded-2xl border border-stone-200 bg-white p-4";
export const field = "h-11 w-full min-w-0 rounded-xl border border-stone-200 bg-white px-3 text-sm focus:border-[#064E3B] focus:outline-none focus:ring-2 focus:ring-[#064E3B]/15";
export const primaryBtn = "inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#064E3B] px-4 text-sm font-bold text-white disabled:cursor-not-allowed disabled:opacity-40";
export const choice = (on: boolean) =>
  `flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border px-3 text-center text-xs font-bold ${on ? "border-[#064E3B] bg-emerald-50 text-[#064E3B]" : "border-stone-200 bg-white text-stone-600"}`;

export type Step = { id: "slots" | "questions" | "settings"; label: string; detail: string; done: boolean };

export const EditorHeader = ({ title, published, steps, active, onStep, onBack, onGoLive, canGoLive, hint }: {
  title: string; published: boolean; steps: Step[]; active: Step["id"];
  onStep: (id: Step["id"]) => void; onBack: () => void; onGoLive: () => void; canGoLive: boolean; hint: string;
}) => (
  <header className="sticky top-0 z-20 overflow-hidden rounded-2xl border border-stone-200 bg-white shadow-sm">
    <div className="flex items-center gap-3 bg-[#064E3B] p-3 text-white">
      <button onClick={onBack} aria-label="Back to all exams" className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-white/10">
        <ArrowLeft size={18} />
      </button>
      <div className="min-w-0 flex-1">
        <h1 className="m-0 truncate font-bold text-white">{title}</h1>
        <p className="m-0 text-xs text-white/70">{published ? "Published" : "Draft"}</p>
      </div>
      <button onClick={onGoLive} disabled={!canGoLive} className="inline-flex h-10 shrink-0 items-center gap-2 rounded-xl bg-red-600 px-3 text-xs font-bold text-white disabled:bg-white/10 disabled:text-white/50">
        <Radio size={15} /> Go live
      </button>
    </div>
    <nav className="grid grid-cols-3">
      {steps.map((step, i) => (
        <button key={step.id} onClick={() => onStep(step.id)} aria-current={active === step.id ? "step" : undefined}
          className={`flex flex-col items-center gap-1 border-b-[3px] px-1 py-2 ${active === step.id ? "border-[#C9A84C] bg-emerald-50/60" : "border-transparent"}`}>
          <span className={`grid h-6 w-6 place-items-center rounded-full text-xs font-bold ${step.done ? "bg-[#064E3B] text-white" : "bg-stone-100 text-stone-500"}`}>
            {step.done ? <Check size={13} /> : i + 1}
          </span>
          <span className="text-xs font-bold text-stone-800">{step.label}</span>
          <span className="text-[11px] text-stone-500">{step.detail}</span>
        </button>
      ))}
    </nav>
    {hint && <p className="m-0 border-t border-amber-100 bg-amber-50 px-3 py-2 text-xs text-amber-800">{hint}</p>}
  </header>
);

export const AiGenerator = ({ mode, onMode, input, onInput, count, onCount, loading, onGenerate }: {
  mode: "prompt" | "paste"; onMode: (m: "prompt" | "paste") => void;
  input: string; onInput: (v: string) => void; count: string; onCount: (v: string) => void;
  loading: boolean; onGenerate: () => void;
}) => (
  <div className="space-y-2 rounded-xl border border-[#C9A84C]/40 bg-[#fffdf7] p-3">
    <div className="flex gap-2">
      <button onClick={() => onMode("prompt")} className={choice(mode === "prompt")}><Wand2 size={13} /> Describe</button>
      <button onClick={() => onMode("paste")} className={choice(mode === "paste")}><ClipboardPaste size={13} /> Paste questions</button>
    </div>
    <textarea rows={3} value={input} onChange={e => onInput(e.target.value)} className={`${field} h-auto py-2`}
      placeholder={mode === "paste" ? "Paste questions in English or Arabic" : "Subject, topic and level"} />
    <div className="flex gap-2">
      <input type="number" min={1} value={count} onChange={e => onCount(e.target.value)} placeholder="How many?" className={`${field} w-32`} />
      <button onClick={onGenerate} disabled={loading} className={`${primaryBtn} flex-1`}>
        {loading ? <Loader2 size={15} className="animate-spin" /> : <Wand2 size={15} />} {loading ? "Generating…" : "Generate"}
      </button>
    </div>
  </div>
);

const trashBtn = "grid h-9 w-9 shrink-0 place-items-center rounded-lg text-red-600 hover:bg-red-50";

export const StageBlock = ({
  label, labelAr, items, timeLimitSeconds, maxPoints, onDeleteStage, onSetTimeLimit, onRename, onSetMaxPoints, onDeleteItem, newQ, setNewQ, onAdd,
  aiOpen, onToggleAi, aiMode, onAiModeChange, aiInput, onAiInputChange, aiCount, onAiCountChange, aiLoading, onAiGenerate,
}: any) => {
  const draft = { text: newQ?.text || "", text_ar: newQ?.text_ar || "", points: newQ?.points || "1" };
  return (
    <div className="space-y-3 border-t border-stone-100 pt-3">
      <div className="flex items-center gap-2">
        {onRename
          ? <input defaultValue={label} onBlur={e => onRename(e.target.value)} aria-label="Section name" className="min-w-0 flex-1 border-0 border-b border-dashed border-stone-300 bg-transparent py-1 text-sm font-bold focus:outline-none" />
          : <span className="flex-1 text-sm font-bold">{label}</span>}
        {labelAr && <span dir="rtl" className="text-sm text-stone-400" style={{ fontFamily: "'Amiri', serif" }}>{labelAr}</span>}
        {onDeleteStage && <button onClick={onDeleteStage} aria-label="Delete section" className={trashBtn}><Trash2 size={15} /></button>}
      </div>

      {items.map((it: any) => (
        <div key={it.id} className="flex items-start gap-2 rounded-xl bg-stone-50 p-3 text-sm">
          <div className="min-w-0 flex-1">
            <div>{it.exam_questions?.question_text} <span className="text-stone-400">({it.exam_questions?.points} pts)</span></div>
            {it.exam_questions?.question_text_ar && <div dir="rtl" className="mt-1 text-stone-600" style={{ fontFamily: "'Amiri', serif" }}>{it.exam_questions.question_text_ar}</div>}
          </div>
          <button onClick={() => onDeleteItem(it.id)} aria-label="Delete question" className={trashBtn}><Trash2 size={14} /></button>
        </div>
      ))}

      <input value={draft.text} onChange={e => setNewQ({ ...draft, text: e.target.value })} placeholder="Question (English)" className={field} />
      <input dir="rtl" value={draft.text_ar} onChange={e => setNewQ({ ...draft, text_ar: e.target.value })} placeholder="السؤال (عربي) — اختياري" className={field} style={{ fontFamily: "'Amiri', serif" }} />
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-2 text-xs text-stone-500">
          Points
          <input type="number" value={draft.points} onChange={e => setNewQ({ ...draft, points: e.target.value })} className={`${field} w-16`} />
        </label>
        <button onClick={onAdd} className={`${primaryBtn} ml-auto`}><Plus size={15} /> Add question</button>
      </div>

      <div className="flex flex-wrap gap-x-4">
        {onToggleAi && (
          <button onClick={onToggleAi} className="inline-flex min-h-9 items-center gap-1.5 text-xs font-bold text-[#92702c]">
            <Wand2 size={13} /> {aiOpen ? "Hide AI" : "Write with AI"}
          </button>
        )}
        {onSetMaxPoints && (
          <details className="open:w-full">
            <summary className="flex min-h-9 cursor-pointer items-center gap-1.5 text-xs font-bold text-stone-500"><Clock size={13} /> Marks and time</summary>
            <div className="flex gap-2 pt-1">
              <label className="flex-1 text-xs text-stone-500">Marks
                <input type="number" min={0} step={0.5} defaultValue={maxPoints ?? ""} onBlur={e => onSetMaxPoints(e.target.value)} placeholder="Auto" className={field} />
              </label>
              <label className="flex-1 text-xs text-stone-500">Minutes per student
                <input type="number" min={0} step={0.5} defaultValue={timeLimitSeconds ? timeLimitSeconds / 60 : ""} onBlur={e => onSetTimeLimit(e.target.value)} placeholder="No limit" className={field} />
              </label>
            </div>
          </details>
        )}
      </div>
      {onToggleAi && aiOpen && (
        <AiGenerator mode={aiMode} onMode={onAiModeChange} input={aiInput} onInput={onAiInputChange} count={aiCount} onCount={onAiCountChange} loading={aiLoading} onGenerate={onAiGenerate} />
      )}
    </div>
  );
};
