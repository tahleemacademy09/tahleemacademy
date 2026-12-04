import { useState, useEffect, useRef } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { useLanguage } from "@/contexts/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { Video, VideoOff, Mic, MicOff, Settings, ChevronDown, ChevronUp, Users } from "lucide-react";
import LessonPicker from "./LessonPicker";

interface ClassLobbyProps {
  subject: any;
  session: any;
  onStartClass: (settings: any, media?: { micOn: boolean; cameraOn: boolean }) => void;
  onJoinClass:  (media?: { micOn: boolean; cameraOn: boolean }) => void;
  onBack: () => void;
  isLive: boolean;
}

const TEAL  = "#0a7c68";
const DARK  = "#0a1a12";
const GOLD  = "#c9a84c";

const ClassLobby = ({ subject, session, onStartClass, onJoinClass, onBack, isLive }: ClassLobbyProps) => {
  const { user, hasRole } = useAuth();
  const { t } = useLanguage();
  const isPrivileged = hasRole("admin") || hasRole("teacher");

  const videoRef  = useRef<HTMLVideoElement>(null);
  const [cameraOn, setCameraOn]   = useState(false);
  const [micOn,    setMicOn]      = useState(false);
  const [stream,   setStream]     = useState<MediaStream | null>(null);
  const [micLevel, setMicLevel]   = useState(0);
  const [devices,  setDevices]    = useState<{ cameras: MediaDeviceInfo[]; mics: MediaDeviceInfo[] }>({ cameras: [], mics: [] });
  const [selectedCameraId, setSelectedCameraId] = useState("");
  const [selectedMicId, setSelectedMicId] = useState("");
  const [devicesOpen, setDevicesOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [waitingStudents, setWaitingStudents] = useState<any[]>([]);
  // Ids of people really in the room right now (live presence). null until the first sync arrives.
  const [presentIds, setPresentIds] = useState<Set<string> | null>(null);
  const insideStudents = presentIds ? waitingStudents.filter((s: any) => presentIds.has(s.student_id)) : [];
  // FIX BUG 9: State to surface permission denial to the user
  const [permError, setPermError] = useState<string | null>(null);

  const [waitingRoom,      setWaitingRoom]      = useState(false);
  const [muteOnEntry,      setMuteOnEntry]      = useState(true);
  const [chatEnabled,      setChatEnabled]      = useState(true);
  const [handRaiseEnabled, setHandRaiseEnabled] = useState(true);
  // "Allow student video" — seeded from what the admin saved when scheduling the class, so
  // starting from the lobby no longer silently resets it.
  const [allowVideo, setAllowVideo] = useState<boolean>(session?.class_settings?.allow_video === true);
  useEffect(() => { if (session?.class_settings) setAllowVideo(session.class_settings.allow_video === true); }, [session?.class_settings?.allow_video]);
  // A student can only use the camera when the teacher allowed it for this class.
  const studentVideoBlocked = !isPrivileged && session?.class_settings?.allow_video !== true;
  // Which lesson this class covers — saved on the live session so its recording/materials show under that lesson.
  const [lessonId, setLessonId] = useState<string | null>(null);
  useEffect(() => { if (session?.lesson_id) setLessonId(prev => prev ?? session.lesson_id); }, [session?.lesson_id]);

  // LOBBY = NOTHING HAPPENS UNTIL YOU PRESS JOIN.
  // Previously the lobby opened the real camera + microphone the moment it appeared (tracks "disabled" but
  // the device was already captured), which made phones switch to call-audio mode and show the mic/camera
  // indicators — it felt like you had already joined. Now nothing is touched on screen load: the camera and
  // mic are only opened if YOU tap their buttons (for the preview / level meter), and they are released
  // again when you switch them off, press Join/Start, or leave.
  const camStreamRef = useRef<MediaStream | null>(null);
  const micStreamRef = useRef<MediaStream | null>(null);
  const audioCtxRef  = useRef<AudioContext | null>(null);
  const stopStream = (ref: { current: MediaStream | null }) => {
    ref.current?.getTracks().forEach(t => t.stop());
    ref.current = null;
  };
  const stopAllMedia = () => {
    stopStream(camStreamRef);
    stopStream(micStreamRef);
    try { audioCtxRef.current?.close(); } catch {}
    audioCtxRef.current = null;
    setStream(null);
  };

  // Device discovery never opens the camera or microphone by itself.
  const refreshDevices = async () => {
    try {
      const devs = await navigator.mediaDevices?.enumerateDevices?.() || [];
      const cameras = devs.filter(d => d.kind === "videoinput");
      const mics = devs.filter(d => d.kind === "audioinput");
      setDevices({ cameras, mics });
      setSelectedCameraId(current => current || cameras[0]?.deviceId || "");
      setSelectedMicId(current => current || mics[0]?.deviceId || "");
    } catch {}
  };
  useEffect(() => {
    refreshDevices();
    return () => stopAllMedia();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Camera preview — only while the camera button is ON
  useEffect(() => {
    let cancelled = false;
    if (!cameraOn) {
      stopStream(camStreamRef);
      if (videoRef.current) videoRef.current.srcObject = null;
      return;
    }
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({
          video: { ...(selectedCameraId ? { deviceId: { exact: selectedCameraId } } : { facingMode: "user" }), width: { ideal: 640 }, height: { ideal: 480 } },
        });
        if (cancelled) { s.getTracks().forEach(t => t.stop()); return; }
        camStreamRef.current = s;
        setStream(s);
        if (videoRef.current) videoRef.current.srcObject = s;
      } catch (err: any) {
        setCameraOn(false);
        if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
          setPermError("Camera/microphone access was denied. Please allow permissions in your browser settings and reload.");
        }
      }
    })();
    return () => { cancelled = true; };
  }, [cameraOn, selectedCameraId]);

  // Mic level meter — only while the mic button is ON
  useEffect(() => {
    let cancelled = false;
    let rafId: number | null = null;
    if (!micOn) {
      stopStream(micStreamRef);
      try { audioCtxRef.current?.close(); } catch {}
      audioCtxRef.current = null;
      setMicLevel(0);
      return;
    }
    (async () => {
      try {
        const s = await navigator.mediaDevices.getUserMedia({ audio: { ...(selectedMicId ? { deviceId: { exact: selectedMicId } } : {}), echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
        if (cancelled) { s.getTracks().forEach(t => t.stop()); return; }
        micStreamRef.current = s;
        refreshDevices(); // device labels become available after permission is granted
        try {
          const ctx = new ((window as any).AudioContext || (window as any).webkitAudioContext)();
          audioCtxRef.current = ctx;
          await ctx.resume();
          const analyser = ctx.createAnalyser();
          analyser.fftSize = 256;
          ctx.createMediaStreamSource(s).connect(analyser); // analysis only — never connected to the speakers
          const data = new Uint8Array(analyser.frequencyBinCount);
          const tick = () => {
            if (cancelled) return;
            analyser.getByteFrequencyData(data);
            setMicLevel(data.reduce((a, b) => a + b, 0) / data.length / 128);
            rafId = requestAnimationFrame(tick);
          };
          tick();
        } catch {}
      } catch (err: any) {
        setMicOn(false);
        if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
          setPermError("Camera/microphone access was denied. Please allow permissions in your browser settings and reload.");
        }
      }
    })();
    return () => { cancelled = true; if (rafId !== null) cancelAnimationFrame(rafId); };
  }, [micOn, selectedMicId]);

  useEffect(() => {
    if (!session?.id) return;
    const load = async () => {
      const { data } = await supabase.from("class_participants")
        .select("*, profiles:student_id(full_name)")
        .eq("session_id", session.id).is("left_at", null);
      setWaitingStudents(data || []);
    };
    load();
    const ch = supabase.channel(`lobby-${session.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "class_participants", filter: `session_id=eq.${session.id}` }, () => load())
      .subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [session?.id]);

  // Live presence: listen only (never tracks), so the lobby sees exactly who is inside the class right now.
  useEffect(() => {
    if (!session?.id) return;
    const ch = supabase.channel(`class-presence-${session.id}`);
    ch.on("presence", { event: "sync" }, () => {
      try { setPresentIds(new Set(Object.keys(ch.presenceState()))); } catch {}
    }).subscribe();
    return () => { supabase.removeChannel(ch); };
  }, [session?.id]);

  const handleStart = () => {
    stopAllMedia();
    onStartClass({
      waiting_room_enabled: waitingRoom, chat_enabled: chatEnabled,
      hand_raise_enabled: handRaiseEnabled, class_settings: { mute_on_entry: muteOnEntry, allow_video: allowVideo },
      ...(lessonId ? { lesson_id: lessonId } : {}),
    }, { micOn, cameraOn });
  };

  const handleJoin = () => {
    stopAllMedia();
    onJoinClass({ micOn, cameraOn });
  };

  const Toggle = ({ checked, onChange }: { checked: boolean; onChange: () => void }) => (
    <button onClick={onChange} style={{
      width: 44, height: 26, borderRadius: 13, border: "none", cursor: "pointer",
      background: checked ? TEAL : "rgba(255,255,255,.15)", position: "relative", transition: ".25s",
      flexShrink: 0,
    }}>
      <div style={{
        width: 20, height: 20, borderRadius: "50%", background: "#fff",
        position: "absolute", top: 3, left: checked ? 21 : 3, transition: ".25s",
        boxShadow: "0 1px 4px rgba(0,0,0,.35)",
      }} />
    </button>
  );

  return (
    <div style={{
      height: "100dvh", display: "flex", flexDirection: "column", overflow: "hidden",
      background: "linear-gradient(160deg, #060f09 0%, #0f2a1a 50%, #0a1e12 100%)",
      fontFamily: "'Cairo', sans-serif",
    }}>
      {/* ── Header ── */}
      <div style={{ textAlign: "center", padding: "18px 20px 6px", flexShrink: 0 }}>
        <div style={{ fontFamily: "'Amiri', serif", fontSize: 17, color: GOLD, marginBottom: 5 }}>
          بِسْمِ اللَّهِ الرَّحْمَنِ الرَّحِيمِ
        </div>
        <h1 style={{ fontSize: 21, fontWeight: 800, color: "#fff", margin: "0 0 3px" }}>{subject.title}</h1>
        {subject.title_ar && (
          <p style={{ fontSize: 13, color: "rgba(255,255,255,.45)", fontFamily: "'Amiri', serif", direction: "rtl", margin: 0 }}>{subject.title_ar}</p>
        )}
      </div>

      {/* ── Body ── */}
      <div style={{ flex: 1, overflowY: "auto", padding: "12px 16px 8px", WebkitOverflowScrolling: "touch" as any }}>

        {/* FIX BUG 9: Permission error banner */}
        {permError && (
          <div style={{ background: "rgba(239,68,68,.12)", border: "1px solid rgba(239,68,68,.35)", borderRadius: 12, padding: "10px 14px", marginBottom: 12, display: "flex", alignItems: "center", gap: 8 }}>
            <span style={{ fontSize: 16 }}>⚠️</span>
            <p style={{ fontSize: 13, color: "#fca5a5", margin: 0, lineHeight: 1.5 }}>{permError}</p>
          </div>
        )}

        {/* Camera Preview */}
        <div style={{
          borderRadius: 18, overflow: "hidden",
          border: "1.5px solid rgba(201,168,76,.2)",
          background: "#000",
          marginBottom: 14,
          boxShadow: "0 12px 48px rgba(0,0,0,.6)",
        }}>
          <div style={{ position: "relative", paddingTop: "56.25%" }}>
            {/* Kept mirrored here even though the in-call tile no longer is.
                This lobby preview is a raw getUserMedia() feed — it never
                passes through CameraUnmirrorEngine's un-mirror processor,
                since that only attaches once you've actually joined the
                LiveKit room. On the (uncommon but real) devices whose
                camera driver hands back an already-mirrored raw frame, this
                CSS flip is what makes the lobby preview readable/correct —
                same as what you'll see once you're in the actual class,
                where the processor does the equivalent correction instead.
                Purely a local rendering flip either way — never touches
                what actually gets published. */}
            <video ref={videoRef} autoPlay playsInline muted style={{
              position: "absolute", inset: 0, width: "100%", height: "100%",
              objectFit: "cover", display: cameraOn ? "block" : "none", transform: "scaleX(-1)",
            }} />
            {!cameraOn && (
              <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 8, background: "#0a1a12" }}>
                <div style={{ width: 56, height: 56, borderRadius: "50%", background: "rgba(255,255,255,.07)", display: "flex", alignItems: "center", justifyContent: "center", border: "1.5px solid rgba(255,255,255,.1)" }}>
                  <VideoOff style={{ width: 24, height: 24, color: "rgba(255,255,255,.4)" }} />
                </div>
                <span style={{ fontSize: 12, color: "rgba(255,255,255,.3)" }}>Camera is off</span>
              </div>
            )}
            {micOn && (
              <div style={{ position: "absolute", bottom: 10, left: 12, display: "flex", alignItems: "flex-end", gap: 2, height: 14 }}>
                {[.2,.4,.6,.8,1].map((threshold, i) => (
                  <div key={i} style={{
                    width: 3, borderRadius: 2, height: `${(i + 1) * 3 + 2}px`,
                    background: micLevel >= threshold ? "#22c55e" : "rgba(255,255,255,.2)",
                    transition: "background .08s",
                  }} />
                ))}
              </div>
            )}
          </div>

          {/* Mic / Cam toggles */}
          <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 14, padding: "12px 16px", background: "rgba(0,0,0,.4)" }}>
            <button onClick={() => setMicOn(v => !v)} style={{
              width: 50, height: 50, borderRadius: "50%", border: "none", cursor: "pointer",
              background: micOn ? "rgba(34,197,94,.15)" : "#ea4335",
              display: "flex", alignItems: "center", justifyContent: "center",
              boxShadow: micOn ? "0 0 0 2px rgba(34,197,94,.35)" : "0 3px 14px rgba(234,67,53,.4)",
              transition: "all .2s",
            }}>
              {micOn ? <Mic style={{ width: 20, height: 20, color: "#22c55e" }} /> : <MicOff style={{ width: 20, height: 20, color: "#fff" }} />}
            </button>
            <button onClick={() => { if (studentVideoBlocked) return; setCameraOn(v => !v); }} title={studentVideoBlocked ? t("Camera is disabled by the teacher for this class", "الكاميرا معطّلة من قبل المعلم في هذا الدرس") : undefined} style={{
              width: 50, height: 50, borderRadius: "50%", border: "none", cursor: studentVideoBlocked ? "not-allowed" : "pointer", opacity: studentVideoBlocked ? 0.45 : 1,
              background: cameraOn ? "rgba(34,197,94,.15)" : "#ea4335",
              display: "flex", alignItems: "center", justifyContent: "center",
              boxShadow: cameraOn ? "0 0 0 2px rgba(34,197,94,.35)" : "0 3px 14px rgba(234,67,53,.4)",
              transition: "all .2s",
            }}>
              {cameraOn ? <Video style={{ width: 20, height: 20, color: "#22c55e" }} /> : <VideoOff style={{ width: 20, height: 20, color: "#fff" }} />}
            </button>
            <span style={{ fontSize: 11, color: "rgba(255,255,255,.3)", lineHeight: 1.4 }}>
              📷 {devices.cameras.length}<br />🎤 {devices.mics.length}
            </span>
          </div>
        </div>

        {/* Audio/video device setup — available to teachers and students */}
        <div style={{ borderRadius: 14, background: "rgba(255,255,255,.04)", border: "1px solid rgba(255,255,255,.08)", overflow: "hidden", marginBottom: 12 }}>
          <button onClick={() => setDevicesOpen(v => !v)} style={{ width: "100%", display: "flex", alignItems: "center", gap: 9, padding: "12px 14px", background: "none", border: "none", color: "#fff", cursor: "pointer" }}>
            <Settings style={{ width: 15, height: 15, color: GOLD }} />
            <span style={{ flex: 1, textAlign: "left" as const, fontSize: 13, fontWeight: 700 }}>Microphone & camera setup</span>
            <span style={{ fontSize: 10, color: "rgba(255,255,255,.4)" }}>{devices.mics.length} mic · {devices.cameras.length} camera</span>
            {devicesOpen ? <ChevronUp style={{ width: 14, height: 14 }} /> : <ChevronDown style={{ width: 14, height: 14 }} />}
          </button>
          {devicesOpen && (
            <div style={{ padding: "0 14px 14px", borderTop: "1px solid rgba(255,255,255,.07)" }}>
              <label style={{ display: "block", fontSize: 11, color: "rgba(255,255,255,.6)", margin: "12px 0 5px" }}>Microphone</label>
              <select value={selectedMicId} onChange={e => { setSelectedMicId(e.target.value); if (micOn) setMicOn(false); }} style={{ width: "100%", padding: "10px 11px", borderRadius: 9, border: "1px solid rgba(255,255,255,.12)", background: "#10271a", color: "#fff", fontSize: 12 }}>
                {devices.mics.map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{d.label || `Microphone ${i + 1}`}</option>)}
                {devices.mics.length === 0 && <option value="">No microphone detected</option>}
              </select>
              <label style={{ display: "block", fontSize: 11, color: "rgba(255,255,255,.6)", margin: "12px 0 5px" }}>Camera</label>
              <select value={selectedCameraId} disabled={studentVideoBlocked} onChange={e => { setSelectedCameraId(e.target.value); if (cameraOn) setCameraOn(false); }} style={{ width: "100%", padding: "10px 11px", borderRadius: 9, border: "1px solid rgba(255,255,255,.12)", background: "#10271a", color: "#fff", fontSize: 12, opacity: studentVideoBlocked ? .5 : 1 }}>
                {devices.cameras.map((d, i) => <option key={d.deviceId || i} value={d.deviceId}>{d.label || `Camera ${i + 1}`}</option>)}
                {devices.cameras.length === 0 && <option value="">No camera detected</option>}
              </select>
              <button onClick={refreshDevices} style={{ marginTop: 10, padding: "8px 11px", borderRadius: 8, border: "1px solid rgba(201,168,76,.3)", background: "rgba(201,168,76,.08)", color: GOLD, fontSize: 11, fontWeight: 700 }}>Refresh devices</button>
              <p style={{ fontSize: 10, color: "rgba(255,255,255,.38)", lineHeight: 1.5, margin: "8px 0 0" }}>Your microphone and camera stay off until you switch them on. Audio echo cancellation and noise reduction are enabled for the mic test.</p>
            </div>
          )}
        </div>

        {/* Students: "already inside" pill */}
        {!isPrivileged && insideStudents.length > 0 && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, background: "rgba(201,168,76,.09)", borderRadius: 12, padding: "10px 14px", border: "1px solid rgba(201,168,76,.18)", marginBottom: 12 }}>
            <Users style={{ width: 14, height: 14, color: GOLD, flexShrink: 0 }} />
            <span style={{ fontSize: 13, color: "rgba(255,255,255,.65)" }}>{insideStudents.length} participant{insideStudents.length !== 1 ? "s" : ""} already inside</span>
          </div>
        )}

        {/* Student: live status */}
        {!isPrivileged && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, background: isLive ? "rgba(34,197,94,.1)" : "rgba(255,255,255,.04)", borderRadius: 12, padding: "10px 14px", border: `1px solid ${isLive ? "rgba(34,197,94,.25)" : "rgba(255,255,255,.07)"}`, marginBottom: 12 }}>
            <div style={{ width: 8, height: 8, borderRadius: "50%", background: isLive ? "#22c55e" : "rgba(255,255,255,.25)", flexShrink: 0, animation: isLive ? "pip-pulse 1.8s ease-in-out infinite" : "none" }} />
            <span style={{ fontSize: 13, color: isLive ? "#86efac" : "rgba(255,255,255,.5)" }}>
              {isLive ? "Class is live — join now!" : "Class hasn't started yet — you can join early"}
            </span>
          </div>
        )}

        {/* Teacher: which lesson is this class? (optional) */}
        {isPrivileged && subject?.id && (
          <div style={{ borderRadius: 16, background: "rgba(255,255,255,.04)", border: "1px solid rgba(255,255,255,.07)", padding: "12px 16px", marginBottom: 10 }}>
            <p style={{ fontSize: 10, fontWeight: 700, color: "rgba(255,255,255,.45)", letterSpacing: .6, textTransform: "uppercase" as const, margin: "0 0 8px" }}>
              {t("Lesson for this class (optional)", "درس هذه الحصة (اختياري)")}
            </p>
            <LessonPicker subjectId={subject.id} value={lessonId} onChange={setLessonId} />
          </div>
        )}

        {/* Teacher: Settings accordion */}
        {isPrivileged && (
          <div style={{ borderRadius: 16, background: "rgba(255,255,255,.04)", border: "1px solid rgba(255,255,255,.07)", overflow: "hidden", marginBottom: 10 }}>
            <button onClick={() => setSettingsOpen(v => !v)} style={{
              width: "100%", display: "flex", alignItems: "center", gap: 10,
              padding: "13px 16px", background: "none", border: "none", cursor: "pointer",
            }}>
              <Settings style={{ width: 15, height: 15, color: GOLD, flexShrink: 0 }} />
              <span style={{ flex: 1, fontSize: 14, fontWeight: 700, color: "#fff", textAlign: "left" as const }}>Class Settings</span>
              {settingsOpen ? <ChevronUp style={{ width: 15, height: 15, color: "rgba(255,255,255,.4)" }} /> : <ChevronDown style={{ width: 15, height: 15, color: "rgba(255,255,255,.4)" }} />}
            </button>
            {settingsOpen && (
              <div style={{ padding: "0 16px 14px", borderTop: "1px solid rgba(255,255,255,.06)" }}>
                {[
                  { label: "Waiting Room",  checked: waitingRoom,      onChange: () => setWaitingRoom(v => !v) },
                  { label: "Mute on entry", checked: muteOnEntry,      onChange: () => setMuteOnEntry(v => !v) },
                  { label: "Enable chat",   checked: chatEnabled,      onChange: () => setChatEnabled(v => !v) },
                  { label: "Hand raising",  checked: handRaiseEnabled, onChange: () => setHandRaiseEnabled(v => !v) },
                  { label: "Allow student video", checked: allowVideo, onChange: () => setAllowVideo(v => !v) },
                ].map((item, i) => (
                  <div key={i} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", padding: "11px 0", borderBottom: i < 4 ? "1px solid rgba(255,255,255,.05)" : "none" }}>
                    <span style={{ fontSize: 13, color: "rgba(255,255,255,.7)" }}>{item.label}</span>
                    <Toggle checked={item.checked} onChange={item.onChange} />
                  </div>
                ))}
                {insideStudents.length > 0 && (
                  <div style={{ marginTop: 12, paddingTop: 12, borderTop: "1px solid rgba(255,255,255,.06)" }}>
                    <p style={{ fontSize: 10, fontWeight: 700, color: "rgba(255,255,255,.35)", letterSpacing: .6, textTransform: "uppercase" as const, marginBottom: 8 }}>In waiting room</p>
                    {insideStudents.map(s => (
                      <div key={s.id} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
                        <div style={{ width: 26, height: 26, borderRadius: "50%", background: TEAL, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 10, fontWeight: 700, color: "#fff" }}>
                          {((s as any).profiles?.full_name || "S")[0].toUpperCase()}
                        </div>
                        <span style={{ fontSize: 13, color: "rgba(255,255,255,.65)" }}>{(s as any).profiles?.full_name || "Student"}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ── CTA ── */}
      <div style={{
        flexShrink: 0, padding: "12px 16px",
        paddingBottom: "calc(12px + env(safe-area-inset-bottom, 0px))",
        borderTop: "1px solid rgba(255,255,255,.06)",
        background: "rgba(0,0,0,.25)",
        display: "flex", flexDirection: "column", gap: 8,
      }}>
        <button
          onClick={isPrivileged ? handleStart : handleJoin}
          style={{
            width: "100%", height: 52, borderRadius: 14, border: "none", cursor: "pointer",
            background: `linear-gradient(135deg, ${GOLD}, #e8c05a)`,
            color: DARK, fontSize: 15, fontWeight: 800, letterSpacing: .3,
            display: "flex", alignItems: "center", justifyContent: "center", gap: 10,
            boxShadow: "0 6px 24px rgba(201,168,76,.4)",
          }}
        >
          <Video style={{ width: 20, height: 20 }} />
          {isPrivileged ? t("START LIVE CLASS", "\u0627\u0628\u062F\u0623 \u0627\u0644\u062F\u0631\u0633 \u0627\u0644\u0645\u0628\u0627\u0634\u0631") : isLive ? t("JOIN CLASS", "\u0627\u0646\u0636\u0645 \u0644\u0644\u0641\u0635\u0644") : t("JOIN EARLY", "\u0627\u0646\u0636\u0645 \u0645\u0628\u0643\u0631\u0627")}
        </button>
        <button onClick={onBack} style={{ background: "none", border: "none", cursor: "pointer", color: "rgba(255,255,255,.3)", fontSize: 13, padding: "2px 0" }}>
          {"\u2190"} {t("Back", "\u0631\u062C\u0648\u0639")}
        </button>
      </div>
    </div>
  );
};

export default ClassLobby;
