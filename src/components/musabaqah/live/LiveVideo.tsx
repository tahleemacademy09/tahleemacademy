/*
  src/components/musabaqah/live/LiveVideo.tsx
  Video for the unified live room. Uses the same edge function as before
  (musabaqah-livekit-token): the judge and the contestant on stage may publish,
  everyone else (spectators, waiting contestants) only watches and listens.
  The token is requested again whenever the viewer's publish right changes
  (for example when a contestant is called to the stage).
*/
import { useEffect, useState } from "react";
import { LiveKitRoom, RoomAudioRenderer, VideoTrack, useLocalParticipant, useRemoteParticipants } from "@livekit/components-react";
import { Track } from "livekit-client";
import { Camera, CameraOff, Loader2, Mic, MicOff } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";

const LK_OPTIONS = {
  dynacast: true,
  adaptiveStream: true,
  publishDefaults: { dtx: true, red: true },
  videoCaptureDefaults: { resolution: { width: 480, height: 640, frameRate: 24 }, facingMode: "user" as const },
};

function metaOf(p: any) {
  try { return p?.metadata ? JSON.parse(p.metadata) : {}; } catch { return {}; }
}

function Tile({ participant, label, mirror, highlight }: { participant: any; label: string; mirror: boolean; highlight?: boolean }) {
  const camPub = participant?.getTrackPublication?.(Track.Source.Camera);
  return (
    <div className="relative flex h-full w-full items-center justify-center overflow-hidden bg-black"
      style={{ outline: highlight ? "2px solid #c9a84c" : "none", outlineOffset: -2 }}>
      {camPub?.track ? (
        <VideoTrack trackRef={{ participant, source: Track.Source.Camera, publication: camPub } as any}
          style={{ width: "100%", height: "100%", objectFit: "contain", background: "#000", transform: mirror ? "scaleX(-1)" : "none" }} />
      ) : (
        <span className="text-xs text-white/35">Camera off</span>
      )}
      <span className="absolute bottom-1.5 left-2 rounded-full bg-black/55 px-2 py-0.5 text-[11px] text-white">{label}</span>
    </div>
  );
}

function Stage({ canPublish, onStageUserId }: { canPublish: boolean; onStageUserId?: string | null }) {
  const { localParticipant, isMicrophoneEnabled, isCameraEnabled } = useLocalParticipant();
  const remotes = useRemoteParticipants();

  const localMeta = metaOf(localParticipant);
  const tiles = [
    ...(canPublish ? [{ id: "me", p: localParticipant, label: "You", mirror: true, judge: localMeta.role === "judge", stage: !!onStageUserId && localMeta.user_id === onStageUserId }] : []),
    ...remotes.map((p: any) => {
      const m = metaOf(p);
      return { id: p.sid, p, label: p.name || (m.role === "judge" ? "Judge" : "Contestant"), mirror: false, judge: m.role === "judge", stage: !!onStageUserId && m.user_id === onStageUserId };
    }),
  ].filter(t => t.judge || t.stage);

  return (
    <div className="relative h-full w-full bg-black">
      {tiles.length === 0 ? (
        <div className="flex h-full items-center justify-center text-xs text-white/35">Waiting for video…</div>
      ) : (
        <div className={`grid h-full w-full ${tiles.length > 1 ? "grid-cols-2" : "grid-cols-1"} gap-px`}>
          {tiles.map(t => <Tile key={t.id} participant={t.p} label={t.label} mirror={t.mirror} highlight={t.stage} />)}
        </div>
      )}
      {canPublish && (
        <div className="absolute right-2 top-2 flex gap-1.5">
          <button type="button" aria-label="Microphone" onClick={() => localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled)}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white">
            {isMicrophoneEnabled ? <Mic size={15} /> : <MicOff size={15} color="#f87171" />}
          </button>
          <button type="button" aria-label="Camera" onClick={() => localParticipant.setCameraEnabled(!isCameraEnabled)}
            className="flex h-8 w-8 items-center justify-center rounded-full bg-black/60 text-white">
            {isCameraEnabled ? <Camera size={15} /> : <CameraOff size={15} color="#f87171" />}
          </button>
        </div>
      )}
    </div>
  );
}

export default function LiveVideo({ roomCode, canPublish, onStageUserId }: { roomCode: string; canPublish: boolean; onStageUserId?: string | null }) {
  const [conn, setConn] = useState<{ token: string; url: string } | null>(null);
  const [error, setError] = useState("");

  // A new token whenever the publish right changes (the server decides it from who is on stage).
  useEffect(() => {
    let cancelled = false;
    setError("");
    (async () => {
      try {
        const { data, error: err } = await supabase.functions.invoke("musabaqah-livekit-token", { body: { room_code: roomCode } });
        if (err) throw new Error(err.message);
        if (data?.error) throw new Error(data.error);
        if (!data?.token || !data?.url) throw new Error("No token returned");
        if (!cancelled) setConn({ token: data.token, url: data.url });
      } catch (e: any) {
        if (!cancelled) setError(e?.message || "Video could not connect");
      }
    })();
    return () => { cancelled = true; };
  }, [roomCode, canPublish]);

  if (error) return <div className="flex h-full items-center justify-center bg-black px-4 text-center text-xs text-red-300">Video unavailable: {error}</div>;
  if (!conn) return <div className="flex h-full items-center justify-center bg-black"><Loader2 className="animate-spin text-[#c9a84c]" size={22} /></div>;

  return (
    <LiveKitRoom serverUrl={conn.url} token={conn.token} connect audio={canPublish} video={canPublish} options={LK_OPTIONS}
      onMediaDeviceFailure={() => setError("Camera or microphone is blocked — allow access in your browser settings.")}>
      <RoomAudioRenderer />
      <Stage canPublish={canPublish} onStageUserId={onStageUserId} />
    </LiveKitRoom>
  );
}
