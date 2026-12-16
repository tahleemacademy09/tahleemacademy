import { useCallback, useEffect, useState } from "react";
import { Loader2, Save, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/contexts/LanguageContext";
import { RAMADAN_YEAR, TOTAL_CYCLES, cycleDays } from "@/lib/ramadanJourney";
import { DEFAULT_QURAN_PLAN, TRACK_LABEL, type Track } from "@/lib/ramadanMemo";

const input = "h-11 w-full rounded-xl border border-gray-200 bg-white px-3 text-sm text-gray-900 outline-none focus:border-emerald-600";
const btn = "inline-flex min-h-10 items-center justify-center gap-2 rounded-xl bg-emerald-800 px-4 py-2 text-sm font-bold text-white disabled:opacity-50";
const sb = supabase as any;

/* ───────── memorisation content (hadith / mutun texts, Qur'an overrides) ───────── */
function ContentTab() {
  const { t } = useLanguage();
  const [rows, setRows] = useState<any[]>([]);
  const [track, setTrack] = useState<Track>("hadith");
  const [day, setDay] = useState(1);
  const [f, setF] = useState({ title: "", title_ar: "", arabic: "", meaning: "", source: "", surah: "", from: "", to: "" });
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(async () => {
    const { data, error } = await sb.from("ramadan_memo_items").select("*").eq("season", RAMADAN_YEAR).order("day").order("sort_order");
    if (error) setMsg(error.message); else setRows(data ?? []);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const add = async () => {
    setBusy(true); setMsg("");
    const base: any = { season: RAMADAN_YEAR, day, track, title: f.title || `${TRACK_LABEL[track].en} ${day}`, title_ar: f.title_ar || null, meaning: f.meaning || null, source: f.source || null, sort_order: rows.filter((r) => r.day === day && r.track === track).length };
    if (track === "quran") { base.surah = Number(f.surah); base.from_ayah = Number(f.from); base.to_ayah = Number(f.to); if (!base.surah || !base.from_ayah || !base.to_ayah) { setBusy(false); setMsg(t("Enter surah, from and to.", "أدخل السورة والآية من وإلى.")); return; } }
    else { if (!f.arabic.trim()) { setBusy(false); setMsg(t("Paste the Arabic text.", "الصق النص العربي.")); return; } base.arabic = f.arabic.trim(); }
    const { error } = await sb.from("ramadan_memo_items").insert(base);
    setBusy(false);
    if (error) { setMsg(error.message); return; }
    setF({ title: "", title_ar: "", arabic: "", meaning: "", source: "", surah: "", from: "", to: "" });
    setMsg(t("Saved.", "تم الحفظ.")); void load();
  };
  const del = async (id: string) => { await sb.from("ramadan_memo_items").delete().eq("id", id); void load(); };
  const set = (k: keyof typeof f) => (e: any) => setF((p) => ({ ...p, [k]: e.target.value }));
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2">
        <select className={input} value={track} onChange={(e) => setTrack(e.target.value as Track)}>
          {(Object.keys(TRACK_LABEL) as Track[]).map((k) => <option key={k} value={k}>{t(TRACK_LABEL[k].en, TRACK_LABEL[k].ar)}</option>)}
        </select>
        <select className={input} value={day} onChange={(e) => setDay(Number(e.target.value))}>
          {Array.from({ length: 30 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{t(`Day ${d}`, `اليوم ${d}`)}</option>)}
        </select>
      </div>
      <input className={input} placeholder={t("Title (e.g. Hadith 1 — Actions by intentions)", "العنوان")} value={f.title} onChange={set("title")} />
      <input className={input} dir="rtl" placeholder="العنوان بالعربية" value={f.title_ar} onChange={set("title_ar")} />
      {track === "quran" ? (
        <div className="grid grid-cols-3 gap-2">
          <input className={input} inputMode="numeric" placeholder={t("Surah #", "رقم السورة")} value={f.surah} onChange={set("surah")} />
          <input className={input} inputMode="numeric" placeholder={t("From ayah", "من آية")} value={f.from} onChange={set("from")} />
          <input className={input} inputMode="numeric" placeholder={t("To ayah", "إلى آية")} value={f.to} onChange={set("to")} />
        </div>
      ) : (
        <textarea className="min-h-32 w-full rounded-xl border border-gray-200 p-3 text-lg outline-none focus:border-emerald-600" dir="rtl" placeholder={t("Paste the Arabic text (with tashkeel)", "الصق النص العربي (بالتشكيل)")} value={f.arabic} onChange={set("arabic")} />
      )}
      <textarea className="min-h-16 w-full rounded-xl border border-gray-200 p-3 text-sm outline-none focus:border-emerald-600" placeholder={t("Meaning (optional)", "المعنى (اختياري)")} value={f.meaning} onChange={set("meaning")} />
      <input className={input} placeholder={t("Source (e.g. Sahih al-Bukhari 1)", "المصدر")} value={f.source} onChange={set("source")} />
      <button className={btn} disabled={busy} onClick={() => void add()}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Save size={16} />} {t("Add", "إضافة")}</button>
      {msg && <p className="text-xs font-bold text-emerald-800">{msg}</p>}
      <p className="rounded-xl bg-amber-50 p-3 text-xs text-amber-900">{t("Qur'an default: Al-Fātiḥah on day 1, then Juz' ʿAmma from An-Nās upward. Add a Qur'an row for a day to replace its default. A day with no hadith / mutun row skips that stage automatically.", "الافتراضي للقرآن: الفاتحة في اليوم الأول ثم جزء عمّ من الناس صعودًا. أضف صفًّا للقرآن لتستبدل يومًا. اليوم بلا حديث أو متن تُتخطّى مرحلته تلقائيًا.")} ({DEFAULT_QURAN_PLAN.length} {t("days", "يوم")})</p>
      <ul className="space-y-2">
        {rows.map((r) => (
          <li key={r.id} className="flex items-start gap-2 rounded-xl border border-gray-200 bg-white p-3 text-sm">
            <span className="shrink-0 rounded-lg bg-emerald-100 px-2 py-1 text-xs font-black text-emerald-900">{r.day} · {r.track}</span>
            <span className="min-w-0 flex-1"><b>{r.title}</b>{r.track === "quran" ? ` — ${r.surah}:${r.from_ayah}-${r.to_ayah}` : <span dir="rtl" className="block truncate text-gray-600">{r.arabic}</span>}</span>
            <button onClick={() => void del(r.id)} aria-label="Delete" className="shrink-0 p-1 text-red-600"><Trash2 size={16} /></button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/* ───────── general classes (one per 3 days) + evaluation ───────── */
function ClassesTab() {
  const { t } = useLanguage();
  const [rows, setRows] = useState<Record<number, any>>({});
  const [evalCycle, setEvalCycle] = useState(0);
  const [people, setPeople] = useState<{ user_id: string; name: string; score: string }[]>([]);
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => {
    const { data } = await sb.from("ramadan_general_classes").select("*").eq("season", RAMADAN_YEAR);
    const m: Record<number, any> = {}; (data ?? []).forEach((r: any) => { m[r.cycle] = r; }); setRows(m);
  }, []);
  useEffect(() => { void load(); }, [load]);
  const toLocal = (iso?: string | null) => { if (!iso) return ""; const d = new Date(iso); d.setMinutes(d.getMinutes() - d.getTimezoneOffset()); return d.toISOString().slice(0, 16); };
  const save = async (cycle: number, startsAt: string, url: string, dur: string) => {
    const { error } = await sb.from("ramadan_general_classes").upsert({ season: RAMADAN_YEAR, cycle, starts_at: startsAt ? new Date(startsAt).toISOString() : null, join_url: url || null, duration_minutes: Number(dur) || 60, title: `General revision ${cycle}` }, { onConflict: "season,cycle" });
    setMsg(error ? error.message : t(`Class ${cycle} saved.`, `تم حفظ الحصة ${cycle}.`)); void load();
  };
  const openEval = async (cycle: number) => {
    setEvalCycle(cycle); setPeople([]);
    const days = cycleDays(cycle);
    const { data: sc } = await sb.from("ramadan_daily_scores").select("user_id").eq("season", RAMADAN_YEAR).in("day", days);
    const ids = [...new Set<string>((sc ?? []).map((r: any) => r.user_id))];
    if (!ids.length) return;
    const [{ data: pr }, { data: ev }] = await Promise.all([
      sb.from("profiles").select("user_id,full_name").in("user_id", ids),
      sb.from("ramadan_class_evaluations").select("user_id,score").eq("season", RAMADAN_YEAR).eq("cycle", cycle),
    ]);
    setPeople(ids.map((id) => ({ user_id: id, name: pr?.find((p: any) => p.user_id === id)?.full_name ?? "Student", score: String(ev?.find((e: any) => e.user_id === id)?.score ?? "") })));
  };
  const saveEvals = async () => {
    const { data: me } = await supabase.auth.getUser();
    const payload = people.filter((p) => p.score !== "").map((p) => ({ user_id: p.user_id, season: RAMADAN_YEAR, cycle: evalCycle, score: Math.max(0, Math.min(100, Number(p.score))), evaluated_by: me.user?.id, updated_at: new Date().toISOString() }));
    if (!payload.length) return;
    const { error } = await sb.from("ramadan_class_evaluations").upsert(payload, { onConflict: "user_id,season,cycle" });
    setMsg(error ? error.message : t("Scores saved — the leaderboard is updated.", "تم حفظ الدرجات وتحديث المتصدرين."));
  };
  return (
    <div className="space-y-3">
      {msg && <p className="text-xs font-bold text-emerald-800">{msg}</p>}
      {Array.from({ length: TOTAL_CYCLES }, (_, i) => i + 1).map((c) => <ClassRow key={`${c}-${rows[c]?.id ?? "n"}`} c={c} row={rows[c]} toLocal={toLocal} onSave={save} onEval={() => void openEval(c)} t={t} />)}
      {evalCycle > 0 && (
        <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3">
          <p className="mb-2 text-sm font-black text-emerald-900">{t(`Score class ${evalCycle} (0–100)`, `درجات الحصة ${evalCycle} (٠–١٠٠)`)}</p>
          {!people.length && <p className="text-xs text-gray-600">{t("No student has submitted scores for these 3 days yet.", "لم يسجّل أي طالب درجات لهذه الأيام بعد.")}</p>}
          {people.map((p, i) => (
            <div key={p.user_id} className="mb-2 flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-sm">{p.name}</span>
              <input className="h-10 w-20 rounded-lg border border-gray-200 px-2 text-center text-sm" inputMode="numeric" value={p.score} onChange={(e) => setPeople((a) => a.map((x, k) => (k === i ? { ...x, score: e.target.value } : x)))} />
            </div>
          ))}
          {!!people.length && <button className={btn} onClick={() => void saveEvals()}><Save size={16} /> {t("Save scores", "حفظ الدرجات")}</button>}
        </div>
      )}
    </div>
  );
}
function ClassRow({ c, row, toLocal, onSave, onEval, t }: { c: number; row?: any; toLocal: (s?: string | null) => string; onSave: (c: number, s: string, u: string, d: string) => void; onEval: () => void; t: (a: string, b: string) => string }) {
  const [s, setS] = useState(toLocal(row?.starts_at)), [u, setU] = useState(row?.join_url ?? ""), [d, setD] = useState(String(row?.duration_minutes ?? 60));
  const ds = cycleDays(c);
  return (
    <div className="rounded-2xl border border-gray-200 bg-white p-3">
      <p className="mb-2 text-sm font-black">{t(`Class ${c} · after days ${ds[0]}–${ds[2]}`, `الحصة ${c} · بعد الأيام ${ds[0]}–${ds[2]}`)}</p>
      <div className="grid grid-cols-2 gap-2">
        <input type="datetime-local" className={input} value={s} onChange={(e) => setS(e.target.value)} />
        <input className={input} inputMode="numeric" placeholder={t("Minutes", "الدقائق")} value={d} onChange={(e) => setD(e.target.value)} />
      </div>
      <input className={`${input} mt-2`} placeholder={t("Class link (Meet / Zoom / LiveKit)", "رابط الحصة")} value={u} onChange={(e) => setU(e.target.value)} />
      <div className="mt-2 flex gap-2">
        <button className={btn} onClick={() => onSave(c, s, u, d)}><Save size={16} /> {t("Save", "حفظ")}</button>
        <button className="inline-flex min-h-10 items-center rounded-xl border border-emerald-700 px-4 text-sm font-bold text-emerald-800" onClick={onEval}>{t("Score students", "تقييم الطلاب")}</button>
      </div>
    </div>
  );
}

export default function RamadanJourneyAdmin() {
  const { t, dir } = useLanguage();
  const [tab, setTab] = useState<"content" | "classes">("content");
  return (
    <div dir={dir} className="mx-auto max-w-2xl px-4 pb-24 pt-3">
      <div className="mb-3 grid grid-cols-2 gap-1 rounded-2xl bg-gray-100 p-1">
        {([["content", "Memorisation content", "محتوى الحفظ"], ["classes", "General classes", "الحصص العامة"]] as const).map(([id, en, ar]) => (
          <button key={id} onClick={() => setTab(id)} className="h-10 rounded-xl text-sm font-bold" style={tab === id ? { background: "#064E3B", color: "#fff" } : { color: "#374151" }}>{t(en, ar)}</button>
        ))}
      </div>
      {tab === "content" ? <ContentTab /> : <ClassesTab />}
    </div>
  );
}
