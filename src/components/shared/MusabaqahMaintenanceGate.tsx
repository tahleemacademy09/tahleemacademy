import { BookOpen, MoonStar } from "lucide-react";

const MusabaqahMaintenanceGate = () => (
  <main
    dir="ltr"
    style={{
      minHeight: "100dvh",
      display: "flex",
      alignItems: "center",
      justifyContent: "center",
      padding: "24px",
      background: "radial-gradient(ellipse at top, #104b36 0%, #06291e 48%, #03170f 100%)",
      color: "#f8faf7",
      textAlign: "center",
      fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif",
    }}
  >
    <section style={{ width: "100%", maxWidth: 440 }}>
      <div style={{ width: 76, height: 76, borderRadius: 24, margin: "0 auto 24px", display: "grid", placeItems: "center", background: "rgba(52,211,153,.14)", border: "1px solid rgba(110,231,183,.35)", color: "#6ee7b7" }}>
        <MoonStar size={36} strokeWidth={1.7} />
      </div>
      <p style={{ color: "#6ee7b7", fontSize: 14, letterSpacing: 2, fontWeight: 700, marginBottom: 12 }}>TAHLEEM ACADEMY</p>
      <h1 style={{ fontSize: 27, lineHeight: 1.3, fontWeight: 750, margin: "0 0 10px" }}>Musābaqah is being prepared</h1>
      <p lang="ar" dir="rtl" style={{ color: "#e8c978", fontSize: 25, lineHeight: 1.8, margin: "12px 0" }}>وَقُل رَّبِّ زِدْنِي عِلْمًا</p>
      <p style={{ color: "#cbd5d0", fontSize: 15, lineHeight: 1.8, margin: "0 auto 18px", maxWidth: 370 }}>
        We are making preparations for the upcoming Musābaqah. Please check back later, in shā’ Allāh.
      </p>
      <div style={{ display: "inline-flex", alignItems: "center", gap: 9, borderRadius: 999, padding: "10px 15px", background: "rgba(255,255,255,.06)", border: "1px solid rgba(255,255,255,.1)", color: "#e8c978", fontSize: 13 }}>
        <BookOpen size={16} /> May Allah grant us beneficial knowledge.
      </div>
      <p style={{ color: "#94a3a0", fontSize: 12, marginTop: 28 }}>Jazākumullāhu khayran for your patience.</p>
    </section>
  </main>
);

export default MusabaqahMaintenanceGate;
