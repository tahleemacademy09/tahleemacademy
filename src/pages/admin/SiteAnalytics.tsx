/*
  src/pages/admin/SiteAnalytics.tsx — Tahleem Academy
  "Who visited, when, and what did they view" — split into two tabs:
    - Public Visitors: anonymous traffic on the public marketing site
      (page_views rows where user_id IS NULL)
    - Logged-in Activity: student/teacher/admin activity inside the app
      (page_views rows where user_id IS NOT NULL), joined to profiles
      for names.
  Data source: public.page_views (see supabase/migrations/…_create_page_views.sql),
  populated client-side by src/hooks/usePageViewTracking.ts on every route change.
*/
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer,
} from "recharts";
import { Eye, Users, Monitor, Smartphone, Tablet, Globe, X, ChevronRight } from "lucide-react";

const G      = "#064E3B";
const TEAL   = "#0a7c68";
const BORDER = "#E5E7EB";
const RANGES = [
  { label: "7d",  days: 7 },
  { label: "30d", days: 30 },
  { label: "90d", days: 90 },
];

type PageViewRow = {
  id: string; created_at: string; path: string; referrer: string | null;
  visitor_id: string; session_id: string; user_id: string | null;
  device_type: string | null; user_agent: string | null;
  page_title?: string | null; query_string?: string | null;
  screen_width?: number | null; screen_height?: number | null;
  language?: string | null; timezone?: string | null; platform?: string | null;
};

const fmtDT = (d: string) => new Date(d).toLocaleString("en-US", { hour12: true,
  day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit",
});

const deviceIcon = (d: string | null) => {
  if (d === "mobile") return <Smartphone size={13} />;
  if (d === "tablet")  return <Tablet size={13} />;
  return <Monitor size={13} />;
};

// ── Small stat card ──────────────────────────────────────────────────────
const StatCard = ({ icon, label, value }: { icon: React.ReactNode; label: string; value: string | number }) => (
  <div style={{ flex: 1, minWidth: 110, background: "#fff", border: `1px solid ${BORDER}`, borderRadius: 12, padding: "12px 14px" }}>
    <div style={{ display: "flex", alignItems: "center", gap: 6, color: TEAL, marginBottom: 4 }}>
      {icon}<span style={{ fontSize: 11, fontWeight: 700, color: "#6B7280" }}>{label}</span>
    </div>
    <div style={{ fontSize: 22, fontWeight: 900, color: G }}>{value}</div>
  </div>
);

// Identity a "Recent visits" row belongs to — public visitors are grouped by
// visitor_id (an anonymous cookie/localStorage id), logged-in activity by
// user_id. Clicking a row opens that identity's full log below.
type Identity = { kind: "public" | "loggedin"; id: string; label: string };

const SiteAnalytics = () => {
  const [tab, setTab]   = useState<"public" | "loggedin">("public");
  const [range, setRange] = useState(7);
  const [selectedIdentity, setSelectedIdentity] = useState<Identity | null>(null);
  const [showAllRecent, setShowAllRecent] = useState(false);

  const since = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() - range);
    return d.toISOString();
  }, [range]);

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["admin-page-views", range],
    // Keep the dashboard live while it is open; React Query deduplicates
    // in-flight requests so slow responses do not create overlapping polls.
    refetchInterval: 1000,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      const { data, error } = await supabase
        .from("page_views" as any)
        .select("*")
        .gte("created_at", since)
        .order("created_at", { ascending: false })
        .limit(5000);
      if (error) throw error;
      return (data || []) as unknown as PageViewRow[];
    },
  });

  const publicRows   = useMemo(() => rows.filter(r => !r.user_id), [rows]);
  const loggedInRows = useMemo(() => rows.filter(r => r.user_id), [rows]);

  // Names for logged-in visitors — page_views.user_id has no direct FK to
  // profiles (both point at auth.users independently), so join client-side.
  const loggedInUserIds = useMemo(
    () => Array.from(new Set(loggedInRows.map(r => r.user_id))).filter(Boolean) as string[],
    [loggedInRows]
  );
  const { data: profileMap = {} } = useQuery({
    queryKey: ["admin-page-views-profiles", loggedInUserIds],
    enabled: loggedInUserIds.length > 0,
    queryFn: async () => {
      const { data } = await supabase
        .from("profiles")
        .select("user_id, full_name")
        .in("user_id", loggedInUserIds);
      const map: Record<string, string> = {};
      (data || []).forEach((p: any) => { map[p.user_id] = p.full_name || "Unnamed"; });
      return map;
    },
  });

  // ── Aggregates for the active tab ───────────────────────────────────
  const activeRows = tab === "public" ? publicRows : loggedInRows;

  const uniqueVisitors = useMemo(() => {
    const key = tab === "public" ? "visitor_id" : "user_id";
    return new Set(activeRows.map(r => (r as any)[key])).size;
  }, [activeRows, tab]);

  const topPages = useMemo(() => {
    const counts: Record<string, number> = {};
    activeRows.forEach(r => { counts[r.path] = (counts[r.path] || 0) + 1; });
    return Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 8)
      .map(([path, count]) => ({ path, count }));
  }, [activeRows]);

  const entryPages = useMemo(() => {
    const firstBySession = new Map<string, PageViewRow>();
    activeRows.forEach(r => {
      const key = `${r.user_id || r.visitor_id}:${r.session_id}`;
      const prior = firstBySession.get(key);
      if (!prior || new Date(r.created_at).getTime() < new Date(prior.created_at).getTime()) firstBySession.set(key, r);
    });
    const counts: Record<string, number> = {};
    firstBySession.forEach(r => { counts[r.path] = (counts[r.path] || 0) + 1; });
    return Object.entries(counts).sort((a,b) => b[1]-a[1]).slice(0,8);
  }, [activeRows]);

  const trafficSources = useMemo(() => {
    const counts: Record<string, number> = {};
    activeRows.forEach(r => {
      let source = "Direct / unknown";
      if (r.referrer) {
        try { source = new URL(r.referrer).hostname.replace(/^www\\./, ""); }
        catch { source = r.referrer; }
      }
      counts[source] = (counts[source] || 0) + 1;
    });
    return Object.entries(counts).sort((a,b) => b[1]-a[1]).slice(0,8);
  }, [activeRows]);

  const viewsByDay = useMemo(() => {
    const counts: Record<string, number> = {};
    activeRows.forEach(r => {
      const day = new Date(r.created_at).toLocaleDateString("en-NG", { month: "short", day: "2-digit" });
      counts[day] = (counts[day] || 0) + 1;
    });
    return Object.entries(counts).map(([name, views]) => ({ name, views })).reverse();
  }, [activeRows]);

  const RECENT_LIMIT = 40;
  // "See all" shows every row in the selected range (not just the latest 40)
  const recent = showAllRecent ? activeRows : activeRows.slice(0, RECENT_LIMIT);

  // ── Full log for one identity — a click used to do nothing here, so there
  // was no way to see everything a given visitor/user did, only whatever
  // happened to be in the last-40 "Recent" list above (already filtered to
  // the current date range). This re-queries page_views for just that one
  // visitor_id / user_id, across all time, so the drawer below shows their
  // complete history rather than a truncated recent slice.
  const { data: identityLog = [], isLoading: identityLoading } = useQuery({
    queryKey: ["admin-page-views-identity", selectedIdentity?.kind, selectedIdentity?.id],
    enabled: !!selectedIdentity,
    queryFn: async () => {
      if (!selectedIdentity) return [];
      const column = selectedIdentity.kind === "public" ? "visitor_id" : "user_id";
      const { data, error } = await supabase
        .from("page_views" as any)
        .select("*")
        .eq(column, selectedIdentity.id)
        .order("created_at", { ascending: false })
        .limit(1000);
      if (error) throw error;
      return (data || []) as unknown as PageViewRow[];
    },
  });

  const openIdentity = (r: PageViewRow) => {
    if (tab === "public") {
      setSelectedIdentity({ kind: "public", id: r.visitor_id, label: `Visitor ${r.visitor_id.slice(0, 8)}` });
    } else if (r.user_id) {
      setSelectedIdentity({ kind: "loggedin", id: r.user_id, label: profileMap[r.user_id] || "Unnamed" });
    }
  };

  return (
    <div style={{ padding: 16, fontFamily: "'Cairo', sans-serif", maxWidth: 960, margin: "0 auto" }}>
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginBottom: 14 }}>
        <h1 style={{ fontSize: 18, fontWeight: 900, color: G, margin: 0, display: "flex", alignItems: "center", gap: 8 }}>
          <Eye size={18} /> Site Analytics
        </h1>
        <div style={{ display: "flex", gap: 6 }}>
          {RANGES.map(r => (
            <button key={r.days} onClick={() => setRange(r.days)} style={{
              padding: "6px 12px", borderRadius: 8, fontSize: 12, fontWeight: 800, cursor: "pointer",
              border: `1.5px solid ${range === r.days ? TEAL : BORDER}`,
              background: range === r.days ? TEAL : "#fff",
              color: range === r.days ? "#fff" : "#6B7280",
            }}>{r.label}</button>
          ))}
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: "flex", gap: 8, marginBottom: 16, borderBottom: `1px solid ${BORDER}` }}>
        {([
          { key: "public",   label: "Public Visitors",    icon: <Globe size={14} /> },
          { key: "loggedin", label: "Logged-in Activity", icon: <Users size={14} /> },
        ] as const).map(t => (
          <button key={t.key} onClick={() => setTab(t.key)} style={{
            display: "flex", alignItems: "center", gap: 6, background: "none", border: "none", cursor: "pointer",
            padding: "8px 4px", marginBottom: -1,
            borderBottom: `2.5px solid ${tab === t.key ? TEAL : "transparent"}`,
            color: tab === t.key ? G : "#9CA3AF", fontWeight: 800, fontSize: 13,
          }}>
            {t.icon}{t.label}
          </button>
        ))}
      </div>

      {isLoading ? (
        <p style={{ color: "#9CA3AF", fontSize: 13 }}>Loading…</p>
      ) : (
        <>
          {/* Stat cards */}
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 16 }}>
            <StatCard icon={<Eye size={14} />} label="Total views" value={activeRows.length} />
            <StatCard icon={<Users size={14} />} label={tab === "public" ? "Unique visitors" : "Unique users"} value={uniqueVisitors} />
            <StatCard icon={<Globe size={14} />} label="Pages viewed" value={topPages.length} />
          </div>

          {/* Views over time */}
          <div style={{ background: "#fff", border: `1px solid ${BORDER}`, borderRadius: 12, padding: "14px 10px 4px", marginBottom: 16 }}>
            <p style={{ fontSize: 12, fontWeight: 800, color: G, margin: "0 8px 8px" }}>Views over time</p>
            <ResponsiveContainer width="100%" height={180}>
              <BarChart data={viewsByDay}>
                <XAxis dataKey="name" tick={{ fontSize: 10 }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 11 }} axisLine={false} tickLine={false} allowDecimals={false} />
                <Tooltip />
                <Bar dataKey="views" fill={TEAL} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {/* First entry pages and traffic sources */}\n          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(220px,1fr))", gap: 12, marginBottom: 16 }}>\n            <div style={{ background: "#fff", border: `1px solid ${BORDER}`, borderRadius: 12, padding: 14 }}>\n              <p style={{ fontSize: 12, fontWeight: 800, color: G, margin: "0 0 10px" }}>Where sessions begin</p>\n              {entryPages.map(([path,count]) => <div key={path} style={{ display:"flex", justifyContent:"space-between", gap:8, padding:"6px 0", borderBottom:`1px solid ${BORDER}`, fontSize:12 }}><span style={{fontFamily:"monospace",overflowWrap:"anywhere"}}>{path}</span><b style={{color:TEAL}}>{count}</b></div>)}\n              {!entryPages.length && <span style={{fontSize:12,color:"#9CA3AF"}}>No entry data yet.</span>}\n            </div>\n            <div style={{ background: "#fff", border: `1px solid ${BORDER}`, borderRadius: 12, padding: 14 }}>\n              <p style={{ fontSize: 12, fontWeight: 800, color: G, margin: "0 0 10px" }}>Traffic sources / referrers</p>\n              {trafficSources.map(([source,count]) => <div key={source} style={{display:"flex",justifyContent:"space-between",gap:8,padding:"6px 0",borderBottom:`1px solid ${BORDER}`,fontSize:12}}><span style={{overflowWrap:"anywhere"}}>{source}</span><b style={{color:TEAL}}>{count}</b></div>)}\n            </div>\n          </div>\n\n          {/* Top pages */}
          <div style={{ background: "#fff", border: `1px solid ${BORDER}`, borderRadius: 12, padding: 14, marginBottom: 16 }}>
            <p style={{ fontSize: 12, fontWeight: 800, color: G, margin: "0 0 10px" }}>Top pages</p>
            {topPages.length === 0 && <p style={{ fontSize: 12, color: "#9CA3AF" }}>No views in this range.</p>}
            {topPages.map(p => (
              <div key={p.path} style={{ display: "flex", justifyContent: "space-between", padding: "6px 0", borderBottom: `1px solid ${BORDER}`, fontSize: 12 }}>
                <span style={{ color: "#111", fontFamily: "monospace" }}>{p.path}</span>
                <span style={{ color: TEAL, fontWeight: 800 }}>{p.count}</span>
              </div>
            ))}
          </div>

          {/* Recent visits — each row now opens that visitor's/user's full
              log (see the drawer below); rows were previously inert. */}
          <div style={{ background: "#fff", border: `1px solid ${BORDER}`, borderRadius: 12, padding: 14 }}>
            <p style={{ fontSize: 12, fontWeight: 800, color: G, margin: "0 0 10px" }}>
              {showAllRecent ? "All" : "Recent"} {tab === "public" ? "visits" : "activity"}
              <span style={{ marginLeft: 6, fontSize: 11, fontWeight: 600, color: "#9CA3AF" }}>
                {recent.length}{showAllRecent || activeRows.length <= RECENT_LIMIT ? "" : ` of ${activeRows.length}`}
              </span>
            </p>
            <div style={{ display: "flex", flexDirection: "column", gap: 8, maxHeight: showAllRecent ? "70vh" : 420, overflowY: "auto" }}>
              {recent.length === 0 && <p style={{ fontSize: 12, color: "#9CA3AF" }}>Nothing yet.</p>}
              {recent.map(r => (
                <button
                  key={r.id}
                  onClick={() => openIdentity(r)}
                  style={{
                    display: "flex", alignItems: "center", gap: 8, fontSize: 12, padding: "6px 4px",
                    border: "none", borderBottom: `1px solid ${BORDER}`,
                    background: "none", width: "100%", textAlign: "left", cursor: "pointer", borderRadius: 6,
                  }}
                >
                  <span style={{ color: "#9CA3AF" }}>{deviceIcon(r.device_type)}</span>
                  <span style={{ fontFamily: "monospace", color: "#111", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {r.path}
                  </span>
                  {tab === "loggedin" && r.user_id && (
                    <span style={{ color: G, fontWeight: 700, fontSize: 11 }}>{profileMap[r.user_id] || "…"}</span>
                  )}
                  <span style={{ color: "#9CA3AF", fontSize: 11, whiteSpace: "nowrap" }}>{fmtDT(r.created_at)}</span>
                  <ChevronRight size={13} color="#C4C9D0" />
                </button>
              ))}
            </div>
            {activeRows.length > RECENT_LIMIT && (
              <button
                onClick={() => setShowAllRecent(v => !v)}
                style={{
                  marginTop: 10, width: "100%", padding: "10px", borderRadius: 10, cursor: "pointer",
                  border: `1.5px solid ${G}`, background: showAllRecent ? "#fff" : G,
                  color: showAllRecent ? G : "#fff", fontSize: 12, fontWeight: 800,
                }}
              >
                {showAllRecent ? "Show recent only" : `See all (${activeRows.length})`}
              </button>
            )}
          </div>
        </>
      )}

      {/* ── Full log drawer for one visitor / user — this is the piece that
          was missing: clicking a row previously did nothing. Re-fetches
          page_views for just that identity, across all time (not limited
          to the date-range picker above), newest first. ── */}
      {selectedIdentity && (
        <div
          style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.4)", zIndex: 50, display: "flex", justifyContent: "flex-end" }}
          onClick={() => setSelectedIdentity(null)}
        >
          <div
            style={{ width: "92%", maxWidth: 420, height: "100%", background: "#fff", display: "flex", flexDirection: "column" }}
            onClick={e => e.stopPropagation()}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "14px 16px", background: G, color: "#fff" }}>
              {selectedIdentity.kind === "public" ? <Globe size={16} /> : <Users size={16} />}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 14, fontWeight: 800, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                  {selectedIdentity.label}
                </div>
                <div style={{ fontSize: 11, opacity: 0.75 }}>
                  {selectedIdentity.kind === "public" ? "Public visitor" : "Logged-in user"} · full history
                </div>
              </div>
              <button onClick={() => setSelectedIdentity(null)} style={{ background: "none", border: "none", color: "#fff", cursor: "pointer", padding: 4 }}>
                <X size={18} />
              </button>
            </div>

            <div style={{ padding: "10px 16px", borderBottom: `1px solid ${BORDER}`, display: "flex", gap: 16, fontSize: 12, color: "#6B7280" }}>
              <span><b style={{ color: G }}>{identityLog.length}</b> page view{identityLog.length === 1 ? "" : "s"}</span>
              {identityLog.length > 0 && (
                <span>Since {fmtDT(identityLog[identityLog.length - 1].created_at)}</span>
              )}
            </div>

            <div style={{ flex: 1, overflowY: "auto", padding: "8px 16px" }}>
              {identityLoading && <p style={{ fontSize: 12, color: "#9CA3AF", padding: "10px 0" }}>Loading…</p>}
              {!identityLoading && identityLog.length === 0 && (
                <p style={{ fontSize: 12, color: "#9CA3AF", padding: "10px 0" }}>No page views found.</p>
              )}
              {identityLog.map(r => (
                <div key={r.id} style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 12, padding: "9px 0", borderBottom: `1px solid ${BORDER}` }}>\n                  <div style={{display:"flex",alignItems:"center",gap:8}}>\n                    <span style={{ color: "#9CA3AF" }}>{deviceIcon(r.device_type)}</span>\n                    <span style={{ fontFamily: "monospace", color: "#111", flex: 1, overflowWrap: "anywhere" }}>{r.path}{r.query_string || ""}</span>\n                    <span style={{ color: "#9CA3AF", fontSize: 11, whiteSpace: "nowrap" }}>{fmtDT(r.created_at)}</span>\n                  </div>\n                  <div style={{fontSize:10,color:"#6B7280",paddingLeft:22,overflowWrap:"anywhere"}}>Session: {r.session_id.slice(0,12)} · {r.page_title || "Untitled page"} · {r.referrer || "Direct entry"} · {r.device_type || "Unknown device"} · {r.platform || "Platform unknown"} · {r.language || "Language unknown"} · {r.screen_width || "?"}×{r.screen_height || "?"}</div>\n                </div>\n                {/* legacy row content replaced */}\n                {false && <div>
                  <span style={{ color: "#9CA3AF" }}>{deviceIcon(r.device_type)}</span>
                  <span style={{ fontFamily: "monospace", color: "#111", flex: 1, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                    {r.path}
                  </span>
                  <span style={{ color: "#9CA3AF", fontSize: 11, whiteSpace: "nowrap" }}>{fmtDT(r.created_at)}</span>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default SiteAnalytics;
