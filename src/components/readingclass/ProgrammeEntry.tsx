/** Public entry to the pre-Ramadan programme: a welcome screen, then a separate register / sign-in screen. */
import { CSSProperties, FormEvent, ReactNode, useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Hash, Loader2, Mail, Phone, User } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import { useNow } from "@/components/readingclass/ClassCountdown";
import { countdownParts } from "@/lib/readingClass";

const GOLD = "#C9A84C";
const DEEP = "#0f2d1f";
const CREAM = "#F8F3E6";
const MUTED = "#5f6b62";
const GREEN = "#064E3B";
const SERIF = "'Playfair Display','Cormorant Garamond',Georgia,serif";
const ARABIC = "'Amiri','Scheherazade New',serif";
const CSS = `
@keyframes rpRise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
.rp-rise{animation:rpRise .8s cubic-bezier(.2,.7,.2,1) both}
.rp-btn{width:100%;min-height:56px;border:0;border-radius:16px;display:flex;align-items:center;justify-content:center;gap:10px;font-size:16px;font-weight:700;cursor:pointer;transition:transform .15s}
.rp-btn:active{transform:scale(.985)}
.rp-btn:disabled{opacity:.6}
.rp-field{width:100%;min-height:52px;border:1.5px solid #E5E0D8;border-radius:14px;background:#FAFAF8;padding:0 14px;font-size:15px;color:#1a1a1a;outline:none;transition:border-color .2s,box-shadow .2s}
.rp-field:focus{border-color:${GOLD};background:#fff;box-shadow:0 0 0 4px rgba(201,168,76,.15)}
@media (max-height:640px){.rp-extra{display:none}}
.rp-btn:focus-visible,.rp-link:focus-visible{outline:2px solid ${GOLD};outline-offset:3px}
@media (prefers-reduced-motion:reduce){.rp-rise{animation:none}}
`;

const delay = (s: number): CSSProperties => ({ animationDelay: `${s}s` });
const linkStyle: CSSProperties = { background: "none", border: 0, cursor: "pointer", fontSize: 14, fontWeight: 600, padding: 10 };

/** Compact countdown used on the student's waiting screen. */
export function LightCountdown({ targetMs }: { targetMs: number }) {
  const now = useNow();
  const p = countdownParts(targetMs - now);
  const values = [p.d, p.h, p.m, p.s];
  const labels = ["D", "H", "M", "S"];
  return (
    <div dir="ltr" role="timer" aria-live="off" style={{ display: "grid", gridTemplateColumns: "repeat(4,minmax(0,1fr))", gap: 6 }}>
      {values.map((value, index) => (
        <div key={labels[index]} style={{ border: "1px solid #E9DFC4", borderRadius: 10, padding: "8px 2px", background: "#FFFDF7" }}>
          <div style={{ fontFamily: SERIF, fontSize: 22, lineHeight: 1.2, fontWeight: 700, fontVariantNumeric: "tabular-nums", color: DEEP }}>{String(value).padStart(2, "0")}</div>
          <div style={{ marginTop: 2, fontSize: 9, fontWeight: 800, color: MUTED }}>{labels[index]}</div>
        </div>
      ))}
    </div>
  );
}

type Welcome = {
  title: string; now: number; open: boolean; full: boolean; placesLeft: number | null; totalPlaces: number | null;
  deadlineMs: number | null; startMs: number | null; live: boolean;
  onRegister: () => void; onSignIn: () => void;
};

export function ProgrammeWelcome({ title, open, full, placesLeft, totalPlaces, deadlineMs, startMs, live, onRegister, onSignIn }: Welcome) {
  const { t, dir } = useLanguage();
  const now = useNow();
  const box = useRef<HTMLDivElement>(null);
  const [top, setTop] = useState(66);
  // Measure the navbar so the page fills exactly the rest of the screen.
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
    const measure = () => box.current && setTop(box.current.getBoundingClientRect().top + window.scrollY);
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);

  const closes = countdownParts(Math.max(0, (deadlineMs ?? 0) - now));
  const start = startMs !== null && startMs > now ? countdownParts(startMs - now) : null;
  const units = [t("Days", "أيام"), t("Hours", "ساعات"), t("Min", "دقائق"), t("Sec", "ثوان")];

  return (
    <div ref={box} dir={dir} style={{ height: `calc(100dvh - ${top}px)`, overflowY: "auto", background: CREAM, color: DEEP }}>
      <style>{CSS}</style>
      <div className="rp-rise" style={{ maxWidth: 440, minHeight: "100%", margin: "0 auto", padding: "1.8dvh 22px", boxSizing: "border-box", display: "flex", flexDirection: "column", justifyContent: "space-evenly", gap: "1.2dvh", textAlign: "center" }}>
        <p lang="ar" dir="rtl" style={{ fontFamily: ARABIC, fontSize: "clamp(18px,3dvh,25px)", lineHeight: 1.7, color: "#8a6a1f", margin: 0 }}>
          السَّلَامُ عَلَيْكُمْ وَرَحْمَةُ اللهِ وَبَرَكَاتُهُ
        </p>

        <div>
          <h1 style={{ fontFamily: SERIF, fontSize: "clamp(22px,3.9dvh,32px)", lineHeight: 1.2, fontWeight: 700, margin: 0 }}>
            {t("Draw closer to Allah through reciting the Qur’an this Ramadan", "تقرّب إلى الله بتلاوة القرآن في رمضان")}
          </h1>
          <p className="rp-extra" style={{ fontSize: "clamp(12.5px,1.85dvh,15px)", lineHeight: 1.55, color: MUTED, margin: "1dvh 0 0" }}>
            {t("Begin gently, one letter at a time, at your own pace.", "ابدأ بهدوء، حرفًا حرفًا، على قدر استطاعتك.")}
          </p>
        </div>

        <figure style={{ margin: 0, padding: "1.2dvh 0", borderBlock: "1px solid rgba(201,168,76,.45)" }}>
          <blockquote lang="ar" dir="rtl" style={{ fontFamily: ARABIC, fontSize: "clamp(16px,2.5dvh,21px)", lineHeight: 1.8, margin: 0 }}>
            «وَالَّذِي يَقْرَأُ الْقُرْآنَ وَيَتَتَعْتَعُ فِيهِ وَهُوَ عَلَيْهِ شَاقٌّ لَهُ أَجْرَانِ»
          </blockquote>
          <figcaption style={{ fontSize: "clamp(11.5px,1.6dvh,13px)", lineHeight: 1.45, color: MUTED, marginTop: 4 }}>
            {t("Whoever reads the Qur’an with difficulty, struggling, has two rewards. (Muslim 798)", "صحيح مسلم ٧٩٨")}
          </figcaption>
        </figure>

        <div>
          <p style={{ fontSize: 10.5, fontWeight: 800, letterSpacing: ".14em", textTransform: "uppercase", color: "#8a6a1f", margin: "0 0 .8dvh" }}>{title}</p>
          {live ? (
            <p style={{ fontWeight: 700, margin: 0 }}>{t("Class is live now", "الحصة مباشرة الآن")}</p>
          ) : start && (
            <>
              <p style={{ fontSize: 13, margin: "0 0 .8dvh", color: MUTED }}>{t("Classes begin in", "تبدأ الحصص بعد")}</p>
              <div dir="ltr" role="timer" style={{ display: "grid", gridTemplateColumns: "repeat(4,1fr)", gap: 8 }}>
                {[start.d, start.h, start.m, start.s].map((v, i) => (
                  <div key={i} style={{ background: "#FFFDF7", border: "1px solid #E9DFC4", borderRadius: 14, padding: "0.9dvh 2px" }}>
                    <div style={{ fontFamily: SERIF, fontSize: "clamp(18px,3dvh,26px)", fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>{String(v).padStart(2, "0")}</div>
                    <div style={{ fontSize: 10, fontWeight: 700, textTransform: "uppercase", color: MUTED }}>{units[i]}</div>
                  </div>
                ))}
              </div>
              <p lang="ar" dir="rtl" style={{ fontFamily: ARABIC, fontSize: 11, lineHeight: 1.3, color: "#8a6a1f", margin: "4px 0 0" }}>
                اللهم بلغنا رمضان
              </p>
            </>
          )}
          {open && (
            <p style={{ fontSize: 12, margin: "1dvh 0 0", color: MUTED }}>
              {placesLeft !== null && <strong style={{ color: GREEN }}>{t(`${placesLeft}/${totalPlaces ?? "—"} places left`, `بقي ${placesLeft}/${totalPlaces ?? "—"} مقعدًا`)}</strong>}
              {deadlineMs && deadlineMs > now && <> · {t(`registration closes in ${closes.d}d ${closes.h}h ${closes.m}m`, `يغلق التسجيل بعد ${closes.d} يوم ${closes.h} ساعة ${closes.m} دقيقة`)}</>}
            </p>
          )}
        </div>

        <div>
          {!open && <p style={{ margin: "0 0 1dvh", color: "#92400E", fontWeight: 600 }}>{full ? t("Alhamdulillah! All available places in our Ramadan Reading Programme have been filled. Jazakumullahu Khayran for your interest. Registration is now closed. May Allah reward your intention to learn His Book.", "الحمد لله، اكتمل العدد المسموح به في برنامج قراءة القرآن لرمضان. جزاكم الله خيرًا على اهتمامكم، ونَسأل الله أن يكتب لكم أجر نية تعلّم كتابه.") : t("Registration is closed.", "التسجيل مغلق.")}</p>}
          <button type="button" className="rp-btn" onClick={open ? onRegister : onSignIn} style={{ minHeight: "clamp(46px,6.4dvh,56px)", background: GREEN, color: "#FFF8E7", boxShadow: "0 8px 22px rgba(6,78,59,.22)" }}>
            {open ? t("Register / Sign up", "سجّل الآن") : t("Sign in", "تسجيل الدخول")}
          </button>
          {open && (
            <button type="button" className="rp-link" onClick={onSignIn} style={{ ...linkStyle, padding: "1dvh 10px 0", color: GREEN }}>
              {t("Already registered? Sign in", "مسجّل من قبل؟ ادخل")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

export type RegisterForm = { full_name: string; phone: string; email: string; level: string; preferred_slot: string; notes: string };
type Access = {
  mode: "register" | "signin"; open: boolean; full: boolean; busy: boolean;
  form: RegisterForm; setForm: (f: RegisterForm) => void;
  login: { id: string; last4: string }; setLogin: (l: { id: string; last4: string }) => void;
  error: string; loginMsg: string;
  onRegister: (e: FormEvent) => void; onSignIn: (e: FormEvent) => void;
  onMode: (m: "register" | "signin") => void; onBack: () => void;
};

function Field({ label, icon, children }: { label: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <label style={{ display: "block" }}>
      <span style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 13, fontWeight: 700, color: "#374151", marginBottom: 6 }}>{icon}{label}</span>
      {children}
    </label>
  );
}

export function ProgrammeAccess({ mode, open, full, busy, form, setForm, login, setLogin, error, loginMsg, onRegister, onSignIn, onMode, onBack }: Access) {
  const { t, dir } = useLanguage();
  const [showOptional, setShowOptional] = useState(false);
  const set = (k: keyof RegisterForm) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });
  useEffect(() => { window.scrollTo(0, 0); }, []);

  const primary: CSSProperties = { background: `linear-gradient(135deg,${GREEN},#075E54)`, color: "#fff", boxShadow: "0 6px 22px rgba(6,78,59,.28)" };
  const spinner = <Loader2 size={20} className="animate-spin" />;
  const alert = (msg: string) => msg && <p role="alert" style={{ margin: 0, padding: "10px 12px", borderRadius: 12, background: "#FEF2F2", color: "#991B1B", fontSize: 13 }}>{msg}</p>;

  return (
    <div dir={dir} style={{ minHeight: "calc(100dvh - 66px)", background: CREAM, paddingBottom: 40 }}>
      <style>{CSS}</style>
      <header style={{ color: DEEP, textAlign: "center", padding: "12px 20px 20px" }}>
        <div style={{ position: "relative", maxWidth: 440, margin: "0 auto" }}>
          <div style={{ textAlign: "start" }}>
            <button type="button" className="rp-link" onClick={onBack} style={{ ...linkStyle, color: GREEN, display: "inline-flex", alignItems: "center", gap: 6, paddingInline: 0 }}>
              <ArrowLeft size={17} style={{ transform: dir === "rtl" ? "scaleX(-1)" : undefined }} /> {t("Back", "رجوع")}
            </button>
          </div>
          <h1 style={{ fontFamily: SERIF, fontSize: 25, fontWeight: 700, margin: "8px 0 4px" }}>{mode === "register" ? t("Reserve your place", "احجز مقعدك") : t("Welcome back", "مرحبًا بعودتك")}</h1>
          <p style={{ fontSize: 13.5, color: MUTED, margin: 0 }}>{t("Pre-Ramadan Qur'an reading programme", "برنامج قراءة القرآن قبل رمضان")}</p>
        </div>
      </header>

      <div className="rp-rise" style={{ position: "relative", maxWidth: 440, margin: "0 auto", padding: "0 16px" }}>
        <div style={{ background: "#fff", borderRadius: 22, border: "1px solid #EEE9DF", boxShadow: "0 18px 40px rgba(15,45,31,.12)", padding: 18 }}>
          <div role="tablist" style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 4, padding: 4, borderRadius: 14, background: "#F3F1EC", marginBottom: 18 }}>
            {(["register", "signin"] as const).map((m) => (
              <button key={m} type="button" role="tab" aria-selected={mode === m} onClick={() => onMode(m)}
                style={{ minHeight: 42, border: 0, borderRadius: 11, fontWeight: 700, fontSize: 14, background: mode === m ? GREEN : "transparent", color: mode === m ? "#fff" : "#6b7280" }}>
                {m === "register" ? t("Register", "التسجيل") : t("Sign in", "تسجيل الدخول")}
              </button>
            ))}
          </div>

          {mode === "signin" ? (
            <form onSubmit={onSignIn} style={{ display: "grid", gap: 14 }}>
              <Field label={t("Student ID", "الرقم التعريفي")} icon={<Hash size={14} />}>
                <input className="rp-field" required autoCapitalize="characters" placeholder="TAH-RAM-001" value={login.id} onChange={(e) => setLogin({ ...login, id: e.target.value })} />
              </Field>
              <Field label={t("Last 4 digits of your WhatsApp number", "آخر ٤ أرقام من الواتساب")} icon={<Phone size={14} />}>
                <input className="rp-field" required inputMode="numeric" pattern="[0-9]{4}" maxLength={4} placeholder="1234" value={login.last4} onChange={(e) => setLogin({ ...login, last4: e.target.value })} />
              </Field>
              {alert(loginMsg)}
              <button className="rp-btn" style={primary} disabled={busy}>{busy ? spinner : t("Sign in and continue", "ادخل وتابع")}</button>
            </form>
          ) : open ? (
            <form onSubmit={onRegister} style={{ display: "grid", gap: 14 }}>
              <Field label={t("Full name", "الاسم الكامل")} icon={<User size={14} />}>
                <input className="rp-field" required minLength={2} autoComplete="name" value={form.full_name} onChange={set("full_name")} />
              </Field>
              <Field label={t("WhatsApp number (with country code)", "رقم الواتساب (مع رمز الدولة)")} icon={<Phone size={14} />}>
                <input className="rp-field" required type="tel" autoComplete="tel" placeholder="+234 801 234 5678" value={form.phone} onChange={set("phone")} />
              </Field>
              <Field label={t("Your reading level", "مستواك في القراءة")}>
                <select className="rp-field" value={form.level} onChange={set("level")}>
                  <option value="beginner">{t("I can't read Arabic yet", "لا أقرأ العربية بعد")}</option>
                  <option value="knows_letters">{t("I know the letters", "أعرف الحروف")}</option>
                  <option value="slow_reader">{t("I read slowly and want to improve", "أقرأ ببطء وأريد التحسّن")}</option>
                </select>
              </Field>
              <Field label={t("Best time for class", "الوقت الأنسب للحصة")}>
                <select className="rp-field" value={form.preferred_slot} onChange={set("preferred_slot")}>
                  <option value="fajr">{t("After Fajr", "بعد الفجر")}</option>
                  <option value="morning">{t("Morning", "الصباح")}</option>
                  <option value="afternoon">{t("Afternoon", "بعد الظهر")}</option>
                  <option value="evening">{t("Evening", "المساء")}</option>
                  <option value="night">{t("Night", "الليل")}</option>
                </select>
              </Field>
              <button type="button" className="rp-link" aria-expanded={showOptional} onClick={() => setShowOptional(!showOptional)} style={{ ...linkStyle, color: GREEN, textAlign: "start", padding: 0 }}>
                {showOptional ? "−" : "+"} {t("Add email or a note (optional)", "أضف بريدًا أو ملاحظة (اختياري)")}
              </button>
              {showOptional && (
                <>
                  <Field label={t("Email", "البريد الإلكتروني")} icon={<Mail size={14} />}>
                    <input className="rp-field" type="email" autoComplete="email" value={form.email} onChange={set("email")} />
                  </Field>
                  <Field label={t("Anything we should know?", "هل من ملاحظات؟")}>
                    <textarea className="rp-field" style={{ padding: 12, minHeight: 80 }} maxLength={500} value={form.notes} onChange={set("notes")} />
                  </Field>
                </>
              )}
              {alert(error)}
              <button className="rp-btn" style={primary} disabled={busy}>{busy ? spinner : t("Register and begin", "سجّل وابدأ")}</button>
              <p style={{ margin: 0, fontSize: 12, lineHeight: 1.6, color: "#6b7280", textAlign: "center" }}>
                {t("Next: six short letter stages. Your place is confirmed after the academy approves your registration.", "التالي: ست مراحل قصيرة في الحروف. يتأكد مقعدك بعد موافقة الأكاديمية على تسجيلك.")}
              </p>
            </form>
          ) : (
            <p style={{ margin: 0, textAlign: "center", color: "#92400E", fontWeight: 600 }}>{full ? t("Alhamdulillah! All available places in our Ramadan Reading Programme have been filled. Jazakumullahu Khayran for your interest. Registration is now closed. May Allah reward your intention to learn His Book.", "الحمد لله، اكتمل العدد المسموح به في برنامج قراءة القرآن لرمضان. جزاكم الله خيرًا على اهتمامكم، ونَسأل الله أن يكتب لكم أجر نية تعلّم كتابه.") : t("Registration is closed.", "التسجيل مغلق.")}</p>
          )}
        </div>
      </div>
    </div>
  );
}
