import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";

type Item = { id: string; title: string; note?: string | null; url?: string | null };
type Library = Record<"syllabus" | "materials" | "recordings", Item[]>;

export default function ClassLibrary({ cohortId, code }: { cohortId: string; code: string }) {
  const [lib, setLib] = useState<Library | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    void (supabase as any).rpc("get_reading_class_library", { p_cohort_id: cohortId, p_code: code })
      .then(({ data, error }: any) => (error ? setError(error.message) : setLib(data)));
  }, [cohortId, code]);
  if (error) return <p role="alert" className="text-sm text-rose-700">{error}</p>;
  if (!lib) return null;
  const href = (u: string) => (u.startsWith("http") ? u : supabase.storage.from("subject-materials").getPublicUrl(u).data.publicUrl);
  return (
    <>
      {(["syllabus", "materials", "recordings"] as const).map((k) => (
        <details key={k} className="rounded-2xl border border-emerald-900/10 bg-white p-4">
          <summary className="cursor-pointer font-black capitalize text-gray-900">{k} ({lib[k].length})</summary>
          {lib[k].map((i) => (
            <div key={i.id} className="mt-3 text-sm">
              <div className="font-bold">{i.title}</div>
              {i.note && !i.note.trim().startsWith("<") && <p className="whitespace-pre-line text-gray-600">{i.note}</p>}
              {i.url && (k !== "recordings" || i.url.startsWith("http")
                ? <a className="font-bold text-emerald-800 underline" href={href(i.url)} target="_blank" rel="noopener noreferrer">Open</a>
                : <p className="text-gray-500">Sign in to your Tahleem account to watch this recording.</p>)}
            </div>
          ))}
          {!lib[k].length && <p className="mt-2 text-sm text-gray-500">Nothing added yet.</p>}
        </details>
      ))}
    </>
  );
}
