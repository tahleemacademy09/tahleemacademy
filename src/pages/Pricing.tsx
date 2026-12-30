/*  src/pages/Pricing.tsx
    Public Pricing Page — Tahleem Academy
    Shows registration fee, monthly & fatrah fees per level,
    what's included, FAQ, and CTA to register
*/
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  CheckCircle2, Star, BookOpen, Mic, Video, MessageCircle,
  FileText, GraduationCap, Shield, ChevronDown, ChevronUp,
  ArrowRight, Sparkles, Clock, Users, Trophy
} from "lucide-react";

const G      = "#064E3B";
const GM     = "#075E54";
const LIGHT  = "#F0FDF4";
const GOLD   = "#D4A843";
const GOLDBG = "#FFFBEB";

const fmt = (n: number) => `₦${n.toLocaleString()}`;

const LEVELS = [
  {
    id:      "tamhidi",
    name:    "Foundation (Tamhidi)",
    nameAr:  "التمهيدي",
    color:   "#B45309",
    bg:      "#FFFBEB",
    border:  "#FCD34D",
    monthly: 10000,
    fatrah: 30000,
    badge:   null,
    desc:    "Build a sound foundation in reading, writing and understanding simple Arabic. Students begin with short, accessible hadith and essential Islamic teachings, developing the language and knowledge needed for everyday practice.",
    suits:   "Complete beginners",
    includes: [
      "Arabic letters and their sounds",
      "Short vowels, sukun, shaddah and tanwin",
      "Joining letters and first words",
      "Reading and understanding short hadith from selected beginner collections",
      "Basic hadith vocabulary and simple explanations of their meanings",
      "Daily duas, Islamic manners (Adab) and practical etiquettes",
      "Short surahs, stories from the Seerah and essential beliefs",
      "Guided reading, pronunciation and writing practice",
      "Live classes and learning materials",
    ],
  },
  {
    id:      "beginner",
    name:    "Beginner",
    nameAr:  "المبتدئ",
    color:   "#16A34A",
    bg:      "#F0FDF4",
    border:  "#86EFAC",
    monthly: 10000,
    fatrah: 30000,
    badge:   null,
    desc:    "Develop confident Qur'an reading while building essential Arabic and Islamic knowledge through short hadith, selected surahs, daily worship and the foundations of good character.",
    suits:   "New students, ages 8+",
    includes: [
      "Quran reading from scratch (Noorani Qaida)",
      "Basic Tajweed rules",
      "Arabic alphabet & beginner vocabulary",
      "Selected short hadith: reading, memorisation and simple meanings",
      "Seerah highlights, Islamic manners and daily worship",
      "Foundational Aqeedah and Fiqh for everyday practice",
      "Weekly live class sessions",
      "Course materials & recordings",
    ],
  },
  {
    id:      "intermediate",
    name:    "Intermediate",
    nameAr:  "المتوسط",
    color:   "#2563EB",
    bg:      "#EFF6FF",
    border:  "#93C5FD",
    monthly: 10000,
    fatrah: 30000,
    badge:   "Most Popular",
    desc:    "Strengthen fluent Qur'an recitation and memorisation while progressing into structured Arabic grammar, hadith studies, Fiqh, Aqeedah and Seerah.",
    suits:   "Students who completed beginner or equivalent",
    includes: [
      "Full Tajweed rules with practice",
      "Surah memorization (Al-Hifdh)",
      "Arabic grammar (Nahw & Sarf basics)",
      "Selected hadith study with meanings and lessons",
      "Fiqh, Aqeedah and Seerah with practical applications",
      "Bi-weekly live sessions",
      "Assignments & progress tracking",
      "Access to recordings library",
    ],
  },
  {
    id:      "advanced",
    name:    "Advanced",
    nameAr:  "المتقدم",
    color:   "#7C3AED",
    bg:      "#F5F3FF",
    border:  "#C4B5FD",
    monthly: 10000,
    fatrah: 30000,
    badge:   null,
    desc:    "Advance towards independent and precise Qur'an recitation while deepening your study of Arabic language, hadith, Tafseer, Fiqh, Aqeedah and classical Islamic texts.",
    suits:   "Students with strong Quran & Arabic foundation",
    includes: [
      "Advanced Tajweed & Qira'at",
      "Quran memorization (Hifdh) with revision",
      "Advanced Arabic language & literature",
      "Hadith study: meanings, benefits and introductory terminology",
      "Detailed Fiqh, Aqeedah, Tafseer and Seerah",
      "Advanced reading and comprehension of selected Arabic texts",
      "Weekly live sessions + private sessions",
      "Direct teacher access",
      "Transcripts & certificates",
      "All recordings & materials",
      "Priority exam & assessment slots",
    ],
  },
];

const FAQS = [
  {
    q: "What is the registration fee for?",
    a: "The one-time ₦5,000 registration fee covers your account setup, the entrance examination, and the 3-stage recitation proficiency test. Once you pass and are assigned a level, your monthly or fatrah subscription begins."
  },
  {
    q: "How is my level determined?",
    a: "Your level is determined through a 3-stage process: (1) You submit an audio recording of your Quran recitation, (2) Tahleem scores your accuracy, (3) a teacher conducts a short live session to evaluate your Tajweed. The admin then assigns you to the appropriate level based on all three stages."
  },
  {
    q: "Can I switch levels?",
    a: "Yes. After each fatrah, the admin reviews your progress and can promote you to the next level. Your fees will be adjusted accordingly."
  },
  {
    q: "What payment methods are accepted?",
    a: "We accept all major debit/credit cards and bank transfers through Paystack. All payments are secured and encrypted."
  },
  {
    q: "What is the difference between monthly and fatrah payment?",
    a: "Monthly payment gives you access for one month. Fatrah payment (3 months) gives you the same access for the full fatrah — the fee is simply 3× the monthly rate. There is no discount, but it avoids re-paying every month."
  },
  {
    q: "Is there a free trial?",
    a: "New students get a 7-day grace period after registration before needing to make their first subscription payment. This allows you to explore the platform after your entrance exam."
  },
  {
    q: "What happens if I miss a payment?",
    a: "After the grace period, access to courses and other features will be restricted until payment is completed. You can pay anytime from the Enrollment & Payment page in your dashboard."
  },
];

const Pricing = () => {
  const navigate = useNavigate();
  const [billing, setBilling] = useState<"monthly"|"fatrah">("monthly");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});
  const [openFaq, setOpenFaq] = useState<number | null>(null);

  return (
    <div style={{ fontFamily: "-apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif", background: "#fff", minHeight: "100vh" }}>
      <style>{`
        @keyframes fadeUp { from { opacity:0; transform:translateY(18px); } to { opacity:1; transform:none; } }
        @keyframes shimmer { 0%,100%{opacity:.7} 50%{opacity:1} }
        .price-card { transition: transform .2s, box-shadow .2s; }
        .price-card:hover { transform: translateY(-4px); box-shadow: 0 20px 48px rgba(0,0,0,.12) !important; }
        .faq-item { border-bottom: 1px solid #e5e7eb; }
        .reg-glow { box-shadow: 0 0 0 4px rgba(212,168,67,.25), 0 8px 32px rgba(212,168,67,.2); }
      `}</style>

      {/* ── HERO ─────────────────────────────────────────────── */}
      <div style={{ background: `linear-gradient(135deg, ${G} 0%, ${GM} 60%, #047857 100%)`, padding: "24px 20px", textAlign: "center", position: "relative", overflow: "hidden" }}>
        {/* Islamic pattern overlay */}
        <div style={{ position: "absolute", inset: 0, opacity: .04, backgroundImage: `url("data:image/svg+xml,%3Csvg width='60' height='60' viewBox='0 0 60 60' xmlns='http://www.w3.org/2000/svg'%3E%3Cg fill='%23fff'%3E%3Cpath d='M30 0l30 30-30 30L0 30z'/%3E%3C/g%3E%3C/svg%3E")`, backgroundSize: "60px 60px" }} />
        <div style={{ position: "relative", maxWidth: 620, margin: "0 auto" }}>
          <p lang="ar" dir="rtl" style={{ fontFamily: "'Aref Ruqaa','Amiri',serif", fontSize: 20, lineHeight: 1.7, color: "#fff", margin: "0 0 4px" }}>بسم الله الرحمن الرحيم</p>
          <h1 style={{ fontSize: 24, fontWeight: 800, color: "#fff", margin: "0 0 14px", lineHeight: 1.15 }}>
            Simple, Transparent Pricing
          </h1>
          {/* Billing toggle */}
          <div style={{ display: "inline-flex", background: "rgba(255,255,255,.12)", borderRadius: 40, padding: 4, gap: 2 }}>
            {(["monthly","fatrah"] as const).map(b => (
              <button key={b} onClick={() => setBilling(b)}
                style={{ padding: "8px 16px", borderRadius: 36, border: "none", cursor: "pointer", fontSize: 14, fontWeight: 700, transition: "all .2s",
                  background: billing === b ? "#fff" : "transparent",
                  color: billing === b ? G : "rgba(255,255,255,.75)",
                }}>
                {b === "monthly" ? "Monthly" : "Per Fatrah (3 months)"}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* ── REGISTRATION FEE BANNER ───────────────────────────── */}
      <div style={{ maxWidth: 760, margin: "0 auto", padding: "28px 20px 0" }}>
        <div className="reg-glow" style={{ background: GOLDBG, border: `2px solid ${GOLD}`, borderRadius: 18, padding: "20px 24px", display: "flex", flexWrap: "wrap" as const, alignItems: "center", gap: 16, animation: "fadeUp .4s ease" }}>
          <div style={{ width: 50, height: 50, borderRadius: "50%", background: GOLD, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
            <Star style={{ width: 24, height: 24, color: "#fff", fill: "#fff" }} />
          </div>
          <div style={{ flex: 1, minWidth: 200 }}>
            <div style={{ fontWeight: 800, fontSize: 17, color: "#92400E" }}>One-Time Registration Fee — {fmt(5000)}</div>
            <div style={{ fontSize: 13, color: "#A16207", marginTop: 3, lineHeight: 1.5 }}>
              Covers your entrance exam + 3-stage recitation proficiency test + account setup. Paid once before your first subscription.
            </div>
          </div>
          <button onClick={() => navigate("/register")} style={{ background: GOLD, color: "#fff", border: "none", borderRadius: 12, padding: "12px 22px", fontWeight: 800, fontSize: 14, cursor: "pointer", display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
            Register <ArrowRight size={16} />
          </button>
        </div>
      </div>

      {/* ── LEVEL CARDS ──────────────────────────────────────── */}
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "32px 20px 20px" }}>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 250px), 1fr))", gap: 20 }}>
          {LEVELS.map((lv, i) => (
            <div key={lv.id} className="price-card"
              style={{ border: `2px solid ${lv.id === "intermediate" ? lv.color : lv.border}`, borderRadius: 20, overflow: "hidden", background: "#fff", boxShadow: lv.id === "intermediate" ? `0 12px 40px rgba(37,99,235,.15)` : "0 2px 12px rgba(0,0,0,.06)", position: "relative", animation: `fadeUp ${.3 + i * .1}s ease` }}>
              {/* Badge */}
              {lv.badge && (
                <div style={{ position: "absolute", top: 16, right: 16, background: lv.color, color: "#fff", fontSize: 11, fontWeight: 800, padding: "4px 12px", borderRadius: 20 }}>
                  {lv.badge}
                </div>
              )}
              {/* Header */}
              <div style={{ background: lv.bg, padding: "24px 24px 20px", borderBottom: `1px solid ${lv.border}` }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
                  <GraduationCap style={{ width: 22, height: 22, color: lv.color }} />
                  <div>
                    <div style={{ fontWeight: 800, fontSize: 20, color: G }}>{lv.name}</div>
                    <div style={{ fontSize: 13, color: lv.color, fontFamily: "serif" }} dir="rtl">{lv.nameAr}</div>
                  </div>
                </div>
                <p style={{ fontSize: 13, color: "#555", lineHeight: 1.5, margin: "0 0 16px" }}>{lv.desc}</p>
                {/* Price */}
                <div style={{ display: "flex", alignItems: "flex-end", gap: 6, marginBottom: 4 }}>
                  <span style={{ fontSize: 38, fontWeight: 900, color: G, lineHeight: 1 }}>
                    {fmt(billing === "monthly" ? lv.monthly : lv.fatrah)}
                  </span>
                  <span style={{ fontSize: 14, color: "#888", marginBottom: 6 }}>
                    /{billing === "monthly" ? "month" : "fatrah"}
                  </span>
                </div>
                <div style={{ fontSize: 12, color: "#777", marginTop: 5 }}>
                  International students: ${billing === "monthly" ? "10" : "30"} USD/{billing === "monthly" ? "month" : "fatrah"}
                </div>
                {billing === "fatrah" && (
                  <div style={{ fontSize: 12, color: "#888" }}>
                    = {fmt(lv.monthly)}/month × 3 months
                  </div>
                )}
                <div style={{ marginTop: 8, fontSize: 12, color: "#666", display: "flex", alignItems: "center", gap: 5 }}>
                  <Users size={12} /> Suits: {lv.suits}
                </div>
              </div>
              {/* Includes */}
              <div style={{ padding: "20px 24px 24px" }}>
                <div style={{ fontSize: 12, fontWeight: 700, color: "#999", textTransform: "uppercase" as const, letterSpacing: .5, marginBottom: 12 }}>What's Included</div>
                <div style={{ display: "flex", flexDirection: "column", gap: 9 }}>
                  {(expanded[lv.id] ? lv.includes : lv.includes.slice(0, 3)).map((item, j) => (
                    <div key={j} style={{ display: "flex", alignItems: "flex-start", gap: 10 }}>
                      <CheckCircle2 style={{ width: 16, height: 16, color: lv.color, flexShrink: 0, marginTop: 1 }} />
                      <span style={{ fontSize: 13, color: "#374151", lineHeight: 1.4 }}>{item}</span>
                    </div>
                  ))}
                </div>
                {lv.includes.length > 3 && (
                  <button type="button" aria-expanded={!!expanded[lv.id]} onClick={() => setExpanded(x => ({ ...x, [lv.id]: !x[lv.id] }))}
                    style={{ marginTop: 12, padding: 0, border: "none", background: "none", color: lv.color, fontSize: 13, fontWeight: 700, cursor: "pointer" }}>
                    {expanded[lv.id] ? "Read less" : "Read more"}
                  </button>
                )}
                <button onClick={() => navigate("/register")}
                  style={{ marginTop: 24, width: "100%", padding: "13px", borderRadius: 12, border: `2px solid ${lv.color}`, background: lv.id === "intermediate" ? lv.color : "transparent", color: lv.id === "intermediate" ? "#fff" : lv.color, fontWeight: 700, fontSize: 14, cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "center", gap: 8, transition: "all .2s" }}>
                  Register <ArrowRight size={15} />
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* ── QURAN PROGRAMMES ─────────────────────────────────── */}
      <div style={{ maxWidth: 1100, margin: "0 auto", padding: "32px 20px 12px" }}>
        <h2 style={{ fontSize: 26, fontWeight: 900, color: G, textAlign: "center", marginBottom: 20 }}>Qur'an Programmes</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", gap: 20 }}>
          {[
            { name: "Qur'an Recitation Fluency & Complete Hifdh", nameAr: "إتقان التلاوة وحفظ القرآن الكريم كاملاً", monthly: 20000, desc: "A complete Qur'an programme combining accurate, fluent recitation with memorisation of the entire Qur'an. Students strengthen their Makharij and Tajweed, build reading fluency from cover to cover, memorise progressively and maintain their memorisation through a structured revision plan under teacher guidance.",
              items: ["Makharij, Sifaat and practical Tajweed correction", "Guided, fluent recitation of the entire Qur'an", "Progressive memorisation of the complete Qur'an", "Daily, weekly and cumulative Hifdh revision", "Teacher listening, correction and assessment", "Personal progress tracking by surah and juz"] },
          ].map(pr => (
            <div key={pr.name} style={{ border: "1px solid #e5e7eb", borderRadius: 18, padding: 24, background: "#fff" }}>
              <div style={{ fontWeight: 800, fontSize: 19, color: G }}>{pr.name}</div>
              <div dir="rtl" lang="ar" style={{ fontFamily: "'Amiri',serif", fontSize: 18, color: "#8a6a14", textAlign: "left" }}>{pr.nameAr}</div>
              <p style={{ fontSize: 14, color: "#555", lineHeight: 1.6 }}>{pr.desc}</p>
              <div style={{ display: "flex", alignItems: "baseline", gap: 6, margin: "14px 0 18px", padding: "12px 14px", borderRadius: 12, background: GOLDBG, border: `1px solid ${GOLD}` }}>
                <strong style={{ fontSize: 28, color: G }}>{fmt(pr.monthly)}</strong>
                <span style={{ fontSize: 13, color: "#8a6a14" }}>/ month</span>
              </div>
              <div style={{ fontSize: 12, color: "#777", margin: "-8px 0 14px" }}>International students: $20 USD/month</div>
              {pr.items.map(item => (
                <div key={item} style={{ display: "flex", gap: 10, marginBottom: 9 }}>
                  <CheckCircle2 style={{ width: 16, height: 16, color: G, flexShrink: 0, marginTop: 1 }} />
                  <span style={{ fontSize: 13, color: "#374151" }}>{item}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* ── HOW IT WORKS ─────────────────────────────────────── */}
      <div style={{ background: LIGHT, padding: "52px 20px", marginTop: 20 }}>
        <div style={{ maxWidth: 800, margin: "0 auto" }}>
          <h2 style={{ fontSize: 28, fontWeight: 900, color: G, textAlign: "center", marginBottom: 8 }}>How Enrolment Works</h2>
          <p style={{ textAlign: "center", color: "#666", fontSize: 15, marginBottom: 36 }}>From registration to your first class in 4 steps</p>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))", gap: 20 }}>
            {[
              { icon: <Shield size={26} color={GM} />, step: "1", title: "Pay Registration", desc: "One-time ₦5,000 to unlock your entrance process", color: GOLD },
              { icon: <FileText size={26} color={GM} />, step: "2", title: "Fill Form & Exam", desc: "Complete onboarding form + written entrance exam", color: "#3B82F6" },
              { icon: <Mic size={26} color={GM} />, step: "3", title: "Recitation Test", desc: "3-stage proficiency test: audio → Tahleem score → live session", color: "#8B5CF6" },
              { icon: <Trophy size={26} color={GM} />, step: "4", title: "Level Assigned", desc: "Admin reviews all results and assigns your level", color: "#16A34A" },
            ].map((s, i) => (
              <div key={i} style={{ background: "#fff", borderRadius: 16, padding: "22px 18px", textAlign: "center", border: "1px solid #e5e7eb", boxShadow: "0 2px 8px rgba(0,0,0,.05)", animation: `fadeUp ${.3 + i * .1}s ease` }}>
                <div style={{ width: 52, height: 52, borderRadius: "50%", background: LIGHT, border: `2px solid ${s.color}`, display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 12px" }}>
                  {s.icon}
                </div>
                <div style={{ fontSize: 11, fontWeight: 800, color: s.color, marginBottom: 6, textTransform: "uppercase" as const, letterSpacing: 1 }}>Step {s.step}</div>
                <div style={{ fontWeight: 700, fontSize: 15, color: G, marginBottom: 6 }}>{s.title}</div>
                <div style={{ fontSize: 12, color: "#666", lineHeight: 1.5 }}>{s.desc}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* ── RECITATION TEST STAGES ───────────────────────────── */}
      <div style={{ maxWidth: 800, margin: "0 auto", padding: "52px 20px" }}>
        <h2 style={{ fontSize: 28, fontWeight: 900, color: G, textAlign: "center", marginBottom: 8 }}>3-Stage Recitation Test</h2>
        <p style={{ textAlign: "center", color: "#666", fontSize: 15, marginBottom: 36 }}>
          Our unique proficiency evaluation ensures every student is placed at the right level
        </p>
        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {[
            {
              stage: "Stage 1",
              icon: <Mic size={22} color="#fff" />,
              bg:   "#7C3AED",
              title: "Audio Submission",
              desc:  "You record yourself reciting Surah Al-Fatiha (or assigned Surah). The audio is uploaded securely to our system for evaluation.",
              time:  "Takes ~5 minutes",
            },
            {
              stage: "Stage 2",
              icon: <Sparkles size={22} color="#fff" />,
              bg:   "#2563EB",
              title: "Tahleem Accuracy Score",
              desc:  "Tahleem automatically transcribes your recitation and compares it to the correct text. You receive an instant word-accuracy percentage score.",
              time:  "Instant result",
            },
            {
              stage: "Stage 3",
              icon: <Video size={22} color="#fff" />,
              bg:   "#16A34A",
              title: "Live Teacher Session",
              desc:  "A teacher schedules a short 10–15 minute live session with you to evaluate Tajweed, Makharij, and fluency in real time. This is the most important stage.",
              time:  "Scheduled within 48hrs",
            },
          ].map((s, i) => (
            <div key={i} style={{ display: "flex", gap: 16, background: "#fff", borderRadius: 16, padding: "20px", border: "1px solid #e5e7eb", boxShadow: "0 2px 8px rgba(0,0,0,.05)" }}>
              <div style={{ width: 46, height: 46, borderRadius: "50%", background: s.bg, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
                {s.icon}
              </div>
              <div style={{ flex: 1 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 4 }}>
                  <span style={{ fontSize: 11, fontWeight: 800, color: s.bg, textTransform: "uppercase" as const, letterSpacing: 1 }}>{s.stage}</span>
                  <span style={{ fontSize: 11, color: "#999", display: "flex", alignItems: "center", gap: 4 }}><Clock size={11} />{s.time}</span>
                </div>
                <div style={{ fontWeight: 700, fontSize: 16, color: G, marginBottom: 4 }}>{s.title}</div>
                <div style={{ fontSize: 13, color: "#555", lineHeight: 1.6 }}>{s.desc}</div>
              </div>
            </div>
          ))}
        </div>
        {/* Final scoring breakdown */}
        <div style={{ marginTop: 20, background: LIGHT, borderRadius: 16, padding: "18px 20px", border: `1px solid #86EFAC` }}>
          <div style={{ fontWeight: 700, color: G, fontSize: 14, marginBottom: 10 }}>Final Level Score Breakdown</div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap" as const }}>
            {[
              { label: "Entrance Exam", pct: "40%", color: GOLD },
              { label: "Tahleem Accuracy",   pct: "20%", color: "#2563EB" },
              { label: "Teacher Eval",  pct: "40%", color: "#16A34A" },
            ].map(s => (
              <div key={s.label} style={{ flex: 1, minWidth: 120, background: "#fff", borderRadius: 10, padding: "12px 14px", textAlign: "center", border: "1px solid #e5e7eb" }}>
                <div style={{ fontSize: 24, fontWeight: 900, color: s.color }}>{s.pct}</div>
                <div style={{ fontSize: 12, color: "#666", marginTop: 2 }}>{s.label}</div>
              </div>
            ))}
          </div>
          <div style={{ fontSize: 12, color: "#666", marginTop: 10 }}>+ Admin final approval to confirm level assignment</div>
        </div>
      </div>

      {/* ── FAQ ──────────────────────────────────────────────── */}
      <div style={{ background: LIGHT, padding: "52px 20px" }}>
        <div style={{ maxWidth: 700, margin: "0 auto" }}>
          <h2 style={{ fontSize: 28, fontWeight: 900, color: G, textAlign: "center", marginBottom: 32 }}>Frequently Asked Questions</h2>
          {FAQS.map((faq, i) => (
            <div key={i} className="faq-item">
              <button onClick={() => setOpenFaq(openFaq === i ? null : i)}
                style={{ width: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", padding: "18px 0", background: "none", border: "none", cursor: "pointer", textAlign: "left" as const }}>
                <span style={{ fontWeight: 700, fontSize: 15, color: G, flex: 1, paddingRight: 16 }}>{faq.q}</span>
                {openFaq === i ? <ChevronUp size={18} color={GM} /> : <ChevronDown size={18} color="#999" />}
              </button>
              {openFaq === i && (
                <div style={{ paddingBottom: 18, fontSize: 14, color: "#555", lineHeight: 1.7 }}>
                  {faq.a}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      {/* ── BOTTOM CTA ───────────────────────────────────────── */}
      <div style={{ background: `linear-gradient(135deg, ${G}, ${GM})`, padding: "60px 20px", textAlign: "center" }}>
        <div style={{ maxWidth: 520, margin: "0 auto" }}>
          <div lang="ar" dir="rtl" style={{ fontSize: 22, color: "rgba(255,255,255,.75)", fontFamily: "'Aref Ruqaa','Amiri',serif", marginBottom: 10 }}>اطلبوا العلم من المهد إلى اللحد</div>
          <h2 style={{ fontSize: 28, fontWeight: 900, color: "#fff", marginBottom: 12 }}>
            Begin Your Learning Journey Today
          </h2>
          <p style={{ color: "rgba(255,255,255,.75)", fontSize: 15, marginBottom: 28, lineHeight: 1.6 }}>
            Join Tahleem Academy — where authentic Islamic education meets modern learning.
          </p>
          <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" as const }}>
            <button onClick={() => navigate("/register")}
              style={{ background: GOLD, color: "#fff", border: "none", borderRadius: 14, padding: "14px 28px", fontWeight: 800, fontSize: 15, cursor: "pointer", display: "flex", alignItems: "center", gap: 8 }}>
              Register <ArrowRight size={17} />
            </button>
            <button onClick={() => navigate("/login")}
              style={{ background: "rgba(255,255,255,.12)", color: "#fff", border: "2px solid rgba(255,255,255,.3)", borderRadius: 14, padding: "14px 28px", fontWeight: 700, fontSize: 15, cursor: "pointer" }}>
              Already enrolled? Login
            </button>
          </div>
          <div style={{ marginTop: 20, display: "flex", justifyContent: "center", gap: 24, flexWrap: "wrap" as const }}>
            {[
              { icon: <Shield size={14} />, label: "Secure Paystack payment" },
              { icon: <CheckCircle2 size={14} />, label: "7-day grace period" },
              { icon: <BookOpen size={14} />, label: "Certified teachers" },
            ].map((t, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 6, color: "rgba(255,255,255,.6)", fontSize: 12 }}>
                {t.icon} {t.label}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

export default Pricing;

