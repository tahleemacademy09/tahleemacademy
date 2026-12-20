/*
  src/pages/student/GeneralMusabaqahWaitingRoom.tsx
  ─────────────────────────────────────────────────────────────
  Section 17 of the spec. A student who has been admitted lands
  here — never directly in the live exam room. Shows their queue
  position and who is currently being examined, updated live via
  Supabase Realtime on general_musabaqah_participants.

  When the admin/judge calls this student (Chunk 4 wires up the
  actual "Call Next" control), their own participant row flips to
  status 'called' and this page shows the call banner + Join button.
  The live exam room itself (video/judging) is Chunk 4/5.
*/
import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/contexts/AuthContext";
import { useToast } from "@/hooks/use-toast";
import { ArrowLeft, Users, Loader2, PhoneCall, Wifi, WifiOff } from "lucide-react";

const G    = "#0f2d1f";
const GM   = "#163d28";
const BLUE = "#60A5FA";
const GOLD = "#c9a84c";

const ACTIVE_STATUSES = ["waiting", "called", "ready", "in_progress", "paused", "disconnected", "resuming"];

export default function GeneralMusabaqahWaitingRoom() {
  const { id: eventId } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();

  const [event, setEvent]         = useState<any>(null);
  const [myParticipant, setMyP]   = useState<any>(null);
  const [queue, setQueue]         = useState<any[]>([]);
  const [loading, setLoading]     = useState(true);
  const heartbeatRef = useRef<ReturnType<typeof setInterval> | null>(null);

  const loadAll = async () => {
    if (!eventId || !user) return;

    const { data: ev } = await supabase.from("general_musabaqah_events").select("*").eq("id", eventId).single();
    setEvent(ev);

    const { data: mine } = await supabase
      .from("general_musabaqah_participants")
      .select("*")
      .eq("event_id", eventId)
      .eq("user_id", user.id)
      .maybeSingle();

    if (!mine) {
      toast({ title: "You have not been admitted to this Musabaqah", variant: "destructive" });
      navigate("/student/musabaqah/general");
      return;
    }

    // First time entering — flip admitted → waiting.
    if (mine.status === "admitted") {
      await supabase.from("general_musabaqah_participants").update({ status: "waiting" }).eq("id", mine.id);
      mine.status = "waiting";
      await supabase.from("general_musabaqah_event_log").insert({
        event_id: eventId, participant_id: mine.id, action_type: "entered_waiting_room",
        description: `${mine.participant_name} entered the waiting room`,
      });
    }
    setMyP(mine);

    const { data: allActive } = await supabase
      .from("general_musabaqah_participants")
      .select("id,participant_name,status,created_at")
      .eq("event_id", eventId)
      .in("status", ACTIVE_STATUSES)
      .order("created_at", { ascending: true });
    setQueue(allActive || []);

    setLoading(false);
  };

  useEffect(() => { loadAll(); }, [eventId, user]);

  // Realtime: react to any participant change in this event (queue reshuffles, being called).
  useEffect(() => {
    if (!eventId) return;
    const channel = supabase
      .channel(`gm-waiting-${eventId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "general_musabaqah_participants", filter: `event_id=eq.${eventId}` },
        () => loadAll())
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [eventId]);

  // Lightweight connection heartbeat so admin can see "excellent/disconnected" in real time (Section 37).
  useEffect(() => {
    if (!myParticipant?.id) return;
    heartbeatRef.current = setInterval(() => {
      supabase.from("general_musabaqah_participants")
        .update({ connection_status: navigator.onLine ? "good" : "disconnected" })
        .eq("id", myParticipant.id);
    }, 15000);
    return () => { if (heartbeatRef.current) clearInterval(heartbeatRef.current); };
  }, [myParticipant?.id]);

  if (loading || !event || !myParticipant) {
    return (
      <div style={{ minHeight: "100%", background: G, display: "flex", justifyContent: "center", alignItems: "center" }}>
        <Loader2 className="animate-spin" color={GOLD} size={28} />
      </div>
    );
  }

  const currentIdx = queue.findIndex(p => ["called", "ready", "in_progress"].includes(p.status));
  const current    = currentIdx >= 0 ? queue[currentIdx] : null;
  const myIdx      = queue.findIndex(p => p.id === myParticipant.id);
  const aheadCount = current ? Math.max(0, myIdx - (currentIdx + 1)) : myIdx;
  const isMeCalled = ["called", "ready", "in_progress"].includes(myParticipant.status);

  return (
    <div style={{ minHeight: "100dvh", background: `radial-gradient(ellipse at 50% -15%,rgba(201,168,76,.13),transparent 45%),linear-gradient(160deg, ${G} 0%, #0a1f12 60%, #050f09 100%)`, padding: "16px 14px 40px", fontFamily: "'Cairo', sans-serif", boxSizing:"border-box" }}>
      <div style={{ maxWidth: 560, margin: "0 auto" }}>
        <button onClick={() => navigate("/student/musabaqah/general")} style={{ background: "none", border: "none", color: "rgba(255,255,255,0.6)", display: "flex", alignItems: "center", gap: 6, marginBottom: 16, cursor: "pointer", fontSize: 13 }}>
          <ArrowLeft size={14} /> Back
        </button>

        <div style={{background:"linear-gradient(145deg,rgba(22,61,40,.96),rgba(7,25,15,.98))",border:"1px solid rgba(201,168,76,.28)",borderRadius:18,padding:"16px 15px",marginBottom:14,boxShadow:"0 12px 30px rgba(0,0,0,.18)"}}>
          <div style={{color:"rgba(255,255,255,.4)",fontSize:10,fontWeight:800,letterSpacing:1.3,textTransform:"uppercase",marginBottom:5}}>General Subject · Pre-live room</div>
          <h1 style={{ color: "#fff", fontSize: 19, fontWeight: 800, lineHeight:1.3, margin: "0 0 5px" }}>{event.title}</h1>
          <p style={{ color: GOLD, fontSize: 12, fontWeight: 700, margin: 0 }}>{event.subject}{event.topic ? ` — ${event.topic}` : ""}</p>
          {event.instructions && <p style={{color:"rgba(255,255,255,.58)",fontSize:11,lineHeight:1.6,margin:"10px 0 0"}}>{event.instructions}</p>}
          <div style={{display:"flex",alignItems:"center",gap:7,marginTop:12,flexWrap:"wrap"}}>
            <span style={{background:"rgba(96,165,250,.12)",border:"1px solid rgba(96,165,250,.25)",color:BLUE,borderRadius:20,padding:"4px 9px",fontSize:10,fontWeight:800}}>PRE-LIVE</span>
            <span style={{color:"rgba(255,255,255,.42)",fontSize:10}}>{queue.length} in the waiting queue</span>
            <span style={{color:"rgba(255,255,255,.42)",fontSize:10}}>·</span>
            <span style={{color:navigator.onLine?"#4ADE80":"#F87171",fontSize:10,fontWeight:700,display:"inline-flex",alignItems:"center",gap:4}}>{navigator.onLine?<Wifi size={12}/>:<WifiOff size={12}/>} {navigator.onLine?"Connected":"Offline"}</span>
          </div>
        </div>

        {isMeCalled ? (
          <Card style={{ background: "linear-gradient(145deg,rgba(22,61,40,.96),rgba(7,25,15,.98))", border: "1.5px solid rgba(74,222,128,.55)", borderRadius:18, boxShadow:"0 12px 30px rgba(0,0,0,.16)" }}>
            <CardContent className="pt-8 pb-8 text-center">
              <PhoneCall size={32} color="#4ADE80" style={{ margin: "0 auto 12px" }} />
              <h2 style={{ color: "#fff", fontSize: 18, fontWeight: 800, margin: "0 0 6px" }}>You have been called!</h2>
              <p style={{ color: "rgba(255,255,255,0.6)", fontSize: 13, marginBottom: 18 }}>
                Get ready — check your camera, microphone and connection.
              </p>
              <Button
                onClick={() => navigate(`/musabaqah/general/${eventId}/exam`)}
                style={{ background: "#4ADE80", color: "#06301a", fontWeight: 800, fontSize: 15, padding: "10px 28px" }}
              >
                Join Examination
              </Button>
              <p style={{ color: "rgba(255,255,255,0.35)", fontSize: 11, marginTop: 14 }}>
                (Live exam room ships in the next chunk — this confirms the call reached you.)
              </p>
            </CardContent>
          </Card>
        ) : (
          <Card style={{ background: "linear-gradient(145deg,rgba(22,61,40,.96),rgba(7,25,15,.98))", border: "1px solid rgba(201,168,76,.25)", borderRadius:18, boxShadow:"0 12px 30px rgba(0,0,0,.16)" }}>
            <CardContent className="pt-8 pb-8 text-center">
              <Users size={30} color={BLUE} style={{ margin: "0 auto 10px" }} />
              <p style={{ color: "rgba(255,255,255,0.55)", fontSize: 13, marginBottom: 4 }}>Status</p>
              <h2 style={{ color: "#fff", fontSize: 17, fontWeight: 800, margin: "0 0 20px" }}>Waiting for your turn</h2>

              <div style={{ display: "flex", justifyContent: "center", gap: 28, marginBottom: 20 }}>
                <div>
                  <p style={{ color: "rgba(255,255,255,0.45)", fontSize: 11, margin: "0 0 4px" }}>Current Participant</p>
                  <p style={{ color: current ? "#fff" : "rgba(255,255,255,0.4)", fontSize: 15, fontWeight: 700, margin: 0 }}>
                    {current ? current.participant_name : "Not started yet"}
                  </p>
                </div>
                <div>
                  <p style={{ color: "rgba(255,255,255,0.45)", fontSize: 11, margin: "0 0 4px" }}>Your Position</p>
                  <p style={{ color: GOLD, fontSize: 22, fontWeight: 900, margin: 0 }}>{myIdx >= 0 ? myIdx + 1 : "—"}</p>
                </div>
              </div>

              <Badge style={{ background: "rgba(96,165,250,0.15)", color: BLUE, border: "none" }}>
                {aheadCount > 0 ? `${aheadCount} student${aheadCount === 1 ? "" : "s"} ahead of you` : "You're next"}
              </Badge>

              <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 12, marginTop: 20 }}>
                Please remain available. This page updates automatically — no need to refresh.
              </p>
            </CardContent>
          </Card>
        )}

        {queue.length > 0 && (
          <div style={{ marginTop: 20 }}>
            <p style={{ color: "rgba(255,255,255,0.4)", fontSize: 12, fontWeight: 700, marginBottom: 8, textTransform: "uppercase", letterSpacing: 0.5 }}>Queue</p>
            <div style={{ display: "grid", gap: 6 }}>
              {queue.map((p, i) => (
                <div key={p.id} style={{
                  display: "flex", alignItems: "center", justifyContent: "space-between",
                  padding: "8px 12px", borderRadius: 8,
                  background: p.id === myParticipant.id ? "rgba(201,168,76,0.12)" : "rgba(255,255,255,0.03)",
                  border: p.id === myParticipant.id ? "1px solid rgba(201,168,76,0.35)" : "1px solid transparent",
                }}>
                  <span style={{ color: "#fff", fontSize: 13 }}>
                    {i + 1}. {p.participant_name} {p.id === myParticipant.id && <span style={{ color: GOLD }}>(you)</span>}
                  </span>
                  <StatusChip status={p.status} />
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function StatusChip({ status }: { status: string }) {
  const map: Record<string, { c: string; label: string }> = {
    waiting:      { c: "#94A3B8", label: "Waiting" },
    called:       { c: "#4ADE80", label: "Called" },
    ready:        { c: "#4ADE80", label: "Ready" },
    in_progress:  { c: "#60A5FA", label: "Examining" },
    paused:       { c: "#F87171", label: "Paused" },
    disconnected: { c: "#F87171", label: "Disconnected" },
    resuming:     { c: "#FBBF24", label: "Resuming" },
  };
  const s = map[status] || { c: "#94A3B8", label: status };
  return <span style={{ fontSize: 11, color: s.c, fontWeight: 700 }}>{s.label}</span>;
}
