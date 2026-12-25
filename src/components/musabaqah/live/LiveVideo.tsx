/*
  src/components/musabaqah/live/LiveVideo.tsx
  Video for the unified live room. Uses the same edge function as before
  (musabaqah-livekit-token): the judge and the contestant on stage may publish,
  everyone else (spectators, waiting contestants) only watches and listens.
  A contestant the judge has allowed to speak publishes the microphone only.
  The token is requested again whenever the viewer's right changes (called to the stage, mic
  allowed or muted), and the room reconnects with it.
*/
import { useEffect, useState } from "react";
import { LiveKitRoom, RoomAudioRenderer, VideoTrack, useLocalParticipant, useRemoteParticipants } from "@livekit/components-react";
import { createLocalVideoTrack, Track, type LocalVideoTrack } from "livekit-client";
import { Camera, CameraOff, Hourglass, Loader2, Mic, MicOff } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

// Android browsers swap width/height when the phone is upright. Asking for 640x480 there gives the
// full upright picture (head and chest) instead of a cropped, zoomed-in one.
const isAndroid = typeof navigator !== "undefined" && /Android/i.test(navigator.userAgent);

const LK_OPTIONS = {
  dynacast: true,
  disconnectOnPageLeave: false,
  adaptiveStream: true,
  // Mic stays open while muted so unmuting is instant; DTX off so the first syllable is not clipped.
  publishDefaults: { dtx: false, red: true, stopMicTrackOnMute: false },
  videoCaptureDefaults: { resolution: { width: isAndroid ? 640 : 480, height: isAndroid ? 480 : 640, frameRate: 24 }, facingMode: "user" as const },
};

function metaOf(p: any) {
  try { return p?.metadata ? JSON.parse(p.metadata) : {}; } catch { return {}; }
}

function Tile({ participant, label, preview, highlight, small }: { participant: any; label: string; preview?: LocalVideoTrack | null; highlight?: boolean; small?: boolean }) {
  const camPub = participant?.getTrackPublication?.(Track.Source.Camera);
  return (
    <div className="musabaqah-live-video-tile relative flex h-full w-full items-center justify-center overflow-hidden bg-black"
      style={{ outline: highlight && !small ? "2px solid #c9a84c" : "none", outlineOffset: -2 }}>
      {preview ? (
        <video autoPlay playsInline muted ref={el => { if (el) preview.attach(el); }} className="h-full w-full object-cover" style={{ transform: "scaleX(-1)" }} />
      ) : camPub?.track && !camPub.isMuted ? (
        <VideoTrack trackRef={{ participant, source: Track.Source.Camera, publication: camPub } as any}
          mirror={true}
          style={{ width: "100%", height: "100%", objectFit: "cover", objectPosition: "center center", background: "#000" }} />
      ) : (
        <span className={small ? "text-[9px] text-white/35" : "text-xs text-white/35"}>Camera off</span>
      )}
      <span className={`absolute rounded-full bg-black/55 text-white ${small ? "bottom-1 left-1 px-1.5 py-px text-[9px]" : "left-2 top-2 px-2 py-0.5 text-[11px]"}`}>{label}</span>
    </div>
  );
}

export type PublishGrant = "full" | "mic" | "none";

type StageProps = {
  grant: PublishGrant; onStageUserId?: string | null;
  /** The viewer is a contestant who has asked to speak and is waiting. */
  micWaiting?: boolean;
  /** Tapping the mic without permission. */
  onAskMic?: () => void;
};

function Stage({ grant, onStageUserId, micWaiting, onAskMic }: StageProps) {
  const canPublish = grant === "full";
  const canSpeak = grant !== "none";
  const { localParticipant, isMicrophoneEnabled, isCameraEnabled } = useLocalParticipant();
  const remotes = useRemoteParticipants();
  const [preview, setPreview] = useState<LocalVideoTrack | null>(null);
  // What the person just tapped, shown at once while the device catches up.
  const [camIntent, setCamIntent] = useState<boolean | null>(null);
  const [micIntent, setMicIntent] = useState<boolean | null>(null);
  const [mediaError, setMediaError] = useState("");
  const camOn = camIntent ?? isCameraEnabled;
  const micOn = micIntent ?? isMicrophoneEnabled;

  const toggleCamera = async () => {
    if (camIntent !== null) return;
    const enable = !isCameraEnabled;
    setCamIntent(enable);
    setMediaError("");
    let track: LocalVideoTrack | null = null;
    try {
      if (enable && !localParticipant.getTrackPublication(Track.Source.Camera)) {
        // Show the camera as soon as it opens; sending it to the room continues behind.
        track = await createLocalVideoTrack({ resolution: { width: 320, height: 240, frameRate: 15 }, facingMode: "user" });
        setPreview(track);
        await localParticipant.publishTrack(track, { source: Track.Source.Camera });
      } else {
        await localParticipant.setCameraEnabled(enable);
      }
    } catch {
      track?.stop();
      setMediaError("Camera could not open. Check browser permission and try again.");
    } finally {
      setPreview(null);
      setCamIntent(null);
    }
  };

  const toggleMic = async () => {
    if (micIntent !== null) return;
    const enable = !isMicrophoneEnabled;
    setMicIntent(enable);
    setMediaError("");
    try { await localParticipant.setMicrophoneEnabled(enable); }
    catch { setMediaError("Microphone could not open. Check browser permission and try again."); }
    finally { setMicIntent(null); }
  };

  const localMeta = metaOf(localParticipant);
  const tiles = [
    ...(canPublish ? [{ id: "me", p: localParticipant, label: "You", judge: localMeta.role === "judge", stage: !!onStageUserId && localMeta.user_id === onStageUserId }] : []),
    ...remotes.map((p: any) => {
      const m = metaOf(p);
      return { id: p.sid, p, label: p.name || (m.role === "judge" ? "Judge" : "Contestant"), judge: m.role === "judge", stage: !!onStageUserId && m.user_id === onStageUserId };
    }),
  ].filter(t => t.judge || t.stage);

  // Two people: the contestant on stage fills the frame and the judge sits in a small tile inside it.
  // Tap the small tile to swap them.
  const [swapped, setSwapped] = useState(false);
  const stageTile = tiles.find(t => t.stage) || tiles[0];
  const otherTile = tiles.find(t => t !== stageTile);
  const big = tiles.length > 1 ? (swapped ? otherTile : stageTile) : tiles[0];
  const small = tiles.length > 1 ? (swapped ? stageTile : otherTile) : null;

  return (
    <div className="relative z-[35] h-full w-full bg-black">
      {!big ? (
        <div className="flex h-full items-center justify-center text-xs text-white/35">Waiting for video…</div>
      ) : (
        <Tile key={big.id} participant={big.p} label={big.label} preview={big.p === localParticipant ? preview : null} highlight={big.stage} />
      )}
      {small && (
        <button type="button" aria-label="Switch video tiles" onClick={() => setSwapped(v => !v)}
          className="absolute bottom-2 right-2 h-28 w-20 overflow-hidden rounded-xl border-2 border-white/70 shadow-lg shadow-black/50 active:scale-95"
          style={{ padding: 0 }}>
          <Tile key={small.id} participant={small.p} label={small.label} preview={small.p === localParticipant ? preview : null} highlight={small.stage} small />
        </button>
      )}
      {mediaError && <p role="alert" className="absolute left-2 right-2 top-12 z-[90] rounded-lg bg-black/80 px-2 py-1 text-center text-[11px] text-red-300">{mediaError}</p>}
      <div className="absolute right-2 top-2 z-[90] flex gap-1.5">
        <button type="button" aria-label={canSpeak ? "Microphone" : micWaiting ? "Waiting to be allowed to speak" : "Ask to speak"}
          onClick={() => { if (canSpeak) void toggleMic(); else onAskMic?.(); }}
          className={`flex h-8 w-8 items-center justify-center rounded-full text-white transition-colors ${micWaiting && !canSpeak ? "bg-amber-600" : canSpeak && micOn ? "bg-emerald-600" : "bg-red-600"}`}>
          {micWaiting && !canSpeak ? <Hourglass size={15} /> : canSpeak && micOn ? <Mic size={15} /> : <MicOff size={15} />}
        </button>
        <button type="button" aria-label={canPublish ? camIntent !== null ? "Opening camera" : "Camera" : "Camera unavailable to viewers"}
          disabled={!canPublish || camIntent !== null} onClick={() => { void toggleCamera(); }}
          className={`flex h-8 w-8 items-center justify-center rounded-full transition-colors ${!canPublish ? "bg-red-700 text-white cursor-not-allowed" : camOn ? "bg-emerald-600 text-white" : "bg-red-600 text-white"}`}>
          {canPublish && camOn ? <Camera size={15} /> : <CameraOff size={15} />}
        </button>
      </div>
    </div>
  );
}

export default function LiveVideo({ roomCode, grant, onStageUserId, micWaiting, onAskMic }: StageProps & { roomCode: string }) {
  const [conn, setConn] = useState<{ token: string; url: string; grant: PublishGrant } | null>(null);
  const [error, setError] = useState("");

  // A new token whenever the right changes (the server decides it from the database).
  useEffect(() => {
    let cancelled = false;
    setError("");
    (async () => {
      try {
        const { data, error: err } = await supabase.functions.invoke("musabaqah-livekit-token", { body: { room_code: roomCode } });
        if (err) throw new Error(err.message);
        if (data?.error) throw new Error(data.error);
        if (!data?.token || !data?.url) throw new Error("No token returned");
        if (!cancelled) setConn({ token: data.token, url: data.url, grant });
      } catch (e: any) {
        if (!cancelled) setError(e?.message || "Video could not connect");
      }
    })();
    return () => { cancelled = true; };
  }, [roomCode, grant]);

  if (error) return <div className="flex h-full items-center justify-center bg-black px-4 text-center text-xs text-red-300">Video unavailable: {error}</div>;
  if (!conn) return <div className="flex h-full items-center justify-center bg-black"><Loader2 className="animate-spin text-[#c9a84c]" size={22} /></div>;

  return (
    // key: a connected room ignores a new token, so reconnect to apply the new right.
    // A contestant who has just been allowed to speak joins with the mic already on.
    <LiveKitRoom key={conn.token} serverUrl={conn.url} token={conn.token} connect audio={conn.grant === "mic"} video={false} options={LK_OPTIONS}
      onMediaDeviceFailure={() => setError("Camera or microphone is blocked — allow access in your browser settings.")}>
      <RoomAudioRenderer />
      <Stage grant={grant} onStageUserId={onStageUserId} micWaiting={micWaiting} onAskMic={onAskMic} />
    </LiveKitRoom>
  );
}
