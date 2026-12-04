import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { readOfflineData, writeOfflineData } from "@/lib/offlineDataCache";
import { isInlineLessonRow, inlineLessonHtml } from "./lessonBuilder";

/* For a lesson stored in the database: gives the built page (srcDoc). Uses mat.content when it is there,
   otherwise (live-class broadcast) loads it by id. Does nothing for ordinary file materials. */
export function useInlineLesson(mat: any): { isInline: boolean; html: string | null; err: boolean } {
  const { user } = useAuth();
  const isInline = isInlineLessonRow(mat);
  const [html, setHtml] = useState<string | null>(null);
  const [err, setErr] = useState(false);
  const id: string | undefined = mat?.id;
  const content: string | null | undefined = mat?.content;

  useEffect(() => {
    if (!isInline) { setHtml(null); setErr(false); return; }
    let off = false;
    setErr(false);
    if (typeof content === "string" && content) {
      const h = inlineLessonHtml(content);
      setHtml(h); setErr(!h);
      return;
    }
    setHtml(null);
    const cacheKey = `inline-lesson:${mat?.lesson_source_id || id || "unknown"}`;
    const restoreCached = async () => {
      const cached = user?.id ? await readOfflineData<string>(user.id, cacheKey).catch(() => null) : null;
      if (!off && cached) { setHtml(cached); setErr(false); }
    };
    void restoreCached();
    const saveHtml = (value: string | null) => {
      setHtml(value || null); setErr(!value);
      if (value && user?.id) void writeOfflineData(user.id, cacheKey, value).catch(() => {});
    };
    // A lesson opened straight from the lessons table (live-class "Lessons" list): its page is lessons.interactive_html.
    const lessonSrc: string | undefined = mat?.lesson_source_id;
    if (lessonSrc) {
      (supabase.from("lessons" as any) as any).select("interactive_html, content").eq("id", lessonSrc).maybeSingle()
        .then(({ data }: any) => {
          if (off) return;
          const h = (data?.interactive_html as string | null) || inlineLessonHtml(data?.content || "");
          saveHtml(h || null);
        });
      return () => { off = true; };
    }
    if (!id) { setErr(true); return; }
    (supabase.from("subject_materials" as any) as any).select("content").eq("id", id).maybeSingle()
      .then(({ data }: any) => {
        if (off) return;
        const h = inlineLessonHtml(data?.content || "");
        saveHtml(h);
      });
    return () => { off = true; };
  }, [isInline, id, content, mat?.lesson_source_id, user?.id]);

  return { isInline, html, err };
}
