/** Public entry to the pre-Ramadan programme: a welcome screen, then a separate register / sign-in screen. */
import { CSSProperties, FormEvent, ReactNode, useEffect, useState } from "react";
import { ArrowLeft, ArrowRight, Hash, Loader2, Mail, Phone, User } from "lucide-react";
import { useLanguage } from "@/contexts/LanguageContext";
import ClassCountdown from "@/components/readingclass/ClassCountdown";

const GOLD = "#C9A84C";
const DEEP = "#0f2d1f";
const GREEN = "#064E3B";
const SERIF = "'Playfair Display','Cormorant Garamond',Georgia,serif";
const ARABIC = "'Amiri','Scheherazade New',serif";
const PATTERN = `url("data:image/svg+xml,%3Csvg width='88' height='88' viewBox='0 0 88 88' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='none' stroke='%23C9A84C' stroke-width='.8'%3E%3Crect x='22' y='22' width='44' height='44'/%3E%3Crect x='22' y='22' width='44' height='44' transform='rotate(45 44 44)'/%3E%3Ccircle cx='44' cy='44' r='10'/%3E%3Cpath d='M0 44h13M75 44h13M44 0v13M44 75v13'/%3E%3C/g%3E%3C/svg%3E")`;

const CSS = `
@keyframes rpRise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@keyframes rpGlow{0%,100%{opacity:.55}50%{opacity:1}}
.rp-rise{animation:rpRise .8s cubic-bezier(.2,.7,.2,1) both}
.rp-glow{animation:rpGlow 5s ease-in-out infinite}
.rp-btn{width:100%;min-height:56px;border:0;border-radius:16px;display:flex;align-items:center;justify-content:center;gap:10px;font-size:16px;font-weight:700;cursor:pointer;transition:transform .15s}
.rp-btn:active{transform:scale(.985)}
.rp-btn:disabled{opacity:.6}
.rp-field{width:100%;min-height:52px;border:1.5px solid #E5E0D8;border-radius:14px;background:#FAFAF8;padding:0 14px;font-size:15px;color:#1a1a1a;outline:none;transition:border-color .2s,box-shadow .2s}
.rp-field:focus{border-color:${GOLD};background:#fff;box-shadow:0 0 0 4px rgba(201,168,76,.15)}
.rp-btn:focus-visible,.rp-link:focus-visible{outline:2px solid ${GOLD};outline-offset:3px}
@media (prefers-reduced-motion:reduce){.rp-rise,.rp-glow{animation:none}}
`;

const delay = (s: number): CSSProperties => ({ animationDelay: `${s}s` });
const linkStyle: CSSProperties = { background: "none", border: 0, cursor: "pointer", fontSize: 14, fontWeight: 600, padding: 10 };

const Crescent = ({ size = 56 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
    <path fill={GOLD} d="M40 6a27 27 0 1 0 18 40A22 22 0 0 1 40 6Z" />
    <path fill="#F4E3B0" className="rp-glow" d="m48 18 2.4 6.6L57 27l-6.600 2.400L48 36l-2.400-6.600L39 27l6.600-2.400Z" />
  </svg>
);

type Welcome = {
  title: string; now: number; open: boolean; full: boolean; placesLeft: number | null;
  deadlineMs: number | null; startMs: number | null; live: boolean;
  onRegister: () => void; onSignIn: () => void;
};

export function ProgrammeWelcome({ title, now, open, full, placesLeft, deadlineMs, startMs, live, onRegister, onSignIn }: Welcome) {
  const { t, dir } = useLanguage();
  const left = deadlineMs ? Math.max(0, deadlineMs - now) : 0;
  const d = Math.floor(left / 86_400_000), h = Math.floor((left % 86_400_000) / 3_600_000), m = Math.floor((left % 3_600_000) / 60_000);
  const labels: [string, string, string, string] = [t("Days", "أيام"), t("Hours", "ساعات"), t("Min", "دقائق"), t("Sec", "ثوان")];

  return (
    <div dir={dir} style={{ position: "relative", overflow: "hidden", minHeight: "calc(100dvh - 66px)", background: `radial-gradient(120% 70% at 50% 0%,#17503a 0%,${DEEP} 55%,#071a12 100%)`, color: "#fff" }}>
      <style>{CSS}</style>
      <div aria-hidden="true" style={{ position: "absolute", inset: 0, backgroundImage: PATTERN, opacity: 0.07 }} />
      <div style={{ position: "relative", maxWidth: 480, margin: "0 auto", padding: "36px 22px 40px", textAlign: "center" }}>
        <div className="rp-rise"><Crescent /></div>
        <p className="rp-rise" lang="ar" dir="rtl" style={{ ...delay(0.15), fontFamily: ARABIC, fontSize: 27, lineHeight: 1.9, color: "#F4E3B0", margin: "14px 0 0" }}>
          السَّلَامُ عَلَيْكُمْ وَرَحْمَةُ اللهِ وَبَرَكَاتُهُ
        </p>
        <h1 className="rp-rise" style={{ ...delay(0.3), fontFamily: SERIF, fontSize: 32, lineHeight: 1.2, fontWeight: 700, margin: "14px 0 0" }}>
          {t("Welcome. You have taken a bold step.", "أهلًا بك. لقد خطوت خطوة مباركة.")}
        </h1>
        <p className="rp-rise" style={{ ...delay(0.45), fontSize: 15, lineHeight: 1.7, color: "rgba(255,255,255,.82)", margin: "14px 0 0" }}>
          {t("Your journey with the Qur'an begins here, before Ramadan arrives. You do not need to be perfect. You only need to begin, one letter at a time.",
             "رحلتك مع القرآن تبدأ هنا قبل قدوم رمضان. لا يُشترط أن تكون متقنًا، يكفي أن تبدأ، حرفًا حرفًا.")}
        </p>

        <figure className="rp-rise" style={{ ...delay(0.6), margin: "26px 0 0", padding: "18px 16px", borderTop: "1px solid rgba(201,168,76,.35)", borderBottom: "1px solid rgba(201,168,76,.35)" }}>
          <blockquote lang="ar" dir="rtl" style={{ fontFamily: ARABIC, fontSize: 21, lineHeight: 2, margin: 0 }}>
            «وَالَّذِي يَقْرَأُ الْقُرْآنَ وَيَتَتَعْتَعُ فِيهِ وَهُوَ عَلَيْهِ شَاقٌّ لَهُ أَجْرَانِ»
          </blockquote>
          <figcaption style={{ fontSize: 13, lineHeight: 1.6, color: "rgba(255,255,255,.72)", marginTop: 8 }}>
            {t("The one who struggles to read the Qur'an, finding it difficult, has two rewards. (Ṣaḥīḥ Muslim 798)", "صحيح مسلم ٧٩٨")}
          </figcaption>
        </figure>

        <div className="rp-rise" style={{ ...delay(0.75), marginTop: 26 }}>
          <p style={{ fontSize: 11, fontWeight: 800, letterSpacing: ".18em", textTransform: "uppercase", color: GOLD, margin: "0 0 4px" }}>{title}</p>
          {live ? (
            <p style={{ fontSize: 17, fontWeight: 700 }}>{t("Class is live now", "الحصة مباشرة الآن")}</p>
          ) : startMs !== null && startMs > now ? (
            <>
              <p style={{ fontSize: 14, margin: "0 0 10px", color: "rgba(255,255,255,.8)" }}>{t("Classes begin in", "تبدأ الحصص بعد")}</p>
              <ClassCountdown targetMs={startMs} labels={labels} />
            </>
          ) : null}
          {open && (
            <p style={{ fontSize: 13, marginTop: 12, color: "rgba(255,255,255,.75)" }}>
              {placesLeft !== null && <strong style={{ color: "#F4E3B0" }}>{t(`${placesLeft} places left`, `بقي ${placesLeft} مقعدًا`)}</strong>}
              {left > 0 && <> · {t(`registration closes in ${d}d ${h}h ${m}m`, `يغلق التسجيل بعد ${d} يوم ${h} ساعة ${m} دقيقة`)}</>}
            </p>
          )}
        </div>

        <div className="rp-rise" style={{ ...delay(0.9), marginTop: 22 }}>
          {open ? (
            <>
              <button type="button" className="rp-btn" onClick={onRegister} style={{ background: "linear-gradient(135deg,#E3C36B,#C9922A)", color: "#1c1303", boxShadow: "0 10px 30px rgba(201,146,42,.35)" }}>
                {t("Register / Sign up", "سجّل الآن")} <ArrowRight size={19} style={{ transform: dir === "rtl" ? "scaleX(-1)" : undefined }} />
              </button>
              <button type="button" className="rp-link" onClick={onSignIn} style={{ ...linkStyle, marginTop: 8, color: "rgba(255,255,255,.85)" }}>
                {t("Already registered? Sign in", "مسجّل من قبل؟ ادخل")}
              </button>
            </>
          ) : (
            <>
              <p style={{ marginBottom: 12, color: "#F4E3B0", fontWeight: 600 }}>{full ? t("All places are taken.", "اكتمل العدد.") : t("Registration is closed.", "التسجيل مغلق.")}</p>
              <button type="button" className="rp-btn" onClick={onSignIn} style={{ background: "#F4E3B0", color: DEEP }}>{t("Sign in", "تسجيل الدخول")}</button>
            </>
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
    <div dir={dir} style={{ minHeight: "calc(100dvh - 66px)", background: "#FDFCF9", paddingBottom: 40 }}>
      <style>{CSS}</style>
      <header style={{ position: "relative", background: `linear-gradient(160deg,#042E22,${GREEN})`, color: "#fff", textAlign: "center", padding: "18px 20px 64px" }}>
        <div aria-hidden="true" style={{ position: "absolute", inset: 0, backgroundImage: PATTERN, opacity: 0.08 }} />
        <div style={{ position: "relative", maxWidth: 440, margin: "0 auto" }}>
          <div style={{ textAlign: "start" }}>
            <button type="button" className="rp-link" onClick={onBack} style={{ ...linkStyle, color: "#F4E3B0", display: "inline-flex", alignItems: "center", gap: 6, paddingInline: 0 }}>
              <ArrowLeft size={17} style={{ transform: dir === "rtl" ? "scaleX(-1)" : undefined }} /> {t("Back", "رجوع")}
            </button>
          </div>
          <Crescent size={40} />
          <p lang="ar" dir="rtl" style={{ fontFamily: ARABIC, fontSize: 21, color: "#F4E3B0", margin: "6px 0 0" }}>بِسْمِ اللهِ الرَّحْمَٰنِ الرَّحِيمِ</p>
          <h1 style={{ fontFamily: SERIF, fontSize: 25, fontWeight: 700, margin: "8px 0 4px" }}>{mode === "register" ? t("Reserve your place", "احجز مقعدك") : t("Welcome back", "مرحبًا بعودتك")}</h1>
          <p style={{ fontSize: 13.5, color: "rgba(255,255,255,.78)", margin: 0 }}>{t("Pre-Ramadan Qur'an reading programme", "برنامج قراءة القرآن قبل رمضان")}</p>
        </div>
      </header>

      <div className="rp-rise" style={{ position: "relative", maxWidth: 440, margin: "-40px auto 0", padding: "0 16px" }}>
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
            <p style={{ margin: 0, textAlign: "center", color: "#92400E", fontWeight: 600 }}>{full ? t("All places are taken.", "اكتمل العدد.") : t("Registration is closed.", "التسجيل مغلق.")}</p>
          )}
        </div>
      </div>
    </div>
  );
}
