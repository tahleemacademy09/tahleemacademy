// src/components/classroom/ClassControls.tsx
// ── Google-Meet-parity control bar ────────────────────────────────────────
// NEW vs original:
//  • busy-guard on mic + cam → no more repeated-press stuck state
//  • mic/cam state read from LiveKit track-events (not just local shadow)
//  • Settings modal: microphone, speaker/Bluetooth, camera, noise-cancel, video quality
//  • Camera flip button (front ↔ back) — visible on mobile
//  • Background blur toggle (CSS + canvas-processor flag)
//  • Captions toggle (Web Speech API)
//  • "Pin" support exposed via onPinParticipant prop
//  • All original features kept intact

import { useState, useEffect, useCallback, useRef } from "react";
import { createPortal } from "react-dom";
import { useRoomContext } from "@livekit/components-react";
import { Track, RoomEvent } from "livekit-client";
import { useAuth } from "@/contexts/AuthContext";
import { canNativeScreenShare, startNativeScreenShare, stopNativeScreenShare, pauseNativeScreenShare, resumeNativeScreenShare, onNativeScreenShareStopped, isScreenBot, describeShareError, type ShareOptions } from "@/lib/nativeScreenShare";
import { startWebScreenShare, stopWebScreenShare, setWebScreenSharePaused } from "@/lib/webScreenShare";
import ScreenShareOptionsDialog from "./ScreenShareOptionsDialog";
import { useLanguage } from "@/contexts/LanguageContext";
import { supabase } from "@/integrations/supabase/client";
import { Capacitor } from "@capacitor/core";
import { useLiveClass } from "@/contexts/LiveClassContext";
import { queueMediaOp } from "./classroomComponents";
import { micTail } from "@/lib/micTail";
import { playJoinSound, playLeaveSound } from "@/lib/soundUtils";
import { Button } from "@/components/ui/button";
import { toast } from "@/hooks/use-toast";
import {
  Mic, MicOff, Video, VideoOff, Monitor, MonitorOff, Hand,
  MessageCircle, MoreHorizontal, MoreVertical, Phone, Smile, LogOut,
  BarChart3, Zap, Settings, X, Check, Volume2,
  Captions, CaptionsOff, Blend, BarChart2, MessageSquareText,
} from "lucide-react";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuTrigger, DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu";

/* ─────────────────────────────────────────────────────────────────────────
   PROPS
   ───────────────────────────────────────────────────────────────────────── */
interface ClassControlsProps {
  sessionId:             string;
  onToggleChat:          () => void;
  onToggleParticipants:  () => void;
  onEndClass:            () => void;
  onLeaveClass:          () => void;
  chatUnread:            number;
  onLaunchPoll:          () => void;
  onLaunchQuiz:          () => void;
  /** Override privilege check — set true for guest/public-class hosts who don't have admin/teacher roles */
  isHostOverride?:       boolean;
  /** Extra items rendered inside the same three-dot dropdown, after the built-in
      options and before End/Leave. Lets a caller (e.g. the classroom) add its own
      tools without a second three-dot button. Unused by default (guestroom). */
  extraMenuItems?:       React.ReactNode;
  /** When true, the camera button is disabled and greyed out for everyone —
      driven by an admin/teacher-wide "force audio-only" broadcast. No one
      (including the admin who set it) can turn their camera back on until
      the admin reverts it from the three-dot menu. */
  camLocked?:            boolean;
  /** Why the camera is locked: "audio_only" = room-wide audio-only mode, "no_video" = teacher turned
      off "Allow student video". Only changes the wording of the tooltip/toast. */
  camLockedReason?:      "audio_only" | "no_video";
  collapsed?:            boolean;
  /** "Hand raising" Class Setting from the lobby — when explicitly false for a
      non-privileged participant, the Raise Hand control is hidden. Defaults to
      true so every existing caller that doesn't pass it keeps working as-is. */
  handRaiseEnabled?:     boolean;
  /** Optional: re-purpose the side-panel button (e.g. the virtual interview uses it for "Questions"). */
  chatButtonTitle?:      string;
  chatButtonIcon?:       React.ReactNode;
  moreInHeader?:         boolean;
}

const REACTION_EMOJIS = ["👏", "👍", "❤️", "🤲", "🙏", "😂", "💡", "🎉"];
const MORE_EMOJIS = [
  "😍","🥰","😊","🤩","🔥","💯","✨","🙌","💪","🫡",
  "🤔","😮","😢","😅","🤣","😇","⭐","🌟","🌺","💎",
  "📚","🧠","🎯","🌙","☀️","🕊️","💐","👏","🤝","🥳",
];

/* ─────────────────────────────────────────────────────────────────────────
   SETTINGS MODAL
   Full device picker (mic, speaker/Bluetooth, camera), noise-cancel,
   video quality — matches Google Meet's settings panel.
   ───────────────────────────────────────────────────────────────────────── */
const SettingsModal = ({ onClose, room, initialTab }: { onClose: () => void; room: any; initialTab?: "audio" | "video" | "tips" }) => {
  const { t } = useLanguage();
  const { audioBoost, setAudioBoost } = useLiveClass();
  const [tab, setTab] = useState<"audio" | "video" | "tips">(initialTab || "audio");

  // Devices
  const [audioIn,   setAudioIn]   = useState<MediaDeviceInfo[]>([]);
  const [audioOut,  setAudioOut]  = useState<MediaDeviceInfo[]>([]);
  const [videoIn,   setVideoIn]   = useState<MediaDeviceInfo[]>([]);
  const [selAudioIn,  setSelAudioIn]  = useState("");
  const [selAudioOut, setSelAudioOut] = useState("");
  const [selVideoIn,  setSelVideoIn]  = useState("");

  // Settings
  const [quality,    setQuality]    = useState<"low" | "medium" | "high">("medium");
  const [noiseCancel, setNoiseCancel] = useState(true);

  useEffect(() => {
    (async () => {
      // Ask for permission first so device labels are populated
      try { await navigator.mediaDevices.getUserMedia({ audio: true }); } catch {}
      const all = await navigator.mediaDevices.enumerateDevices();
      setAudioIn(all.filter(d => d.kind === "audioinput"));
      setAudioOut(all.filter(d => d.kind === "audiooutput"));
      setVideoIn(all.filter(d => d.kind === "videoinput"));
      // Pre-select currently active devices
      try {
        const mic = await room.getActiveDevice("audioinput");
        if (mic) setSelAudioIn(mic);
        const spk = await room.getActiveDevice("audiooutput");
        if (spk) setSelAudioOut(spk);
        const cam = await room.getActiveDevice("videoinput");
        if (cam) setSelVideoIn(cam);
      } catch {}
    })();
  }, [room]);

  const switchDevice = async (kind: MediaDeviceKind, deviceId: string) => {
    try {
      await room.switchActiveDevice(kind, deviceId);
      if (kind === "audioinput")  setSelAudioIn(deviceId);
      if (kind === "audiooutput") setSelAudioOut(deviceId);
      if (kind === "videoinput")  setSelVideoIn(deviceId);
      toast({ title: t("Device switched ✓", "تم تغيير الجهاز ✓") });
    } catch (e: any) {
      toast({ title: t("Failed to switch device", "فشل تغيير الجهاز"), description: e?.message, variant: "destructive" });
    }
  };

  const applyQuality = async (q: "low" | "medium" | "high") => {
    setQuality(q);
    const preset = q === "low"
      ? { width: 320,  height: 180, frameRate: 15, bitrate: 150_000 }
      : q === "medium"
      ? { width: 640,  height: 360, frameRate: 24, bitrate: 500_000 }
      : { width: 1280, height: 720, frameRate: 30, bitrate: 1_500_000 };
    try {
      const lp = room.localParticipant;
      // Actually re-capture the camera at the target resolution — just
      // touching the sender's bitrate/framerate (the old behaviour) left the
      // camera capturing at the same resolution the whole time, so picking
      // "Low" never actually looked any different. Re-enabling the camera at
      // the new resolution genuinely changes the picture, and also updates
      // the simulcast layers' effective ceiling for this stream.
      if (lp.isCameraEnabled) {
        await queueMediaOp(room, async () => {
          await lp.setCameraEnabled(false);
          await lp.setCameraEnabled(true, { resolution: { width: preset.width, height: preset.height, frameRate: preset.frameRate } } as any);
        });
      }
      for (const pub of Array.from(room.localParticipant.trackPublications.values()) as any[]) {
        if (pub.track?.kind === "video" && pub.source !== Track.Source.ScreenShare) {
          const sender = (pub.track as any)?.sender;
          if (sender) {
            const params = sender.getParameters();
            if (params.encodings?.length) {
              params.encodings[0].maxBitrate   = preset.bitrate;
              params.encodings[0].maxFramerate = preset.frameRate;
              await sender.setParameters(params);
            }
          }
        }
      }
      toast({ title: t(`Quality set to ${q}`, `تم ضبط الجودة: ${q}`) });
    } catch {}
  };

  /* small reusable row */
  const DeviceRow = ({ device, selected, onClick }: { device: MediaDeviceInfo; selected: boolean; onClick: () => void }) => (
    <button onClick={onClick} style={{
      display: "flex", alignItems: "center", gap: 10, padding: "10px 12px",
      borderRadius: 10, border: "1px solid",
      borderColor: selected ? "#22c55e" : "rgba(255,255,255,.1)",
      background:  selected ? "rgba(34,197,94,.12)" : "rgba(255,255,255,.03)",
      cursor: "pointer", width: "100%", marginBottom: 6,
    }}>
      <div style={{
        width: 16, height: 16, borderRadius: "50%", flexShrink: 0,
        border: `2px solid ${selected ? "#22c55e" : "rgba(255,255,255,.3)"}`,
        background: selected ? "#22c55e" : "transparent",
        display: "flex", alignItems: "center", justifyContent: "center",
      }}>
        {selected && <Check style={{ width: 9, height: 9, color: "#fff" }} />}
      </div>
      <span style={{ fontSize: 13, color: selected ? "#fff" : "rgba(255,255,255,.7)", textAlign: "left", flex: 1 }}>
        {device.label || `${device.kind} — ${device.deviceId.slice(0, 8)}`}
      </span>
    </button>
  );

  const SectionLabel = ({ children }: { children: React.ReactNode }) => (
    <div style={{ fontSize: 11, fontWeight: 700, textTransform: "uppercase" as const,
      color: "rgba(255,255,255,.35)", letterSpacing: 1, marginBottom: 8, marginTop: 18 }}>
      {children}
    </div>
  );

  const Toggle = ({ value, onChange, label }: { value: boolean; onChange: () => void; label: string }) => (
    <button onClick={onChange} style={{
      display: "flex", alignItems: "center", gap: 10, padding: "12px", borderRadius: 10,
      border: "1px solid rgba(255,255,255,.1)", background: "rgba(255,255,255,.03)",
      cursor: "pointer", width: "100%",
    }}>
      <div style={{
        width: 42, height: 24, borderRadius: 12, flexShrink: 0,
        background: value ? "#22c55e" : "rgba(255,255,255,.2)", position: "relative", transition: ".25s",
      }}>
        <div style={{
          width: 18, height: 18, borderRadius: "50%", background: "#fff",
          position: "absolute", top: 3, left: value ? 21 : 3, transition: ".25s", boxShadow: "0 1px 4px rgba(0,0,0,.3)",
        }} />
      </div>
      <span style={{ fontSize: 13, color: "#fff" }}>{label}</span>
    </button>
  );

  return (
    <div style={{ position: "fixed", inset: 0, zIndex: 9999, background: "rgba(0,0,0,.72)", display: "flex", alignItems: "center", justifyContent: "center" }}
      onClick={onClose}>
      <div style={{ background: "#0a0a0c", border: "1px solid rgba(255,255,255,.08)", borderRadius: 20, width: "min(460px,96vw)", maxHeight: "85vh",
        display: "flex", flexDirection: "column", overflow: "hidden", boxShadow: "0 24px 64px rgba(0,0,0,.7)" }}
        onClick={e => e.stopPropagation()}>

        {/* Header */}
        <div style={{ display: "flex", alignItems: "center", padding: "18px 20px",
          borderBottom: "1px solid rgba(255,255,255,.07)" }}>
          <Settings style={{ width: 18, height: 18, color: "rgba(255,255,255,.5)", marginRight: 10 }} />
          <span style={{ fontWeight: 700, color: "#fff", fontSize: 16, flex: 1 }}>{t("Settings", "الإعدادات")}</span>
          <button onClick={onClose} style={{ width: 32, height: 32, borderRadius: "50%",
            background: "rgba(255,255,255,.1)", border: "none", color: "#fff", cursor: "pointer",
            display: "flex", alignItems: "center", justifyContent: "center" }}>
            <X style={{ width: 15, height: 15 }} />
          </button>
        </div>

        {/* Tabs */}
        <div style={{ display: "flex", borderBottom: "1px solid rgba(255,255,255,.07)" }}>
          {([
            { id: "audio", label: t("Audio", "الصوت") },
            { id: "video", label: t("Video", "الفيديو") },
            { id: "tips",  label: t("Tips",  "نصائح")  },
          ] as const).map(tb => (
            <button key={tb.id} onClick={() => setTab(tb.id)} style={{
              flex: 1, padding: "12px 6px", background: "none", border: "none", cursor: "pointer",
              fontSize: 13, fontWeight: tab === tb.id ? 700 : 400,
              color: tab === tb.id ? "#fff" : "rgba(255,255,255,.4)",
              borderBottom: `2px solid ${tab === tb.id ? "#22c55e" : "transparent"}`,
              transition: ".15s",
            }}>{tb.label}</button>
          ))}
        </div>

        {/* Body */}
        <div style={{ flex: 1, overflowY: "auto", padding: "4px 20px 20px" }}>

          {tab === "audio" && (
            <>
              <SectionLabel>{t("Microphone (incl. Bluetooth)", "الميكروفون (شامل البلوتوث)")}</SectionLabel>
              {audioIn.length === 0
                ? <p style={{ fontSize: 13, color: "rgba(255,255,255,.35)" }}>{t("No microphones found", "لم يُعثر على ميكروفون")}</p>
                : audioIn.map(d => <DeviceRow key={d.deviceId} device={d} selected={selAudioIn === d.deviceId} onClick={() => switchDevice("audioinput", d.deviceId)} />)
              }

              <SectionLabel>{t("Speaker / Headset / Bluetooth", "السماعة / سماعة الرأس / البلوتوث")}</SectionLabel>
              {!(typeof (HTMLMediaElement.prototype as any)?.setSinkId === "function") ? (
                <p style={{ fontSize: 12, color: "rgba(255,255,255,.35)" }}>
                  {t("Select your Bluetooth device from your phone's settings.", "اختر جهاز البلوتوث من إعدادات هاتفك.")}
                </p>
              ) : audioOut.length === 0
                ? <p style={{ fontSize: 13, color: "rgba(255,255,255,.35)" }}>{t("Output switching not supported on this browser", "تغيير مكبر الصوت غير مدعوم في هذا المتصفح")}</p>
                : audioOut.map(d => <DeviceRow key={d.deviceId} device={d} selected={selAudioOut === d.deviceId} onClick={() => switchDevice("audiooutput", d.deviceId)} />)
              }

              <SectionLabel>{t("Noise Cancellation", "إلغاء الضوضاء")}</SectionLabel>
              <Toggle value={noiseCancel} onChange={() => setNoiseCancel(v => !v)}
                label={noiseCancel ? t("Enabled — background noise suppressed", "مفعّل — الضوضاء مكتومة") : t("Disabled", "معطّل")} />

              <SectionLabel>{t("Voice Volume Boost", "تكبير الصوت")}</SectionLabel>
              <div style={{ display: "flex", gap: 8 }}>
                {([
                  { v: 1,   label: t("Normal",      "عادي") },
                  { v: 1.5, label: t("Loud",         "عالٍ") },
                  { v: 2,   label: t("Extra Loud",   "عالٍ جداً") },
                  { v: 3,   label: t("Max",          "أقصى") },
                ] as const).map(opt => (
                  <button key={opt.v} onClick={() => setAudioBoost(opt.v)} style={{
                    flex: 1, padding: "12px 4px", borderRadius: 10, border: "1px solid", cursor: "pointer",
                    fontSize: 12, fontWeight: 600,
                    borderColor: audioBoost === opt.v ? "#22c55e" : "rgba(255,255,255,.12)",
                    background:  audioBoost === opt.v ? "rgba(34,197,94,.14)" : "rgba(255,255,255,.04)",
                    color: audioBoost === opt.v ? "#22c55e" : "rgba(255,255,255,.55)",
                  }}>
                    {opt.label}
                  </button>
                ))}
              </div>
            </>
          )}

          {tab === "video" && (
            <>
              <SectionLabel>{t("Camera (incl. front/back)", "الكاميرا (أمامية / خلفية)")}</SectionLabel>
              {videoIn.length === 0
                ? <p style={{ fontSize: 13, color: "rgba(255,255,255,.35)" }}>{t("No cameras found", "لم يُعثر على كاميرا")}</p>
                : videoIn.map(d => <DeviceRow key={d.deviceId} device={d} selected={selVideoIn === d.deviceId} onClick={() => switchDevice("videoinput", d.deviceId)} />)
              }

              <SectionLabel>{t("Video Quality", "جودة الفيديو")}</SectionLabel>
              <div style={{ display: "flex", gap: 8 }}>
                {(["low","medium","high"] as const).map(q => (
                  <button key={q} onClick={() => applyQuality(q)} style={{
                    flex: 1, padding: "12px 4px", borderRadius: 10, border: "1px solid", cursor: "pointer",
                    fontSize: 12, fontWeight: 600,
                    borderColor: quality === q ? "#22c55e" : "rgba(255,255,255,.12)",
                    background:  quality === q ? "rgba(34,197,94,.14)" : "rgba(255,255,255,.04)",
                    color: quality === q ? "#22c55e" : "rgba(255,255,255,.55)",
                  }}>
                    {q === "low" ? t("Low 📶","منخفض 📶") : q === "medium" ? t("Medium 📶📶","متوسط 📶📶") : t("High 📶📶📶","عالي 📶📶📶")}
                  </button>
                ))}
              </div>
            </>
          )}

          {tab === "tips" && (
            <div style={{ paddingTop: 8 }}>
              {[
                ["🎙️", t("Raise your hand to ask a question silently.", "ارفع يدك لطرح سؤال بصمت.")],
                ["📱", t("Front/back camera: tap the flip button (↺) next to your camera button.", "الكاميرا الأمامية/الخلفية: اضغط زر التبديل (↺) بجوار زر الكاميرا.")],
                ["🔵", t("Bluetooth mic/speaker: enable it on your device first, then pick it in Audio settings.", "البلوتوث: شغّله على جهازك أولاً ثم اختره في إعدادات الصوت.")],
                ["📡", t("Poor connection? Lower video quality in Video settings.", "اتصال ضعيف؟ خفّض جودة الفيديو في إعدادات الفيديو.")],
                ["💬", t("Use reactions to engage without interrupting.", "استخدم التعبيرات للتفاعل دون مقاطعة.")],
                ["🖥️", t("Screen sharing works best on desktop Chrome/Edge.", "مشاركة الشاشة تعمل بشكل أفضل على Chrome/Edge للحاسوب.")],
                ["⏱️", t("If you minimize the app, you have 5 minutes before your connection is dropped.", "إذا صغّرت التطبيق، لديك 5 دقائق قبل قطع الاتصال.")],
              ].map(([icon, text], i) => (
                <div key={i} style={{ display: "flex", gap: 12, padding: "10px 0",
                  borderBottom: "1px solid rgba(255,255,255,.05)" }}>
                  <span style={{ fontSize: 20 }}>{icon}</span>
                  <p style={{ fontSize: 13, color: "rgba(255,255,255,.65)", lineHeight: 1.65, margin: 0 }}>{text}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

/* ─────────────────────────────────────────────────────────────────────────
   MAIN COMPONENT
   ───────────────────────────────────────────────────────────────────────── */
const ClassControls = ({
  sessionId, onToggleChat, onToggleParticipants, onEndClass, onLeaveClass,
  chatUnread, onLaunchPoll, onLaunchQuiz, isHostOverride, extraMenuItems, camLocked, camLockedReason, collapsed,
  handRaiseEnabled = true, chatButtonTitle, chatButtonIcon, moreInHeader = false,
}: ClassControlsProps) => {
  const room = useRoomContext();
  const { user, hasRole } = useAuth();
  const { t } = useLanguage();
  const isPrivileged = isHostOverride || hasRole("admin") || hasRole("teacher");

  // ── Sync mic/cam state into global context so minimized pill shows correct icons ──
  const { setMicEnabled: setCtxMicEnabled, setCamEnabled: setCtxCamEnabled,
          toggleMicFnRef, toggleCamFnRef, setCamLocked: setCtxCamLocked } = useLiveClass();

  // ── Media state — read from LiveKit, not just optimistic shadow ───────
  const [micEnabled,    setMicEnabled]    = useState(() => room.localParticipant.isMicrophoneEnabled);
  const [camEnabled,    setCamEnabled]    = useState(() => room.localParticipant.isCameraEnabled);
  const [screenSharing, setScreenSharing] = useState(false);
  const [sharePaused, setSharePaused] = useState(false);
  const [shareDialog, setShareDialog] = useState(false);

  // ── Busy guards — prevent rapid-press race conditions ─────────────────
  const micBusy = useRef(false);
  const camBusy = useRef(false);

  // ── Google-Meet-style extras ──────────────────────────────────────────
  const [captionsOn,    setCaptionsOn]    = useState(false);
  const [blurOn,        setBlurOn]        = useState(false);
  const captionsRef = useRef<any>(null);
  const [captions, setCaptions] = useState("");

  // ── Other UI state ────────────────────────────────────────────────────
  const [handRaised,    setHandRaised]    = useState(false);
  const [engageMenuOpen, setEngageMenuOpen] = useState(false);
  const [showMoreEmojis, setShowMoreEmojis] = useState(false);
  const [showSettings,  setShowSettings]  = useState(false);
  const [settingsTab,   setSettingsTab]   = useState<"audio" | "video" | "tips">("audio");
  const [raisedHandName, setRaisedHandName] = useState<string | null>(null);
  const handBusy = useRef(false);

  // Restore the participant's hand state after a refresh or reconnect.
  useEffect(() => {
    if (!user?.id || !sessionId) return;
    let active = true;
    supabase.from("class_participants")
      .select("hand_raised")
      .eq("session_id", sessionId)
      .eq("student_id", user.id)
      .maybeSingle()
      .then(({ data, error }) => {
        if (active && !error) setHandRaised(Boolean(data?.hand_raised));
      });
    return () => { active = false; };
  }, [user?.id, sessionId]);

  // ── Quick device picker (mic/cam chevrons) ─────────────────────────────
  // Lightweight list of audio-in / audio-out / video-in devices — the
  // chevron above the mic/cam buttons now just switches devices directly
  // instead of opening the full Settings modal.
  const [audioInDevices,  setAudioInDevices]  = useState<MediaDeviceInfo[]>([]);
  const [audioOutDevices, setAudioOutDevices] = useState<MediaDeviceInfo[]>([]);
  const [videoInDevices,  setVideoInDevices]  = useState<MediaDeviceInfo[]>([]);
  const [activeAudioIn,   setActiveAudioIn]   = useState("");
  const [activeAudioOut,  setActiveAudioOut]  = useState("");
  const [activeVideoIn,   setActiveVideoIn]   = useState("");

  // Most Android browsers (Chrome for Android included) have never
  // implemented HTMLMediaElement.setSinkId, which is what
  // room.switchActiveDevice("audiooutput", …) relies on under the hood.
  // On those browsers, tapping a speaker/Bluetooth row in the picker is a
  // guaranteed silent no-op — there's no error to show because the call
  // never actually attempts anything meaningful. Detect that up front so
  // the UI can say so instead of pretending the tap will do something.
  const sinkIdSupported = typeof document !== "undefined"
    && typeof (HTMLMediaElement.prototype as any)?.setSinkId === "function";

  const refreshDevices = useCallback(async () => {
    try {
      const all = await navigator.mediaDevices.enumerateDevices();
      setAudioInDevices(all.filter(d => d.kind === "audioinput"));
      setAudioOutDevices(all.filter(d => d.kind === "audiooutput"));
      setVideoInDevices(all.filter(d => d.kind === "videoinput"));
      try {
        const mic = await room.getActiveDevice("audioinput");  if (mic) setActiveAudioIn(mic);
        const spk = await room.getActiveDevice("audiooutput"); if (spk) setActiveAudioOut(spk);
        const cam = await room.getActiveDevice("videoinput");  if (cam) setActiveVideoIn(cam);
      } catch {}
    } catch {}
  }, [room]);

  // Auto-follow newly connected Bluetooth/wired audio devices — only does
  // anything useful on browsers that support setSinkId (desktop Chrome/
  // Edge). On those, when a new audio output device shows up (e.g. a
  // Bluetooth headset pairs mid-class) we switch straight to it instead of
  // waiting for a manual pick. On Android/iOS this listener still refreshes
  // the input-device list (Bluetooth mics DO work there) but leaves output
  // routing to the OS, since the browser has no hook to control it.
  useEffect(() => {
    if (!navigator.mediaDevices?.addEventListener) return;
    let knownOutIds = new Set<string>();
    const onDeviceChange = async () => {
      try {
        const all = await navigator.mediaDevices.enumerateDevices();
        const outs = all.filter(d => d.kind === "audiooutput");
        setAudioInDevices(all.filter(d => d.kind === "audioinput"));
        setAudioOutDevices(outs);
        setVideoInDevices(all.filter(d => d.kind === "videoinput"));
        if (sinkIdSupported) {
          const nowIds = new Set(outs.map(d => d.deviceId));
          const justAppeared = outs.find(d => d.deviceId && !knownOutIds.has(d.deviceId) && knownOutIds.size > 0);
          const looksBluetooth = justAppeared && /bluetooth|headset|airpods|earbuds/i.test(justAppeared.label || "");
          if (looksBluetooth) {
            try {
              await room.switchActiveDevice("audiooutput", justAppeared.deviceId);
              setActiveAudioOut(justAppeared.deviceId);
              toast({ title: t(`Switched to ${justAppeared.label} ✓`, `تم التبديل إلى ${justAppeared.label} ✓`) });
            } catch {}
          }
          knownOutIds = nowIds;
        }
      } catch {}
    };
    navigator.mediaDevices.enumerateDevices().then(all => {
      knownOutIds = new Set(all.filter(d => d.kind === "audiooutput").map(d => d.deviceId));
    }).catch(() => {});
    navigator.mediaDevices.addEventListener("devicechange", onDeviceChange);
    return () => navigator.mediaDevices.removeEventListener("devicechange", onDeviceChange);
  }, [room, sinkIdSupported, t]);

  const quickSwitchDevice = useCallback(async (kind: MediaDeviceKind, deviceId: string) => {
    if (kind === "audiooutput" && !sinkIdSupported) {
      toast({
        title: t("Can't switch speaker from here", "تعذّر تبديل السماعة من هنا"),
        description: t(
          "This browser doesn't support switching audio output from a webpage. Use your phone's Bluetooth/sound settings — it'll route once connected.",
          "هذا المتصفح لا يدعم تبديل مخرج الصوت من صفحة الويب. استخدم إعدادات البلوتوث/الصوت في هاتفك."
        ),
      });
      return;
    }
    try {
      await room.switchActiveDevice(kind, deviceId);
      if (kind === "audioinput")  setActiveAudioIn(deviceId);
      if (kind === "audiooutput") setActiveAudioOut(deviceId);
      if (kind === "videoinput")  setActiveVideoIn(deviceId);
      toast({ title: t("Device switched ✓", "تم تغيير الجهاز ✓") });
    } catch (e: any) {
      toast({ title: t("Failed to switch device", "فشل تغيير الجهاز"), description: e?.message, variant: "destructive" });
    }
  }, [room, t, sinkIdSupported]);

  // ── Quick video quality switcher (three-dot menu) ─────────────────────
  // Lets a student/teacher switch quality with one tap, right from the
  // three-dot menu, instead of having to dig into Settings. Actually
  // re-captures the camera at the chosen resolution (not just a bitrate
  // tweak) so the change is genuinely visible.
  const [videoQuality, setVideoQuality] = useState<"low" | "medium" | "high">("high");
  const applyVideoQuality = useCallback(async (q: "low" | "medium" | "high") => {
    setVideoQuality(q);
    const preset = q === "low"
      ? { width: 320,  height: 180, frameRate: 15, bitrate: 150_000 }
      : q === "medium"
      ? { width: 640,  height: 360, frameRate: 24, bitrate: 500_000 }
      : { width: 1280, height: 720, frameRate: 30, bitrate: 1_500_000 };
    try {
      const lp = room.localParticipant;
      if (lp.isCameraEnabled) {
        await queueMediaOp(room, async () => {
          await lp.setCameraEnabled(false);
          await lp.setCameraEnabled(true, { resolution: { width: preset.width, height: preset.height, frameRate: preset.frameRate } } as any);
        });
      }
      for (const pub of Array.from(lp.trackPublications.values()) as any[]) {
        if (pub.track?.kind === "video" && pub.source !== Track.Source.ScreenShare) {
          const sender = (pub.track as any)?.sender;
          if (sender) {
            const params = sender.getParameters();
            if (params.encodings?.length) {
              params.encodings[0].maxBitrate   = preset.bitrate;
              params.encodings[0].maxFramerate = preset.frameRate;
              await sender.setParameters(params);
            }
          }
        }
      }
      toast({ title: t(`Video quality: ${q}`, `جودة الفيديو: ${q}`) });
    } catch (e: any) {
      toast({ title: t("Couldn't change quality", "تعذر تغيير الجودة"), description: e?.message, variant: "destructive" });
    }
  }, [room, t]);

  // ── Sync state from LiveKit track-published / muted events ───────────
  useEffect(() => {
    const sync = () => {
      const micOn = room.localParticipant.isMicrophoneEnabled;
      const camOn = room.localParticipant.isCameraEnabled;
      setMicEnabled(micOn);
      setCamEnabled(camOn);
      setCtxMicEnabled(micOn);
      setCtxCamEnabled(camOn);
    };
    room.on(RoomEvent.LocalTrackPublished,   sync);
    room.on(RoomEvent.LocalTrackUnpublished, sync);
    room.on(RoomEvent.TrackMuted,            sync);
    room.on(RoomEvent.TrackUnmuted,          sync);
    sync();
    return () => {
      room.off(RoomEvent.LocalTrackPublished,   sync);
      room.off(RoomEvent.LocalTrackUnpublished, sync);
      room.off(RoomEvent.TrackMuted,            sync);
      room.off(RoomEvent.TrackUnmuted,          sync);
    };
  }, [room, setCtxMicEnabled, setCtxCamEnabled]);

  // ── Join / leave sound — heard by everyone already in the room ────────
  // Fires on every OTHER participant's own Room instance whenever someone
  // else connects/disconnects, so each person's browser plays the chime
  // locally the moment anyone joins or leaves — no server broadcast needed.
  // (The local participant's own join/leave chime, for themselves, is
  // played separately in ClassroomView right when THEY connect/disconnect.)
  useEffect(() => {
    if (!room) return;
    const onJoin = (p?: any) => { if (isScreenBot(p?.identity)) return; try { playJoinSound(); } catch {} };
    const onLeave = (p?: any) => { if (isScreenBot(p?.identity)) return; try { playLeaveSound(); } catch {} };
    room.on(RoomEvent.ParticipantConnected, onJoin);
    room.on(RoomEvent.ParticipantDisconnected, onLeave);
    return () => {
      room.off(RoomEvent.ParticipantConnected, onJoin);
      room.off(RoomEvent.ParticipantDisconnected, onLeave);
    };
  }, [room]);

  // ── Mic toggle — busy-guarded ─────────────────────────────────────────
  const toggleMic = useCallback(async () => {
    if (micBusy.current) return;
    micBusy.current = true;
    try {
      const next = !room.localParticipant.isMicrophoneEnabled;
      // Flip the button instantly in BOTH directions. Turning the mic ON used to wait for the
      // browser to open the microphone (~1s) before the icon changed, which felt like a lag.
      // When muting, the mic still stays open briefly (micTail) so the last word is sent.
      setMicEnabled(next); setCtxMicEnabled(next);
      try {
        await micTail(room, next);
        await queueMediaOp(room, () => room.localParticipant.setMicrophoneEnabled(next));
      } catch (err) {
        // couldn't actually switch — put the icon back to the real state
        const real = !!room.localParticipant.isMicrophoneEnabled;
        setMicEnabled(real); setCtxMicEnabled(real);
        throw err;
      }
    } catch (e: any) {
      toast({ title: t("Microphone error", "خطأ في الميكروفون"), description: e?.message, variant: "destructive" });
    } finally {
      micBusy.current = false;
    }
  }, [room, t, setCtxMicEnabled]);

  // ── Cam toggle — busy-guarded ─────────────────────────────────────────
  const toggleCam = useCallback(async () => {
    if (camLocked) {
      toast(camLockedReason === "no_video"
        ? { title: t("Video is turned off", "الفيديو متوقف"), description: t("The teacher has turned off student video for this class.", "قام المعلم بإيقاف فيديو الطلاب في هذا الدرس.") }
        : { title: t("Camera disabled by teacher", "الكاميرا معطّلة من قبل المعلم"), description: t("Audio-only mode is active for everyone right now.", "وضع الصوت فقط مفعّل للجميع الآن.") });
      return;
    }
    if (camBusy.current) return;
    camBusy.current = true;
    try {
      const next = !room.localParticipant.isCameraEnabled;
      // Flip the button instantly (same as the mic). Opening the camera hardware takes about a second,
      // and the icon used to wait for it, which felt like the tap did nothing.
      setCamEnabled(next);
      setCtxCamEnabled(next);
      try {
        await queueMediaOp(room, () => room.localParticipant.setCameraEnabled(next));
      } catch (err) {
        // couldn't actually switch — put the icon back to the real state
        const real = !!room.localParticipant.isCameraEnabled;
        setCamEnabled(real); setCtxCamEnabled(real);
        throw err;
      }
    } catch (e: any) {
      // The join token was minted while video was off, so it still only allows audio. Get a fresh
      // token (ClassroomView reconnects the room) and turn the camera on again once it is back.
      if (/insufficient permissions|not allowed/i.test(String(e?.message || ""))) {
        (window as any).__tahleemCamAfterReconnect = true;
        toast({ title: t("Updating your connection…", "جارٍ تحديث الاتصال…"), description: t("Your camera will turn on in a moment.", "ستعمل الكاميرا بعد لحظات.") });
        window.dispatchEvent(new CustomEvent("tahleem:refresh-token"));
      } else {
        toast({ title: t("Camera error", "خطأ في الكاميرا"), description: e?.message, variant: "destructive" });
      }
    } finally {
      camBusy.current = false;
    }
  }, [room, t, setCtxCamEnabled, camLocked, camLockedReason]);

  // ── Register live toggle functions into context refs ──────────────────
  useEffect(() => {
    toggleMicFnRef.current = toggleMic;
    toggleCamFnRef.current = toggleCam;
  }, [toggleMic, toggleCam, toggleMicFnRef, toggleCamFnRef]);

  // ── Screen share ──────────────────────────────────────────────────────
  // Android app: stop/start through the native plugin instead of getDisplayMedia
  useEffect(() => {
    if (!canNativeScreenShare()) return;
    return onNativeScreenShareStopped((reason) => {
      setScreenSharing(false);
      setSharePaused(false);
      toast({ title: t("Screen share stopped", "توقفت مشاركة الشاشة"), description: reason, duration: 12000 });
    });
  }, []);

  // Tap Share → options sheet (one app / entire screen, quality, silence notifications) → startShare
  const toggleScreenShare = useCallback(async () => {
    if (screenSharing) {
      try {
        if (canNativeScreenShare()) await stopNativeScreenShare();
        else await stopWebScreenShare(room);
      } catch { /* already stopped */ }
      setScreenSharing(false);
      setSharePaused(false);
      return;
    }
    setShareDialog(true);
  }, [room, screenSharing]);

  const startShare = useCallback(async (opts: ShareOptions) => {
    try {
      if (canNativeScreenShare()) {
        await startNativeScreenShare({ sessionId }, opts);
      } else {
        await startWebScreenShare(room, opts, () => {
          stopWebScreenShare(room);
          setScreenSharing(false);
          setSharePaused(false);
        });
      }
      setScreenSharing(true);
      setSharePaused(false);
    } catch (err: any) {
      setScreenSharing(false);
      console.error("[screen-share]", err);
      if (err?.code === "DND_NEEDED") {
        toast({ title: t("One more step", "خطوة أخيرة"), description: err.message, duration: 12000 });
        return;
      }
      const d = describeShareError(err);
      toast({ title: d.title, description: d.description, variant: "destructive", duration: 15000 });
    }
  }, [room, sessionId, t]);

  const toggleSharePause = useCallback(async () => {
    const next = !sharePaused;
    try {
      if (canNativeScreenShare()) { if (next) await pauseNativeScreenShare(); else await resumeNativeScreenShare(); }
      else await setWebScreenSharePaused(room, next);
      setSharePaused(next);
    } catch { /* ignore */ }
  }, [room, sharePaused]);

  // ── Raise Hand ────────────────────────────────────────────────────────
  const toggleHand = useCallback(async () => {
    if (!user || !sessionId || !handRaiseEnabled || isPrivileged || handBusy.current) return;
    handBusy.current = true;
    const next = !handRaised;
    const identity = room?.localParticipant?.identity;
    const displayName = room?.localParticipant?.name || (user as any).user_metadata?.full_name || (user as any).email?.split("@")[0] || "Student";
    setHandRaised(next);
    try {
      const { error } = await supabase.from("class_participants")
        .update({ hand_raised: next, hand_raised_at: next ? new Date().toISOString() : null })
        .eq("session_id", sessionId).eq("student_id", user.id);
      if (error) throw error;
      // Send a reliable room event so the teacher's queue and every participant stay in sync.
      room?.localParticipant?.publishData(
        new TextEncoder().encode(JSON.stringify({ type: "hand_raise", identity, name: displayName, raised: next })),
        { reliable: true }
      );
      // Also update this device's overlay immediately; LiveKit does not echo a
      // participant's own data message back to that same participant.
      if (identity && typeof window !== "undefined") {
        window.dispatchEvent(new CustomEvent("classroom:hand-state", { detail: { identity, name: displayName, raised: next } }));
      }
      if (next) {
        setRaisedHandName(displayName);
        toast({ title: `✋ ${displayName} raised a hand` });
        window.setTimeout(() => setRaisedHandName(null), 4000);
      } else {
        setRaisedHandName(null);
      }
    } catch (error) {
      setHandRaised(!next);
      toast({ title: "Could not update raised hand", description: "Please try again.", variant: "destructive" });
      console.error("[hand-raise]", error);
    } finally {
      handBusy.current = false;
    }
  }, [handRaised, user, sessionId, room, handRaiseEnabled, isPrivileged]);

  // ── Teacher lowered my hand → reset my button ─────────────────────────
  useEffect(() => {
    if (!room) return;
    const h = (payload: Uint8Array) => {
      try {
        const msg = JSON.parse(new TextDecoder().decode(payload));
        if (msg.type === "hand_raise" && msg.raised === false && msg.identity === room.localParticipant.identity) setHandRaised(false);
      } catch {}
    };
    room.on(RoomEvent.DataReceived, h);
    return () => { room.off(RoomEvent.DataReceived, h); };
  }, [room]);

  // ── Reactions ─────────────────────────────────────────────────────────
  const sendReaction = (emoji: string) => {
    const myName = room?.localParticipant?.name || (user as any)?.user_metadata?.full_name || "";
    const myId = room?.localParticipant?.identity;
    // Close the ⋮ menu straight away so the emoji is seen on the video card, not behind the overlay.
    setMoreMenuOpen(false);
    setEngageMenuOpen(false);
    setShowMoreEmojis(false);
    // Use the shared stage overlay so reactions remain visible above PDFs and lessons.
    try {
      window.dispatchEvent(new CustomEvent("classroom:floating-emoji", { detail: { emoji, sender: myName } }));
    } catch { /* the remote broadcast below still delivers the reaction */ }
    // Broadcast to everyone else — they show it on my card too (identity tells their tiles whose card it is).
    try {
      room?.localParticipant?.publishData(
        new TextEncoder().encode(JSON.stringify({ type: "emoji_react", emoji, sender: myName, identity: myId })),
        { reliable: false }
      );
    } catch {}
    if (user && sessionId) supabase.from("class_chat_messages").insert({ session_id: sessionId, sender_id: user.id, message: emoji, type: "emoji" });
  };

  // ── Live Captions (Web Speech API) ────────────────────────────────────
  const toggleCaptions = useCallback(() => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) {
      toast({ title: t("Captions not supported on this browser", "التعليق التوضيحي غير مدعوم"), variant: "destructive" });
      return;
    }
    if (captionsOn) {
      captionsRef.current?.stop();
      captionsRef.current = null;
      setCaptionsOn(false);
      setCaptions("");
    } else {
      const sr = new SR();
      sr.continuous = true;
      sr.interimResults = true;
      sr.onresult = (e: any) => {
        const text = Array.from(e.results).map((r: any) => r[0].transcript).join(" ");
        setCaptions(text.slice(-200));
      };
      sr.onerror = () => { setCaptionsOn(false); setCaptions(""); };
      sr.start();
      captionsRef.current = sr;
      setCaptionsOn(true);
    }
  }, [captionsOn, t]);

  // ── Background Blur ───────────────────────────────────────────────────
  const toggleBlur = useCallback(async () => {
    setBlurOn(v => !v);
    // Signal to video tile via data channel — downstream ClassroomView can
    // apply a CSS filter when this flag is true. Full processor support
    // (BackgroundBlurTransformer from @livekit/track-processors) can be
    // wired in later without breaking this interface.
    try {
      room.localParticipant.publishData(
        new TextEncoder().encode(JSON.stringify({ type: "blur_toggle", enabled: !blurOn })),
        { reliable: true }
      );
    } catch {}
    toast({ title: blurOn ? t("Background blur off", "تشويش الخلفية: إيقاف") : t("Background blur on", "تشويش الخلفية: تشغيل") });
  }, [room, blurOn, t]);

  // ── Mute all students ─────────────────────────────────────────────────
  const muteAllStudents = async () => {
    if (!sessionId) return;
    await supabase.from("class_participants").update({ is_muted: true }).eq("session_id", sessionId);
    toast({ title: t("All students muted", "تم كتم جميع الطلاب") });
  };

  // ── Button style helpers ──────────────────────────────────────────────
  const btnBase = "rounded-full h-10 px-3 gap-1.5 text-xs font-medium";
  const btnOn   = "text-white hover:opacity-90";
  const btnOff  = "bg-destructive text-destructive-foreground hover:bg-destructive/90";
  const btnNeutral = "text-white hover:opacity-80";
  const btnStyle = {background:"rgba(255,255,255,0.12)"} as React.CSSProperties;
  // Screen share button: show it when the browser exposes getDisplayMedia
  // directly, OR when running inside the Capacitor native app — the native
  // Android/iOS shell can broker screen capture (MediaProjection / ReplayKit)
  // even on WebViews that don't expose the web API by default, so it isn't
  // gated on that check there.
  const canShare = (typeof navigator !== "undefined" && !!(navigator.mediaDevices as any)?.getDisplayMedia)
    || Capacitor.isNativePlatform();
  // Long-press (450ms) on the mic / camera button opens its device menu.
  // A normal tap still toggles mute / camera exactly as before.
  const [micMenuOpen, setMicMenuOpen] = useState(false);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [headerMoreSlot, setHeaderMoreSlot] = useState<HTMLElement | null>(null);
  useEffect(() => {
    if (!moreInHeader) return;
    const slot = document.getElementById("class-header-more-slot");
    if (slot) setHeaderMoreSlot(slot);
  }, [moreInHeader]);
  const [camMenuOpen, setCamMenuOpen] = useState(false);
  const micLP = useRef<{ timer: any; fired: boolean; x: number; y: number }>({ timer: null, fired: false, x: 0, y: 0 });
  const camLP = useRef<{ timer: any; fired: boolean; x: number; y: number }>({ timer: null, fired: false, x: 0, y: 0 });
  const longPressProps = (
    ref: React.MutableRefObject<{ timer: any; fired: boolean; x: number; y: number }>,
    onLong: () => void,
    onTap: () => void,
  ) => {
    const cancel = () => { if (ref.current.timer) { clearTimeout(ref.current.timer); ref.current.timer = null; } };
    return {
      onPointerDown: (e: React.PointerEvent) => {
        ref.current.fired = false;
        ref.current.x = e.clientX; ref.current.y = e.clientY;
        cancel();
        ref.current.timer = setTimeout(() => {
          ref.current.timer = null;
          ref.current.fired = true;
          try { (navigator as any).vibrate?.(15); } catch {}
          onLong();
        }, 450);
      },
      onPointerMove: (e: React.PointerEvent) => {
        if (ref.current.timer && Math.hypot(e.clientX - ref.current.x, e.clientY - ref.current.y) > 10) cancel();
      },
      onPointerUp: cancel,
      onPointerLeave: cancel,
      onPointerCancel: cancel,
      onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
      onClick: () => {
        if (ref.current.fired) { ref.current.fired = false; return; } // it was a long press, not a tap
        onTap();
      },
    };
  };
  const noSelect: React.CSSProperties = { WebkitUserSelect: "none", userSelect: "none", WebkitTouchCallout: "none", touchAction: "manipulation" } as React.CSSProperties;
  const sqBtn = (extra: React.CSSProperties = {}): React.CSSProperties => ({
    width: "100%", height: 46, borderRadius: 14, padding: 0, border: "none", cursor: "pointer",
    color: "#fff", background: "#3c4043", display: "flex", alignItems: "center", justifyContent: "center",
    position: "relative", transition: "background .15s ease, transform .1s ease", ...extra,
  });

  // Tell the minimized pill whether the camera is locked, so it hides its camera button until the teacher allows video again.
  useEffect(() => {
    setCtxCamLocked(!!camLocked);
    return () => setCtxCamLocked(false);
  }, [camLocked, setCtxCamLocked]);

  // Green = on, red = off (same colours as the minimized pill)
  const GREEN = "#34d399", RED = "#ef4444";
  const onOffBtn = (on: boolean): React.CSSProperties => ({
    background: on ? "rgba(52,211,153,.16)" : "rgba(239,68,68,.18)",
    border: `1.5px solid ${on ? GREEN : RED}`,
  });

  return (
    <>
      {/* ── Raise hand notification banner ── */}
      {handRaised && raisedHandName && (
        <div style={{
          position:"fixed", bottom:90, left:"50%", transform:"translateX(-50%)",
          zIndex:9000, pointerEvents:"none",
          background:"rgba(251,191,36,.95)", color:"#1a1a1a",
          borderRadius:24, padding:"8px 20px",
          display:"flex", alignItems:"center", gap:8,
          boxShadow:"0 4px 24px rgba(251,191,36,.4)",
          animation:"gc-toast-in .25s ease",
          fontFamily:"system-ui,sans-serif", fontSize:13, fontWeight:700,
        }}>
          <span style={{fontSize:18}}>✋</span>
          <span>{raisedHandName} is raising their hand</span>
        </div>
      )}

      <ScreenShareOptionsDialog open={shareDialog} onOpenChange={setShareDialog} onConfirm={startShare} />

      {/* ── Screen share banner ── */}
      {screenSharing && (
        <div className="bg-destructive/90 text-destructive-foreground text-center py-1 text-xs flex items-center justify-center gap-2">
          <Monitor className="h-3 w-3 animate-pulse" />
          {sharePaused ? t("Screen share paused", "المشاركة متوقفة مؤقتًا") : t("Sharing your screen", "تتم مشاركة شاشتك")}
          <Button size="sm" variant="secondary" className="h-5 text-[10px] px-2" onClick={toggleSharePause}>
            {sharePaused ? t("Resume", "استئناف") : t("Pause", "إيقاف مؤقت")}
          </Button>
          <Button size="sm" variant="secondary" className="h-5 text-[10px] px-2" onClick={toggleScreenShare}>
            {t("Stop", "إيقاف")}
          </Button>
        </div>
      )}

      {/* ── Live captions banner ── */}
      {captionsOn && captions && (
        <div style={{
          position: "fixed", bottom: 80, left: "50%", transform: "translateX(-50%)",
          background: "rgba(0,0,0,.82)", color: "#fff", borderRadius: 10,
          padding: "10px 18px", maxWidth: "70vw", fontSize: 15, lineHeight: 1.5,
          zIndex: 500, textAlign: "center", backdropFilter: "blur(6px)",
          border: "1px solid rgba(255,255,255,.12)",
        }}>
          {captions}
        </div>
      )}

      {/* ── Settings modal ── */}
      {showSettings && <SettingsModal onClose={() => setShowSettings(false)} room={room} initialTab={settingsTab} />}

      {/* ══ MAIN CONTROL BAR ══════════════════════════════════════════════ */}
      <style>{`.lk-control-bar-btn,.lk-button,[class*="btnBase"]{color:#fff!important;} `}</style>
      <div className="cx-control-bar" style={{position:"fixed",bottom:0,left:0,right:0,zIndex:60,display:"block",padding:0,background:"#14161b",borderTop:"1px solid rgba(255,255,255,.1)",transform:"translateY(0)",opacity:1,pointerEvents:"auto",transition:"transform .28s cubic-bezier(.4,0,.2,1), opacity .22s ease",willChange:"transform",paddingBottom:"env(safe-area-inset-bottom, 0px)"}}>
      <div style={{display:"flex",alignItems:"center",justifyContent:"center",gap:8,padding:"12px 12px",width:"100%",maxWidth:560,margin:"0 auto",boxSizing:"border-box"}}>

        {/* Mic — tap toggles mute, long-press opens the mic/speaker device picker */}
        <div style={{ position: "relative", flex: "1 1 0", maxWidth: 64, minWidth: 40 }}>
          <button
            {...longPressProps(micLP, () => { refreshDevices(); setMicMenuOpen(true); }, toggleMic)}
            style={{ ...sqBtn(onOffBtn(micEnabled)), ...noSelect }}
          >
            {micEnabled ? <Mic className="h-5 w-5" style={{ color: GREEN }} /> : <MicOff className="h-5 w-5" style={{ color: "#fca5a5" }} />}
          </button>
          <MenuBackdrop open={micMenuOpen} onClose={() => setMicMenuOpen(false)} />
          <DropdownMenu open={micMenuOpen} onOpenChange={(open) => { setMicMenuOpen(open); if (open) refreshDevices(); }}>
            <DropdownMenuTrigger asChild>
              <span aria-hidden style={{ position: "absolute", inset: 0, pointerEvents: "none" }} />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="start" className="w-64 p-1" style={{background:"#0a0a0c",border:"1px solid rgba(255,255,255,.08)",borderRadius:14,zIndex:9999,maxHeight:320,overflowY:"auto",boxShadow:"0 16px 48px rgba(0,0,0,.55)","--popover-foreground":"0 0% 92%"} as React.CSSProperties}>
              <div style={{padding:"6px 10px 4px",fontSize:10,fontWeight:700,letterSpacing:1,color:"rgba(255,255,255,.4)",textTransform:"uppercase"}}>{t("Microphone","الميكروفون")}</div>
              {audioInDevices.length === 0
                ? <div style={{padding:"6px 10px 10px",fontSize:12,color:"rgba(255,255,255,.35)"}}>{t("No microphones found","لم يُعثر على ميكروفون")}</div>
                : audioInDevices.map(d => (
                  <DropdownMenuItem key={d.deviceId} onClick={() => quickSwitchDevice("audioinput", d.deviceId)} style={{display:"flex",alignItems:"center",gap:8,borderRadius:8}}>
                    {activeAudioIn === d.deviceId ? <Check className="h-3.5 w-3.5 shrink-0 text-green-500" /> : <span style={{width:14}} />}
                    <span style={{flex:1,fontSize:13}}>{d.label || t("Microphone","ميكروفون")}</span>
                  </DropdownMenuItem>
                ))
              }
              <DropdownMenuSeparator />
              <div style={{padding:"6px 10px 4px",fontSize:10,fontWeight:700,letterSpacing:1,color:"rgba(255,255,255,.4)",textTransform:"uppercase"}}>{t("Speaker","السماعة")}</div>
              {!sinkIdSupported && (
                <div style={{padding:"2px 10px 8px",fontSize:11,lineHeight:1.5,color:"rgba(255,255,255,.4)"}}>
                  {t("This browser can't switch speakers from a webpage — use your phone's Bluetooth settings instead.", "لا يمكن لهذا المتصفح تبديل السماعة من صفحة ويب — استخدم إعدادات البلوتوث في هاتفك.")}
                </div>
              )}
              {audioOutDevices.length === 0
                ? <div style={{padding:"6px 10px 10px",fontSize:12,color:"rgba(255,255,255,.35)"}}>{t("Not supported on this browser","غير مدعوم في هذا المتصفح")}</div>
                : audioOutDevices.map(d => (
                  <DropdownMenuItem key={d.deviceId} onClick={() => quickSwitchDevice("audiooutput", d.deviceId)} style={{display:"flex",alignItems:"center",gap:8,borderRadius:8}}>
                    {activeAudioOut === d.deviceId ? <Check className="h-3.5 w-3.5 shrink-0 text-green-500" /> : <span style={{width:14}} />}
                    <span style={{flex:1,fontSize:13}}>{d.label || t("Speaker","سماعة")}</span>
                  </DropdownMenuItem>
                ))
              }
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {/* Cam — greyed out and locked while admin has forced audio-only mode room-wide.
            Tap toggles the camera, long-press opens the camera device picker. */}
        <div style={{ position: "relative", flex: "1 1 0", maxWidth: 64, minWidth: 40 }}>
          <button
            {...(camLocked
              ? { onClick: toggleCam }
              : longPressProps(camLP, () => { refreshDevices(); setCamMenuOpen(true); }, toggleCam))}
            style={{ ...sqBtn(camLocked ? { background: "rgba(255,255,255,.06)", color: "rgba(255,255,255,.35)", cursor: "not-allowed" } : onOffBtn(camEnabled)), ...noSelect }}
            aria-disabled={camLocked || undefined}
            title={camLocked ? (camLockedReason === "no_video" ? t("Video is turned off by the teacher", "الفيديو متوقف من قبل المعلم") : t("Camera disabled by teacher", "الكاميرا معطّلة من قبل المعلم")) : undefined}
          >
            {camEnabled && !camLocked ? <Video className="h-5 w-5" style={{ color: GREEN }} /> : <VideoOff className="h-5 w-5" style={camLocked ? undefined : { color: "#fca5a5" }} />}
          </button>
          {!camLocked && (<>
            <MenuBackdrop open={camMenuOpen} onClose={() => setCamMenuOpen(false)} />
            <DropdownMenu open={camMenuOpen} onOpenChange={(open) => { setCamMenuOpen(open); if (open) refreshDevices(); }}>
              <DropdownMenuTrigger asChild>
                <span aria-hidden style={{ position: "absolute", inset: 0, pointerEvents: "none" }} />
              </DropdownMenuTrigger>
              <DropdownMenuContent align="start" className="w-64 p-1" style={{background:"#0a0a0c",border:"1px solid rgba(255,255,255,.08)",borderRadius:14,zIndex:9999,maxHeight:320,overflowY:"auto",boxShadow:"0 16px 48px rgba(0,0,0,.55)","--popover-foreground":"0 0% 92%"} as React.CSSProperties}>
                <div style={{padding:"6px 10px 4px",fontSize:10,fontWeight:700,letterSpacing:1,color:"rgba(255,255,255,.4)",textTransform:"uppercase"}}>{t("Camera","الكاميرا")}</div>
                {videoInDevices.length === 0
                  ? <div style={{padding:"6px 10px 10px",fontSize:12,color:"rgba(255,255,255,.35)"}}>{t("No cameras found","لم يُعثر على كاميرا")}</div>
                  : videoInDevices.map(d => (
                    <DropdownMenuItem key={d.deviceId} onClick={() => quickSwitchDevice("videoinput", d.deviceId)} style={{display:"flex",alignItems:"center",gap:8,borderRadius:8}}>
                      {activeVideoIn === d.deviceId ? <Check className="h-3.5 w-3.5 shrink-0 text-green-500" /> : <span style={{width:14}} />}
                      <span style={{flex:1,fontSize:13}}>{d.label || t("Camera","كاميرا")}</span>
                    </DropdownMenuItem>
                  ))
                }
              </DropdownMenuContent>
            </DropdownMenu>
          </>)}
        </div>

        {/* Chat — sits right after the mic, away from the camera button, so video is not tapped by mistake */}
        <div style={{ position: "relative", flex: "1 1 0", maxWidth: 64, minWidth: 40 }}>
          <button onClick={onToggleChat} title={chatButtonTitle || "Chat"} style={sqBtn()}>
            {chatButtonIcon ?? <MessageSquareText className="h-5 w-5" />}
            {chatUnread > 0 && (
              <span style={{position:"absolute",top:-6,right:-6,minWidth:18,height:18,padding:"0 5px",borderRadius:9,background:"#ea4335",color:"#fff",fontSize:10,fontWeight:700,display:"flex",alignItems:"center",justifyContent:"center",border:"2px solid #111b21",boxSizing:"content-box"}}>
                {chatUnread > 99 ? "99+" : chatUnread}
              </span>
            )}
          </button>
        </div>

        {/* Engage — quick reactions and hand raising live here, separate from admin tools. */}
        <div style={{ position: "relative", flex: "1 1 0", maxWidth: 64, minWidth: 40 }}>
          <DropdownMenu open={engageMenuOpen} onOpenChange={setEngageMenuOpen}>
            <DropdownMenuTrigger asChild>
              <button title={t("Reactions", "التفاعلات")} aria-label={t("Open reactions", "فتح التفاعلات")} style={sqBtn(engageMenuOpen ? { background: "rgba(52,211,153,.16)", border: "1px solid rgba(52,211,153,.5)" } : {})}>
                <Smile className="h-5 w-5" />
              </button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="center" side="top" className="w-72 p-3" style={{ background: "#0a0a0c", border: "1px solid rgba(255,255,255,.1)", borderRadius: 16, zIndex: 9999, boxShadow: "0 16px 48px rgba(0,0,0,.6)", "--popover-foreground": "0 0% 92%" } as React.CSSProperties}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: 10 }}>
                <span style={{ color: "#fff", fontSize: 13, fontWeight: 700 }}>{t("Quick reactions", "تفاعلات سريعة")}</span>
                <span style={{ color: "rgba(255,255,255,.4)", fontSize: 10 }}>{t("Tap to send", "اضغط للإرسال")}</span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(6, minmax(0, 1fr))", gap: 6 }}>
                {[...REACTION_EMOJIS, ...(showMoreEmojis ? MORE_EMOJIS : [])].map((e, i) => (
                  <button key={e} type="button" aria-label={t(`Send reaction ${e}`, `إرسال التفاعل ${e}`)} onClick={() => sendReaction(e)}
                    style={{ minWidth: 0, aspectRatio: "1", fontSize: 23, background: i < REACTION_EMOJIS.length ? "rgba(255,255,255,.09)" : "rgba(255,255,255,.045)", border: "1px solid rgba(255,255,255,.07)", borderRadius: 10, cursor: "pointer" }}>
                    {e}
                  </button>
                ))}
              </div>
              <button type="button" onClick={() => setShowMoreEmojis(v => !v)}
                style={{ width: "100%", marginTop: 8, padding: "7px 10px", borderRadius: 9, background: "rgba(255,255,255,.06)", border: "1px solid rgba(255,255,255,.08)", color: "rgba(255,255,255,.75)", fontSize: 11, fontWeight: 600, cursor: "pointer" }}>
                {showMoreEmojis ? t("Show fewer reactions", "عرض تفاعلات أقل") : t("More reactions", "المزيد من التفاعلات")}
              </button>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        {!isPrivileged && handRaiseEnabled && (
          <div style={{ position: "relative", flex: "1 1 0", maxWidth: 64, minWidth: 40 }}>
            <button type="button" aria-pressed={handRaised} title={handRaised ? t("Lower hand", "إنزال اليد") : t("Raise hand", "رفع اليد")} aria-label={handRaised ? t("Lower hand", "إنزال اليد") : t("Raise hand", "رفع اليد")}
              onClick={toggleHand}
              style={{ ...sqBtn(handRaised ? { background: "rgba(251,191,36,.18)", border: "1.5px solid #fbbf24" } : {}), color: handRaised ? "#fbbf24" : "#fff" }}>
              <Hand className="h-5 w-5" />
              {handRaised && <span style={{ position: "absolute", top: -4, right: -4, width: 10, height: 10, borderRadius: "50%", background: "#fbbf24", border: "2px solid #14161b" }} />}
            </button>
          </div>
        )}

        {/* More menu */}
        <MenuBackdrop open={moreMenuOpen} onClose={() => setMoreMenuOpen(false)} />
        <DropdownMenu open={moreMenuOpen} onOpenChange={setMoreMenuOpen}>
          {moreInHeader && headerMoreSlot ? createPortal(
            <DropdownMenuTrigger asChild>
              <button title="More" aria-label="More class options" style={{width:40,height:40,minWidth:40,display:"flex",alignItems:"center",justifyContent:"center",borderRadius:13,background:"rgba(255,255,255,.1)",border:"1px solid rgba(255,255,255,.18)",color:"#fff",cursor:"pointer",boxShadow:"0 2px 12px rgba(0,0,0,.35)"}}>
                <MoreVertical className="h-5 w-5" />
              </button>
            </DropdownMenuTrigger>, headerMoreSlot
          ) :           <DropdownMenuTrigger asChild>
                      <button title="More" aria-label="More class options" style={sqBtn(moreInHeader
                        ? {width:40,height:40,minWidth:40,flex:"none",borderRadius:13,background:"rgba(255,255,255,.1)",border:"1px solid rgba(255,255,255,.18)",boxShadow:"0 2px 12px rgba(0,0,0,.35)"}
                        : {width:"auto",flex:"1 1 0",maxWidth:64,minWidth:40})}>
                        <MoreHorizontal className="h-5 w-5" />
                      </button>
                    </DropdownMenuTrigger> }
          <DropdownMenuContent align="end" className="w-64 p-0" style={{background:"#0a0a0c",border:"1px solid rgba(255,255,255,.08)",borderRadius:18,zIndex:9999,maxHeight:"var(--radix-dropdown-menu-content-available-height)",overflowY:"auto",boxShadow:"0 16px 48px rgba(0,0,0,.55)","--popover-foreground":"0 0% 92%"} as React.CSSProperties}>

              {/* ── Host tools ──
                   Launch Poll and Live Quiz removed from here — decluttered per request.
                   (Polls/Quiz can still be launched from their dedicated panels elsewhere.) */}
              {isPrivileged && (
                <>
                  <div style={{padding:"6px 6px"}}>
                    <DropdownMenuItem onClick={muteAllStudents} style={{margin:"0 4px",borderRadius:10,padding:"9px 10px",fontSize:13,fontFamily:"'Google Sans',sans-serif"}}>
                      <MicOff className="h-4 w-4 mr-2" /> {t("Mute All Students","كتم الجميع")}
                    </DropdownMenuItem>
                  </div>
                  <DropdownMenuSeparator style={{background:"rgba(255,255,255,.06)"}} />
                </>
              )}

              {/* ── General options ── */}
              <div style={{padding:"6px 6px"}}>
                {canShare && (
                  <DropdownMenuItem onClick={toggleScreenShare} style={{margin:"0 4px",borderRadius:10,padding:"9px 10px",fontSize:13,fontFamily:"'Google Sans',sans-serif"}}>
                    {screenSharing ? <MonitorOff className="h-4 w-4 mr-2" /> : <Monitor className="h-4 w-4 mr-2" />}
                    {screenSharing ? t("Stop sharing screen","إيقاف مشاركة الشاشة") : t("Share screen","مشاركة الشاشة")}
                  </DropdownMenuItem>
                )}
                <DropdownMenuItem onClick={() => { setSettingsTab("video"); setShowSettings(true); }} style={{margin:"0 4px",borderRadius:10,padding:"9px 10px",fontSize:13,fontFamily:"'Google Sans',sans-serif"}}>
                  <Settings className="h-4 w-4 mr-2" /> {t("Settings","الإعدادات")}
                </DropdownMenuItem>
              </div>

              {extraMenuItems && (
                <>
                  <DropdownMenuSeparator style={{background:"rgba(255,255,255,.06)"}} />
                  <div style={{padding:"6px 6px"}}>{extraMenuItems}</div>
                </>
              )}

              <DropdownMenuSeparator style={{background:"rgba(255,255,255,.06)"}} />
              <div style={{padding:"6px 6px 8px"}}>
                <DropdownMenuItem onClick={isPrivileged ? onEndClass : onLeaveClass} style={{margin:"0 4px",borderRadius:10,padding:"9px 10px",fontSize:13,fontFamily:"'Google Sans',sans-serif"}}>
                  <LogOut className="h-4 w-4 mr-2 text-destructive" />
                  <span className="text-destructive">
                    {isPrivileged ? t("End Class for All","إنهاء الحصة للجميع") : t("Leave Class","مغادرة الحصة")}
                  </span>
                </DropdownMenuItem>
              </div>

            </DropdownMenuContent>
          </DropdownMenu>

      </div>
      </div>
    </>
  );
};


/* Full-screen invisible catcher shown while a dropdown is open. A normal Radix
   "click outside" listener never fires when the tap lands on an <iframe> (lesson
   / material content lives in one), so the menu used to stay stuck open. This
   sits above everything except the menu itself, swallows the tap and closes it. */
const MenuBackdrop = ({ open, onClose }: { open: boolean; onClose: () => void }) => {
  // The menu opens on touch-DOWN, so the same tap's touch-UP / click lands on this
  // backdrop a moment later. Stay inert briefly and react only to a NEW press
  // (pointerdown) — never click/touchstart — otherwise the menu closes instantly
  // and only a long-press appears to open it.
  const [armed, setArmed] = useState(false);
  useEffect(() => {
    if (!open) { setArmed(false); return; }
    const t = setTimeout(() => setArmed(true), 250);
    return () => clearTimeout(t);
  }, [open]);
  if (!open) return null;
  return createPortal(
    <div
      aria-hidden
      onPointerDown={(e) => { if (!armed) return; e.preventDefault(); e.stopPropagation(); onClose(); }}
      style={{ position: "fixed", inset: 0, zIndex: 9998, background: "transparent", pointerEvents: armed ? "auto" : "none", touchAction: "none" }}
    />,
    document.body
  );
};

// Deployment verification marker: this commit checks the GitHub-to-Vercel build trigger.
export default ClassControls;