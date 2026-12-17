import { useCallback, useEffect, useState } from "react";
import { Loader2, Save, Trash2, BookOpen, ScrollText, HeartHandshake, Video, Plus } from "lucide-react";
import { Hero, Panel, Field, Notice, Tabs, inputCls, areaCls, btnPrimary, btnGhost, C, SERIF } from "./ui";
import { supabase } from "@/integrations/supabase/client";
import { useLanguage } from "@/contexts/LanguageContext";
import { RAMADAN_YEAR, TOTAL_CYCLES, cycleDays } from "@/lib/ramadanJourney";
import { DEFAULT_QURAN_PLAN, TRACK_LABEL, type Track } from "@/lib/ramadanMemo";

const input = inputCls;
const btn = btnPrimary;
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
  const TRK = { quran: { icon: BookOpen, bg: "#dcefe2", fg: "#14532d" }, hadith: { icon: ScrollText, bg: "#ede4fb", fg: "#5b3a9e" }, matn: { icon: HeartHandshake, bg: "#fde3e8", fg: "#9f1d3b" } } as Record<string, { icon: typeof BookOpen; bg: string; fg: string }>;
  const byDay = rows.reduce((m: Record<number, any[]>, r) => { (m[r.day] ||= []).push(r); return m; }, {});
  return (
    <div className="space-y-4">
      <Panel step={1} title={t("Add memorisation content", "إضافة محتوى للحفظ")} hint={t("Choose the stage and the day, then fill in the text.", "اختر المرحلة واليوم ثم أدخل النص.")}>
        <div className="grid grid-cols-2 gap-3">
          <Field label={t("Stage", "المرحلة")}>
            <select className={input} value={track} onChange={(e) => setTrack(e.target.value as Track)}>
              {(Object.keys(TRACK_LABEL) as Track[]).map((k) => <option key={k} value={k}>{t(TRACK_LABEL[k].en, TRACK_LABEL[k].ar)}</option>)}
            </select>
          </Field>
          <Field label={t("Day", "اليوم")}>
            <select className={input} value={day} onChange={(e) => setDay(Number(e.target.value))}>
              {Array.from({ length: 30 }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{t(`Day ${d}`, `اليوم ${d}`)}</option>)}
            </select>
          </Field>
          <Field label={t("Title", "العنوان")}><input className={input} placeholder={t("e.g. Hadith 1 — Actions by intentions", "العنوان")} value={f.title} onChange={set("title")} /></Field>
          <Field label={t("Arabic title", "العنوان بالعربية")}><input className={input} dir="rtl" value={f.title_ar} onChange={set("title_ar")} /></Field>
        </div>
        {track === "quran" ? (
          <div className="grid grid-cols-3 gap-3">
            <Field label={t("Surah #", "رقم السورة")}><input className={input} inputMode="numeric" value={f.surah} onChange={set("surah")} /></Field>
            <Field label={t("From ayah", "من آية")}><input className={input} inputMode="numeric" value={f.from} onChange={set("from")} /></Field>
            <Field label={t("To ayah", "إلى آية")}><input className={input} inputMode="numeric" value={f.to} onChange={set("to")} /></Field>
          </div>
        ) : (
          <Field label={t("Arabic text", "النص العربي")} hint={t("Paste with tashkeel so the reveal test can match every word.", "الصقه بالتشكيل ليطابق اختبار الإظهار كل كلمة.")}>
            <textarea className={`${areaCls} !min-h-36 !text-xl`} dir="rtl" style={{ fontFamily: "'Amiri Quran','Amiri',serif", lineHeight: 2 }} value={f.arabic} onChange={set("arabic")} />
          </Field>
        )}
        <Field label={t("Meaning", "المعنى")}><textarea className={`${areaCls} !min-h-16`} placeholder={t("optional", "اختياري")} value={f.meaning} onChange={set("meaning")} /></Field>
        <Field label={t("Source", "المصدر")}><input className={input} placeholder={t("e.g. Sahih al-Bukhari 1", "المصدر")} value={f.source} onChange={set("source")} /></Field>
        <button className={btn} disabled={busy} onClick={() => void add()}>{busy ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />} {t("Add to day", "أضف إلى اليوم")} {day}</button>
        {msg && <Notice tone="ok">{msg}</Notice>}
      </Panel>

      <Notice>{t("Qur'an default: Al-Fātiḥah on day 1, then Juz' ʿAmma from An-Nās upward. Add a Qur'an row for a day to replace its default. A day with no hadith / mutun row skips that stage automatically.", "الافتراضي للقرآن: الفاتحة في اليوم الأول ثم جزء عمّ من الناس صعودًا. أضف صفًّا للقرآن لتستبدل يومًا. اليوم بلا حديث أو متن تُتخطّى مرحلته تلقائيًا.")} ({DEFAULT_QURAN_PLAN.length} {t("days", "يوم")})</Notice>

      <Panel step={2} title={t("What is assigned", "المُسند حاليًا")} right={<span className="rounded-full px-2.5 py-1 text-xs font-black" style={{ background: C.soft, color: C.green }}>{rows.length}</span>}>
        {rows.length === 0 && <p className="rounded-2xl p-4 text-center text-[13px] text-gray-500" style={{ background: "#faf6e8" }}>{t("Nothing added yet.", "لم يُضف شيء بعد.")}</p>}
        {Object.keys(byDay).map(Number).sort((a, b) => a - b).map((d) => (
          <div key={d}>
            <p className="mb-1.5 text-[11px] font-extrabold uppercase tracking-[.14em]" style={{ color: C.goldD }}>{t(`Day ${d}`, `اليوم ${d}`)}</p>
            <ul className="space-y-2">
              {byDay[d].map((r: any) => {
                const k = TRK[r.track] ?? TRK.hadith, Icon = k.icon;
                return (
                  <li key={r.id} className="flex items-start gap-3 rounded-2xl border bg-white p-3" style={{ borderColor: C.line }}>
                    <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: k.bg, color: k.fg }}><Icon size={18} /></span>
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm font-extrabold text-gray-900">{r.title}</span>
                      {r.track === "quran" ? <span className="text-xs text-gray-500">{t("Surah", "سورة")} {r.surah} · {t("Ayah", "الآيات")} {r.from_ayah}–{r.to_ayah}</span> : <span dir="rtl" className="mt-0.5 block truncate text-gray-600" style={{ fontFamily: "'Amiri Quran','Amiri',serif", fontSize: 17 }}>{r.arabic}</span>}
                    </span>
                    <button onClick={() => void del(r.id)} aria-label="Delete" className="shrink-0 rounded-lg p-2 text-red-600 transition hover:bg-red-50"><Trash2 size={16} /></button>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </Panel>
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
      {msg && <Notice tone="ok">{msg}</Notice>}
      {Array.from({ length: TOTAL_CYCLES }, (_, i) => i + 1).map((c) => <ClassRow key={`${c}-${rows[c]?.id ?? "n"}`} c={c} row={rows[c]} toLocal={toLocal} onSave={save} onEval={() => void openEval(c)} t={t} />)}
      {evalCycle > 0 && (
        <div className="rounded-3xl border p-4" style={{ borderColor: "#bfe0c9", background: "#f3faf5" }}>
          <p className="mb-3 text-[15px] font-bold" style={{ color: C.green, fontFamily: SERIF }}>{t(`Score class ${evalCycle} (0–100)`, `درجات الحصة ${evalCycle} (٠–١٠٠)`)}</p>
          {!people.length && <p className="text-xs text-gray-600">{t("No student has submitted scores for these 3 days yet.", "لم يسجّل أي طالب درجات لهذه الأيام بعد.")}</p>}
          {people.map((p, i) => (
            <div key={p.user_id} className="mb-2 flex items-center gap-2">
              <span className="min-w-0 flex-1 truncate text-sm">{p.name}</span>
              <input className="h-10 w-20 rounded-xl border border-[#e2d9bd] bg-white px-2 text-center text-sm font-bold" inputMode="numeric" value={p.score} onChange={(e) => setPeople((a) => a.map((x, k) => (k === i ? { ...x, score: e.target.value } : x)))} />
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
    <div className="rounded-3xl border bg-white p-4 shadow-sm" style={{ borderColor: C.line }}>
      <div className="mb-3 flex items-center gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: C.soft, color: C.green }}><Video size={18} /></span>
        <div className="min-w-0 flex-1">
          <p className="text-[15px] font-bold leading-tight" style={{ color: C.ink, fontFamily: SERIF }}>{t(`Class ${c}`, `الحصة ${c}`)}</p>
          <p className="text-[12px] text-gray-500">{t(`After days ${ds[0]}–${ds[2]}`, `بعد الأيام ${ds[0]}–${ds[2]}`)}</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("Starts at", "يبدأ في")}><input type="datetime-local" className={input} value={s} onChange={(e) => setS(e.target.value)} /></Field>
        <Field label={t("Minutes", "الدقائق")}><input className={input} inputMode="numeric" value={d} onChange={(e) => setD(e.target.value)} /></Field>
        <Field className="col-span-2" label={t("Class link", "رابط الحصة")}><input className={input} placeholder={t("Meet / Zoom / LiveKit", "رابط الحصة")} value={u} onChange={(e) => setU(e.target.value)} /></Field>
      </div>
      <div className="mt-3 flex gap-2">
        <button className={btn} onClick={() => onSave(c, s, u, d)}><Save size={16} /> {t("Save", "حفظ")}</button>
        <button className={btnGhost} onClick={onEval}>{t("Score students", "تقييم الطلاب")}</button>
      </div>
    </div>
  );
}

export default function RamadanJourneyAdmin() {
  const { t, dir } = useLanguage();
  const [tab, setTab] = useState<"content" | "classes">("content");
  return (
    <div dir={dir} className="mx-auto max-w-2xl space-y-4 px-4 pb-24 pt-4">
      <Hero icon={<BookOpen size={24} color="#fde68a" />} eyebrow={t("Admin", "المشرف")} title={t("Memorisation Content", "محتوى الحفظ")}
        sub={t("What students memorise each day, and the general class after every 3 days.", "ما يحفظه الطلاب كل يوم، والحصة العامة بعد كل ٣ أيام.")} />
      <Tabs value={tab} onChange={setTab} items={[["content", t("Memorisation content", "محتوى الحفظ")], ["classes", t("General classes", "الحصص العامة")]]} />
      {tab === "content" ? <ContentTab /> : <ClassesTab />}
    </div>
  );
}
