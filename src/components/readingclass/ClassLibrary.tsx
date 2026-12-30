import { useEffect, useState } from "react";
import { BookOpen, FileText, PlayCircle } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

type Item = { id: string; title: string; note?: string | null; url?: string | null };
type Library = Record<"syllabus" | "materials" | "recordings", Item[]>;
type Tab = keyof Library;

const tabs: { id: Tab; label: string; Icon: typeof BookOpen }[] = [
  { id: "syllabus", label: "Syllabus", Icon: BookOpen },
  { id: "materials", label: "Materials", Icon: FileText },
  { id: "recordings", label: "Recordings", Icon: PlayCircle },
];

export default function ClassLibrary({ cohortId, code }: { cohortId: string; code: string }) {
  const [lib, setLib] = useState<Library | null>(null);
  const [error, setError] = useState("");
  const [active, setActive] = useState<Tab>("syllabus");
  useEffect(() => {
    void (supabase as any).rpc("get_reading_class_library", { p_cohort_id: cohortId, p_code: code })
      .then(({ data, error }: any) => (error ? setError(error.message) : setLib(data)));
  }, [cohortId, code]);
  if (error) return <p role="alert" className="text-sm text-rose-700">{error}</p>;
  if (!lib) return <div className="h-20 animate-pulse rounded-2xl bg-emerald-50" />;
  const href = (u: string) => (u.startsWith("http") ? u : supabase.storage.from("subject-materials").getPublicUrl(u).data.publicUrl);
  const items = lib[active];
  return (
    <section className="overflow-hidden rounded-2xl border border-emerald-900/10 bg-white shadow-sm">
      <div className="grid grid-cols-3 border-b border-emerald-100 bg-emerald-950 text-white" role="tablist" aria-label="Class resources">
        {tabs.map(({ id, label, Icon }) => (
          <button key={id} type="button" role="tab" aria-selected={active === id} onClick={() => setActive(id)}
            className={`flex min-h-14 flex-col items-center justify-center gap-1 border-b-[3px] px-1 py-2 text-[11px] font-bold sm:flex-row sm:text-xs ${active === id ? "border-amber-300 bg-white/10 text-white" : "border-transparent text-white/65"}`}>
            <Icon size={16} /> <span>{label}</span><span className="rounded-full bg-white/15 px-1.5 text-[10px]">{lib[id].length}</span>
          </button>
        ))}
      </div>
      <div role="tabpanel" className="space-y-2 p-3">
        {items.length ? items.map((item, index) => (
          <article key={item.id} className="flex gap-3 rounded-xl border border-emerald-100 bg-emerald-50/50 p-3">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-800 text-xs font-black text-white">{index + 1}</div>
            <div className="min-w-0 flex-1">
              <h3 className="text-sm font-bold text-emerald-950">{item.title}</h3>
              {item.note && !item.note.trim().startsWith("<") && <p className="mt-1 whitespace-pre-line text-xs leading-relaxed text-gray-600">{item.note}</p>}
              {item.url && (active !== "recordings" || item.url.startsWith("http")
                ? <a className="mt-2 inline-flex min-h-8 items-center rounded-lg bg-emerald-800 px-3 text-xs font-bold text-white" href={href(item.url)} target="_blank" rel="noopener noreferrer">Open {active === "syllabus" ? "syllabus" : active === "materials" ? "material" : "recording"}</a>
                : <p className="mt-2 text-xs text-gray-500">Sign in to your Tahleem account to watch this recording.</p>)}
            </div>
          </article>
        )) : <div className="rounded-xl bg-gray-50 px-4 py-8 text-center"><BookOpen className="mx-auto mb-2 text-emerald-800" size={24} /><p className="text-sm font-semibold text-gray-700">Nothing added yet.</p><p className="mt-1 text-xs text-gray-500">New class updates will appear here.</p></div>}
      </div>
    </section>
  );
}
