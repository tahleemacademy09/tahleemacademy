import { useMemo, useState } from "react";
import { BookOpen, Search } from "lucide-react";
import { SEERAH_EPISODES } from "@/components/dashboard/SeerahData";

export default function StudentSeerahPage() {
  const [query, setQuery] = useState("");
  const episodes = useMemo(() => {
    const q = query.trim().toLocaleLowerCase();
    if (!q) return SEERAH_EPISODES;
    return SEERAH_EPISODES.filter((episode) =>
      [episode.title, episode.titleAr, episode.year, episode.content].some((value) => value.toLocaleLowerCase().includes(q))
    );
  }, [query]);

  return (
    <main style={{ maxWidth: 900, margin: "0 auto", padding: "22px 16px 90px", color: "#173528" }}>
      <header style={{ borderRadius: 22, padding: "24px 20px", marginBottom: 20, color: "#fff", background: "linear-gradient(135deg,#0b3828,#18543b)" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, color: "#e5c76d", fontSize: 12, fontWeight: 800, letterSpacing: 1 }}><BookOpen size={17} /> TAHLEEM ACADEMY · SEERAH</div>
        <h1 style={{ margin: "12px 0 4px", fontSize: 27, fontWeight: 900 }}>The Life of Prophet Muhammad ﷺ</h1>
        <p style={{ margin: 0, color: "#f0dfaa", fontFamily: "serif", fontSize: 20 }}>السيرة النبوية</p>
        <p style={{ margin: "12px 0 0", color: "#e5eee8", fontSize: 13, lineHeight: 1.6 }}>Read the Seerah episode by episode. Select any chapter and read the complete lesson.</p>
      </header>
      <label style={{ display: "flex", alignItems: "center", gap: 10, background: "#fff", border: "1px solid #e5e9e5", borderRadius: 14, padding: "11px 14px", marginBottom: 18 }}>
        <Search size={18} color="#8a9a8f" />
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search Seerah chapters..." style={{ border: 0, outline: 0, width: "100%", fontSize: 14, background: "transparent", color: "#173528" }} />
      </label>
      <div style={{ display: "grid", gap: 14 }}>
        {episodes.map((episode) => (
          <article key={episode.episode} id={`seerah-episode-${episode.episode}`} style={{ background: "#fff", border: "1px solid #e8ece8", borderRadius: 18, padding: "18px 18px 20px", boxShadow: "0 3px 12px rgba(15,45,31,.04)" }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 12, marginBottom: 10 }}>
              <span style={{ background: "#f5edcf", color: "#80651c", borderRadius: 999, padding: "5px 10px", fontSize: 11, fontWeight: 800 }}>EPISODE {episode.episode} / {SEERAH_EPISODES.length}</span>
              <span style={{ color: "#8a9a8f", fontSize: 11, fontWeight: 700 }}>{episode.year}</span>
            </div>
            <h2 style={{ margin: "0 0 4px", fontSize: 18, lineHeight: 1.45, fontWeight: 850 }}>{episode.title}</h2>
            <p dir="rtl" style={{ margin: "0 0 14px", color: "#b18b32", fontFamily: "serif", fontSize: 17 }}>{episode.titleAr}</p>
            <div style={{ whiteSpace: "pre-line", color: "#394b40", fontSize: 14, lineHeight: 1.9 }}>{episode.content}</div>
          </article>
        ))}
        {episodes.length === 0 && <p style={{ textAlign: "center", color: "#829087", padding: 28 }}>No Seerah chapters match your search.</p>}
      </div>
    </main>
  );
}
