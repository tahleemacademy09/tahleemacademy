/** Pre-Ramadan basic Quran reading class: default curriculum, schedule generation, countdown maths. */

export const CLASS_TZ = "Africa/Lagos"; // WAT, UTC+1, no daylight saving
const CLASS_OFFSET = "+01:00";

export type CurriculumItem = { en: string; ar: string; topicEn: string; topicAr: string };

/** 12 sessions (3 a week for 4 weeks). Admins can edit titles after generating. */
export const READING_CURRICULUM: CurriculumItem[] = [
  { en: "Letters I: ا – خ", ar: "الحروف ١: ا – خ", topicEn: "Names, sounds and shapes of ا ب ت ث ج ح خ", topicAr: "أسماء الحروف وأصواتها وأشكالها: ا ب ت ث ج ح خ" },
  { en: "Letters II: د – ص", ar: "الحروف ٢: د – ص", topicEn: "د ذ ر ز س ش ص, with the makharij of each", topicAr: "د ذ ر ز س ش ص مع مخارجها" },
  { en: "Letters III: ض – ك", ar: "الحروف ٣: ض – ك", topicEn: "ض ط ظ ع غ ف ق ك, including the heavy letters", topicAr: "ض ط ظ ع غ ف ق ك مع الحروف المفخمة" },
  { en: "Letters IV: ل – ي", ar: "الحروف ٤: ل – ي", topicEn: "ل م ن ه و ي, then full letter recognition review", topicAr: "ل م ن ه و ي ثم مراجعة التعرف على الحروف" },
  { en: "Letter forms & joining", ar: "أشكال الحروف ووصلها", topicEn: "Initial, middle, final and separate forms; joining letters into words", topicAr: "أول الكلمة ووسطها وآخرها ومنفصلة، ووصل الحروف" },
  { en: "Short vowels", ar: "الحركات القصيرة", topicEn: "Fatha, kasra and damma: reading syllables", topicAr: "الفتحة والكسرة والضمة وقراءة المقاطع" },
  { en: "Sukun & tanween", ar: "السكون والتنوين", topicEn: "Silent letters and the three tanween", topicAr: "السكون والتنوين بأنواعه الثلاثة" },
  { en: "Long vowels (madd)", ar: "المدود", topicEn: "Madd with alif, waw and ya; reading with correct length", topicAr: "المد بالألف والواو والياء والقراءة بمقدار المد" },
  { en: "Shaddah & word reading", ar: "الشدة وقراءة الكلمات", topicEn: "Doubled letters; reading complete words fluently", topicAr: "الحرف المشدد وقراءة الكلمات كاملة" },
  { en: "Reading Surah Al-Fatihah", ar: "قراءة سورة الفاتحة", topicEn: "Word-by-word reading practice with the teacher", topicAr: "قراءة الفاتحة كلمة كلمة مع المعلم" },
  { en: "Short surahs", ar: "قصار السور", topicEn: "Al-Ikhlas, Al-Falaq and An-Nas: reading and recitation", topicAr: "الإخلاص والفلق والناس: قراءة وتلاوة" },
  { en: "Review & reading check", ar: "المراجعة والاختبار القرائي", topicEn: "Each student reads aloud; next steps toward Ramadan memorization", topicAr: "يقرأ كل طالب منفردًا، والخطوات التالية نحو حفظ رمضان" },
];

export type GeneratedSession = {
  session_number: number; title: string; title_ar: string; topic: string; topic_ar: string;
  starts_at: string; duration_minutes: number;
};

/** Builds `count` sessions starting on `firstDate` (YYYY-MM-DD), on the chosen weekdays (0=Sun) at `time` (HH:MM, Lagos time). */
export function generateSessions(opts: {
  firstDate: string; weekdays: number[]; time: string; durationMinutes: number; count?: number;
}): GeneratedSession[] {
  const count = opts.count ?? READING_CURRICULUM.length;
  const days = new Set(opts.weekdays);
  if (!days.size || !/^\d{4}-\d{2}-\d{2}$/.test(opts.firstDate) || !/^\d{2}:\d{2}$/.test(opts.time)) return [];
  const cursor = new Date(`${opts.firstDate}T12:00:00Z`);
  const out: GeneratedSession[] = [];
  for (let guard = 0; out.length < count && guard < 400; guard++) {
    if (days.has(cursor.getUTCDay())) {
      const n = out.length;
      const c = READING_CURRICULUM[n];
      out.push({
        session_number: n + 1,
        title: c?.en ?? `Session ${n + 1}`, title_ar: c?.ar ?? `الحصة ${n + 1}`,
        topic: c?.topicEn ?? "", topic_ar: c?.topicAr ?? "",
        starts_at: new Date(`${cursor.toISOString().slice(0, 10)}T${opts.time}:00${CLASS_OFFSET}`).toISOString(),
        duration_minutes: opts.durationMinutes,
      });
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return out;
}

export type SessionState = "done" | "live" | "next" | "upcoming";

/** Marks each session done / live / next / upcoming relative to `nowMs`. */
export function sessionStates(sessions: { starts_at: string; duration_minutes: number }[], nowMs: number): SessionState[] {
  let nextFound = false;
  return sessions.map((s) => {
    const start = new Date(s.starts_at).getTime();
    const end = start + s.duration_minutes * 60_000;
    if (nowMs >= end) return "done";
    if (nowMs >= start) { nextFound = true; return "live"; }
    if (!nextFound) { nextFound = true; return "next"; }
    return "upcoming";
  });
}

export function countdownParts(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000));
  return { d: Math.floor(total / 86400), h: Math.floor((total % 86400) / 3600), m: Math.floor((total % 3600) / 60), s: total % 60 };
}

export const fmtLagos = (iso: string, lang: "en" | "ar" = "en") =>
  new Intl.DateTimeFormat(lang === "ar" ? "ar-NG" : "en-NG", {
    timeZone: CLASS_TZ, weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true,
  }).format(new Date(iso));

export const fmtLocal = (iso: string) =>
  new Intl.DateTimeFormat("en-NG", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZoneName: "short" }).format(new Date(iso));

export const JOIN_OPENS_MIN_BEFORE = 15;
