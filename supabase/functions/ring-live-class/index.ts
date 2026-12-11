import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const corsHeaders = {
  "Access-Control-Allow-Origin":  "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret",
};

const APP_BASE_URL = "https://tahleemacademy.vercel.app";

const RING_WINDOW_MINUTES = 2;

const toBase64url = (b64: string) =>
  b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function sendRingPush(
  sub: { endpoint: string; p256dh: string; auth: string },
  payload: object
): Promise<{ ok: boolean; gone?: boolean; error?: string }> {
  const pvt  = Deno.env.get("VAPID_PRIVATE_KEY");
  const pub  = Deno.env.get("VAPID_PUBLIC_KEY");
  const subj = Deno.env.get("VAPID_SUBJECT") ?? "mailto:admin@tahleemacademy.com";
  if (!pvt || !pub) return { ok: false, error: "vapid_not_configured" };

  try {
    const wp: any = await import("https://esm.sh/web-push@3.6.7");
    wp.setVapidDetails(subj, pub, pvt);
    await wp.sendNotification(
      {
        endpoint: sub.endpoint,
        keys: { p256dh: toBase64url(sub.p256dh), auth: toBase64url(sub.auth) },
      },
      JSON.stringify(payload),
      { TTL: 60 * 10 }
    );
    return { ok: true };
  } catch (e: any) {
    if (e.statusCode === 410 || e.statusCode === 404) return { ok: false, gone: true, error: `${e.statusCode}` };
    console.error("[ring-live-class] web push error:", e?.statusCode ?? "", e?.message ?? e);
    return { ok: false, error: e?.message ?? String(e) };
  }
}

type Prefs = { push_enabled: boolean; muted_types: string[] };
const DEFAULT_PREFS: Prefs = { push_enabled: true, muted_types: [] };

async function getPrefs(sb: ReturnType<typeof createClient>, userId: string): Promise<Prefs> {
  const { data } = await sb
    .from("notification_preferences")
    .select("push_enabled, muted_types")
    .eq("user_id", userId)
    .maybeSingle();
  return data ? { ...DEFAULT_PREFS, ...data } : DEFAULT_PREFS;
}

async function logDelivery(
  sb: ReturnType<typeof createClient>,
  opts: { user_id: string; channel: "web_push"; status: "sent" | "failed" | "expired" | "skipped"; error?: string }
): Promise<void> {
  await sb.from("notification_deliveries").insert({
    notification_id: null, user_id: opts.user_id, channel: opts.channel, status: opts.status, error: opts.error ?? null,
  }).then(({ error }) => { if (error) console.warn("[ring-live-class] delivery log failed:", error.message); });
}

async function pushToUser(
  sb: ReturnType<typeof createClient>,
  userId: string,
  notifType: string,
  payload: object
): Promise<void> {
  const prefs = await getPrefs(sb, userId);
  if (prefs.muted_types.includes(notifType)) return;

  if (!prefs.push_enabled) {
    await logDelivery(sb, { user_id: userId, channel: "web_push", status: "skipped", error: "preference" });
    return;
  }

  const { data: subs } = await sb
    .from("push_subscriptions")
    .select("endpoint, p256dh, auth")
    .eq("user_id", userId);

  const validSubs = (subs ?? []).filter(
    (s: any) => s?.endpoint && !s.endpoint.startsWith("native:") && s.p256dh && s.auth
  );
  if (validSubs.length === 0) return;

  let sent = 0, failed = 0, expired = 0;
  for (const sub of validSubs as any[]) {
    const result = await sendRingPush(sub, payload);
    if (result.gone) {
      expired++;
      await sb.from("push_subscriptions").delete().eq("user_id", userId).eq("endpoint", sub.endpoint);
    } else if (result.ok) {
      sent++;
    } else {
      failed++;
    }
  }
  await logDelivery(sb, {
    user_id: userId, channel: "web_push",
    status: sent > 0 ? "sent" : expired > 0 && failed === 0 ? "expired" : "failed",
    error: `sent ${sent}, expired ${expired}, failed ${failed}`,
  });
}

async function notifyAdminsClassStarted(
  sb: ReturnType<typeof createClient>,
  opts: { sessionId: string; subjectTitle: string; teacherName: string; ringTag: string }
): Promise<void> {
  const { data: admins } = await sb.from("user_roles").select("user_id").eq("role", "admin");
  if (!admins?.length) return;

  const title   = `\u{1F4DE} ${opts.subjectTitle} is LIVE now`;
  const message = `${opts.teacherName} has started the class "${opts.subjectTitle}".`;
  const link    = `/admin/live-classes#${opts.ringTag}`;

  for (const admin of admins as any[]) {
    const { error } = await sb.from("notifications").insert({
      user_id: admin.user_id,
      title,
      message,
      type:    "admin_class_ring",
      dedup_key: `class-ring:${opts.sessionId}:admin:${admin.user_id}`,
      link,
      is_read: false,
    });

    if (error) {
      if (error.code !== "23505") console.warn("[ring-live-class] admin bell insert failed:", error.message);
      continue;
    }

    await pushToUser(sb, admin.user_id, "admin_class_ring", {
      type:         "ring",
      title,
      message,
      body:         message,
      class_id:     opts.sessionId,
      class_title:  opts.subjectTitle,
      teacher_name: opts.teacherName,
      url:          link,
      tag:          `admin-ring-${opts.sessionId}`,
      icon:         "/icons/icon-192x192.png",
      badge:        "/icons/icon-96x96.png",
      vibrate:      [800, 400, 800, 400, 800],
      requireInteraction: true,
    });
  }
}

type RingStats = {
  session_id: string;
  total_students: number;
  rung: number;
  web_push: { attempted: number; sent: number; failed: number; expired: number; sample_errors: string[] };
  skipped?: string;
};

async function ringSession(
  sb: ReturnType<typeof createClient>,
  session: { id: string; subject_id: string; host_id?: string | null }
): Promise<RingStats> {
  const { id: session_id, subject_id, host_id } = session;
  const ringTag = `ring:${session_id}`;

  const { data: subject } = await sb
    .from("subjects")
    .select("id, title, title_ar, levels, level, teacher_id")
    .eq("id", subject_id)
    .maybeSingle();

  const subjectTitle = (subject as any)?.title_ar || (subject as any)?.title || "Class";
  const teacherId    = (subject as any)?.teacher_id || host_id;

  const claimTitle   = `\u{1F4DE} Your class "${subjectTitle}" is now live`;
  const claimMessage = `Students are being notified now.`;
  const claimLink    = `/teacher/classes?subject=${subject_id}`;

  const { error: claimErr } = await sb.from("notifications").insert({
    user_id: teacherId,
    title:   claimTitle,
    message: claimMessage,
    type:    "class_ring",
    dedup_key: `class-ring-lock:${session_id}`,
    link:    claimLink,
    is_read: false,
  });

  if (claimErr) {
    if (claimErr.code === "23505") {
      console.log(`[ring-live-class] session ${session_id} already rung \u2014 skipping`);
      return {
        session_id, total_students: 0, rung: 0,
        web_push: { attempted: 0, sent: 0, failed: 0, expired: 0, sample_errors: [] },
        skipped: "already_rung",
      };
    }
    console.warn(`[ring-live-class] claim insert failed for ${session_id}:`, claimErr.message);
    return {
      session_id, total_students: 0, rung: 0,
      web_push: { attempted: 0, sent: 0, failed: 0, expired: 0, sample_errors: [claimErr.message] },
      skipped: "claim_error",
    };
  }

  if (teacherId) {
    await pushToUser(sb, teacherId, "class_ring", {
      type:        "ring",
      title:       claimTitle,
      message:     claimMessage,
      body:        claimMessage,
      class_id:    session_id,
      class_title: subjectTitle,
      url:         claimLink,
      tag:         `teacher-ring-${session_id}`,
      icon:        "/icons/icon-192x192.png",
      badge:       "/icons/icon-96x96.png",
      vibrate:     [400, 200, 400],
      requireInteraction: false,
    });
  }

  const { data: teacherProfile } = await sb
    .from("profiles")
    .select("full_name")
    .eq("user_id", teacherId)
    .maybeSingle();

  const teacherName = (teacherProfile as any)?.full_name || "Your teacher";
  const joinUrl     = `${APP_BASE_URL}/student/live-classes?subject=${subject_id}&autoJoin=true`;
  const ringId      = `ring-${session_id}`;

  await notifyAdminsClassStarted(sb, { sessionId: session_id, subjectTitle, teacherName, ringTag });

  const ringPayload = {
    type:         "ring",
    title:        `\u{1F4DE} ${subjectTitle} \u2014 Starting Now!`,
    message:      `${teacherName} is waiting \u2014 tap to join now!`,
    class_id:     session_id,
    class_title:  subjectTitle,
    teacher_name: teacherName,
    join_url:     joinUrl,
    url:          joinUrl,
    ring_id:      ringId,
    tag:          `ring-${session_id}`,
    icon:         "/icons/icon-192x192.png",
    badge:        "/icons/icon-96x96.png",
    vibrate:      [800, 400, 800, 400, 800, 1500, 800, 400, 800],
    requireInteraction: true,
    actions: [
      { action: "join",    title: "\u{1F4F9} Join Now" },
      { action: "dismiss", title: "Dismiss" },
    ],
  };

  const { data: courses } = await sb
    .from("courses").select("id").eq("subject_id", subject_id);
  const courseIds = (courses || []).map((c: any) => c.id);

  let enrolledIds: string[] = [];
  if (courseIds.length > 0) {
    const { data: enrollments } = await sb
      .from("enrollments").select("user_id").in("course_id", courseIds);
    enrolledIds = (enrollments || []).map((e: any) => e.user_id);
  }

  const { data: privateStudents } = await sb
    .from("private_student_subjects" as any)
    .select("student_id").eq("subject_id", subject_id);
  const privateIds = (privateStudents || []).map((p: any) => p.student_id);

  const rawLevels: string[] =
    Array.isArray((subject as any)?.levels) && (subject as any).levels.length > 0
      ? (subject as any).levels
      : (subject as any)?.level
      ? [(subject as any).level]
      : [];
  const notifyAllLevels = rawLevels.includes("all");

  let levelIds: string[] = [];
  if (notifyAllLevels) {
    const { data: allStudents } = await sb
      .from("profiles").select("user_id").eq("role", "student");
    levelIds = (allStudents || []).map((p: any) => p.user_id);
  } else if (rawLevels.length > 0) {
    const { data: lvlStudents } = await sb
      .from("profiles").select("user_id").in("level", rawLevels).eq("role", "student");
    levelIds = (lvlStudents || []).map((p: any) => p.user_id);
  }

  let allStudentIds = [...new Set([...enrolledIds, ...privateIds, ...levelIds])];

  // Filter the final audience down to real students only, as a hard guarantee
  // (admins/teachers with stray enrollments must not be rung twice).
  if (allStudentIds.length > 0) {
    const { data: roleCheck } = await sb
      .from("profiles")
      .select("user_id, role")
      .in("user_id", allStudentIds);
    const studentOnly = new Set(
      (roleCheck || []).filter((p: any) => p.role === "student").map((p: any) => p.user_id)
    );
    allStudentIds = allStudentIds.filter((id) => studentOnly.has(id) && id !== teacherId);
  }

  if (allStudentIds.length === 0) {
    console.log(`[ring-live-class] no students found for subject ${subject_id}`);
    return {
      session_id, total_students: 0, rung: 0,
      web_push: { attempted: 0, sent: 0, failed: 0, expired: 0, sample_errors: [] },
    };
  }

  const { data: pushSubs } = await sb
    .from("push_subscriptions")
    .select("user_id, endpoint, p256dh, auth")
    .in("user_id", allStudentIds);

  const pushSubMap = new Map<string, any[]>();
  for (const sub of (pushSubs || []) as any[]) {
    const list = pushSubMap.get(sub.user_id) ?? [];
    list.push(sub);
    pushSubMap.set(sub.user_id, list);
  }

  let rung = 0;
  let webPushAttempted = 0;
  let webPushFailed = 0;
  let webPushExpired = 0;
  const failureSamples: string[] = [];

  for (const studentId of allStudentIds) {
    const userPushSubs = pushSubMap.get(studentId) ?? [];
    const prefs = await getPrefs(sb, studentId);

    if (prefs.muted_types.includes("class_ring")) continue;

    const webPushSubs = prefs.push_enabled
      ? userPushSubs.filter((sub: any) => sub?.endpoint && !sub.endpoint.startsWith("native:") && sub.p256dh && sub.auth)
      : [];
    if (!prefs.push_enabled) {
      await logDelivery(sb, { user_id: studentId, channel: "web_push", status: "skipped", error: "preference" });
    }
    for (const pushSub of webPushSubs) {
      webPushAttempted++;
      const result = await sendRingPush(pushSub, ringPayload);
      if (result.gone) {
        webPushExpired++;
        await sb.from("push_subscriptions").delete()
          .eq("user_id", studentId).eq("endpoint", pushSub.endpoint);
      } else if (result.ok) {
        rung++;
      } else {
        webPushFailed++;
        if (failureSamples.length < 5 && result.error) {
          failureSamples.push(result.error);
        }
      }
    }
    if (prefs.push_enabled && webPushSubs.length > 0) {
      await logDelivery(sb, {
        user_id: studentId, channel: "web_push",
        status: webPushFailed === 0 ? "sent" : "failed",
        error: `attempted ${webPushSubs.length}`,
      });
    }

    const { error: notifErr } = await sb.from("notifications").insert({
      user_id: studentId,
      title:   `\u{1F4DE} ${subjectTitle} is LIVE now!`,
      message: `${teacherName} has started the class. Join immediately.`,
      type:    "class_ring",
      dedup_key: `class-ring:${session_id}:${studentId}`,
      link:    `/student/live-classes?subject=${subject_id}&autoJoin=true#${ringTag}`,
      is_read: false,
    });
    if (notifErr && notifErr.code !== "23505") {
      console.warn(`[ring-live-class] student bell insert failed for ${studentId}:`, notifErr.message);
    }
  }

  const stats: RingStats = {
    session_id,
    total_students: allStudentIds.length,
    rung,
    web_push: {
      attempted: webPushAttempted,
      sent: webPushAttempted - webPushFailed - webPushExpired,
      failed: webPushFailed,
      expired: webPushExpired,
      sample_errors: failureSamples,
    },
  };

  if (webPushAttempted > 0 && stats.web_push.sent === 0) {
    console.error(
      `[ring-live-class] \u26A0\uFE0F ALL ${webPushAttempted} web push sends failed for session=${session_id} \u2014 pipeline likely broken, not just offline devices. Sample errors:`,
      failureSamples
    );
  }

  console.log(`[ring-live-class] session=${session_id}`, stats);
  return stats;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });

  // Keep gateway JWT verification enabled and additionally restrict privileged
  // cron execution to the Cloudflare Worker holding the matching secret.
  const expectedCronSecret = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const suppliedCronSecret = req.headers.get("x-cron-secret");
  if (!expectedCronSecret || !suppliedCronSecret || suppliedCronSecret !== expectedCronSecret) {
    return new Response(JSON.stringify({ error: "Unauthorized" }), {
      status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }

  const sb = createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!
  );

  let body: any = {};
  try { body = await req.json(); } catch {}

  try {
    if (body?.session_id && body?.subject_id) {
      const stats = await ringSession(sb, {
        id: body.session_id, subject_id: body.subject_id, host_id: body.host_id,
      });
      return new Response(JSON.stringify({ ok: true, mode: "manual", ...stats }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const now       = new Date();
    const windowEnd = new Date(now.getTime() + RING_WINDOW_MINUTES * 60_000);
    const windowStart = new Date(now.getTime() - RING_WINDOW_MINUTES * 60_000);

    const { data: dueSessions, error: dueErr } = await sb
      .from("live_sessions")
      .select("id, subject_id, host_id, scheduled_at, status")
      .not("scheduled_at", "is", null)
      .gte("scheduled_at", windowStart.toISOString())
      .lte("scheduled_at", windowEnd.toISOString())
      .not("status", "eq", "ended")
      .not("status", "eq", "cancelled");

    if (dueErr) throw dueErr;

    console.log(`[ring-live-class] cron sweep found ${(dueSessions ?? []).length} due session(s)`);

    const results: RingStats[] = [];
    for (const session of (dueSessions ?? []) as any[]) {
      const stats = await ringSession(sb, {
        id: session.id, subject_id: session.subject_id, host_id: session.host_id,
      });
      results.push(stats);
    }

    return new Response(JSON.stringify({ ok: true, mode: "cron", checked: (dueSessions ?? []).length, results }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });

  } catch (err: any) {
    console.error("[ring-live-class] fatal:", err.message);
    return new Response(JSON.stringify({ error: err.message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
