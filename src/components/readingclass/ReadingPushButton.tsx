// "Turn on reminders" for Ramadan students, who usually have no Tahleem account.
import { useEffect, useState } from "react";
import { Bell, BellRing } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { ensureServiceWorker, fetchVapidPublicKey, urlBase64ToUint8Array } from "@/lib/push-notifications";

const supported = () => "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
const b64url = (b: ArrayBuffer) =>
  btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");

async function save(cohortId: string, code: string): Promise<boolean> {
  const reg = await ensureServiceWorker();
  if (!reg) return false;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    const key = await fetchVapidPublicKey();
    if (!key) return false;
    sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) });
  }
  const p256dh = sub.getKey("p256dh"), auth = sub.getKey("auth");
  if (!p256dh || !auth) return false;
  const { data, error } = await (supabase as any).rpc("reading_push_subscribe", {
    p_cohort_id: cohortId, p_code: code, p_endpoint: sub.endpoint, p_p256dh: b64url(p256dh), p_auth: b64url(auth),
  });
  return !error && data === true;
}

/** Stop this device receiving a student's alerts (sign out on a shared phone). */
export async function removeReadingPush(cohortId: string, code: string): Promise<void> {
  try {
    if (!supported()) return;
    const sub = await (await navigator.serviceWorker.getRegistration("/"))?.pushManager.getSubscription();
    if (!sub) return;
    await (supabase as any).rpc("reading_push_subscribe", {
      p_cohort_id: cohortId, p_code: code, p_endpoint: sub.endpoint, p_p256dh: "", p_auth: "", p_remove: true,
    });
  } catch { /* best effort */ }
}

const LATER = "reading-push-later";
const ON_EVENT = "reading-push-on"; // keeps the pop-up and the inline button in step
const askedRecently = () => { try { return Date.now() - Number(localStorage.getItem(LATER) || 0) < 20 * 60 * 60 * 1000; } catch { return false; } };

/** `popup` renders the on-arrival prompt instead of the inline button. */
export default function ReadingPushButton({ cohortId, code, ar, popup = false, compact = false }: { cohortId: string; code: string; ar: boolean; popup?: boolean; compact?: boolean }) {
  const [on, setOn] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  // Browsers only allow the permission prompt after a tap, so we ask with our own pop-up first.
  const [open, setOpen] = useState(() => popup && !askedRecently() && (!supported() || Notification.permission !== "granted"));
  const later = () => { try { localStorage.setItem(LATER, String(Date.now())); } catch { /* storage unavailable */ } setOpen(false); };

  useEffect(() => {
    const done = () => { setOn(true); setOpen(false); };
    window.addEventListener(ON_EVENT, done);
    return () => window.removeEventListener(ON_EVENT, done);
  }, []);

  useEffect(() => {
    if (supported() && Notification.permission === "granted") void save(cohortId, code).then(setOn).catch(() => {});
  }, [cohortId, code]);

  if (on) return popup || compact ? null : <p className="flex items-center justify-center gap-1.5 text-xs font-semibold text-emerald-900"><BellRing size={14} /> {ar ? "التذكيرات مفعّلة" : "Reminders are on"}</p>;

  const enable = async () => {
    setNote("");
    if (!supported()) {
      setNote(ar ? "افتح الصفحة في المتصفح (في آيفون: أضفها إلى الشاشة الرئيسية أولًا)." : "Open this page in your browser (on iPhone, add it to your Home Screen first).");
      return;
    }
    setBusy(true);
    try {
      if ((await Notification.requestPermission()) !== "granted") {
        setNote(ar ? "اسمح بالإشعارات من إعدادات المتصفح." : "Allow notifications in your browser settings.");
      } else if (await save(cohortId, code)) window.dispatchEvent(new Event(ON_EVENT));
      else setNote(ar ? "تعذّر التفعيل، حاول مرة أخرى." : "Couldn't turn reminders on. Please try again.");
    } catch {
      setNote(ar ? "تعذّر التفعيل، حاول مرة أخرى." : "Couldn't turn reminders on. Please try again.");
    }
    setBusy(false);
  };

  if (popup) {
    if (!open) return null;
    const canAsk = supported();
    return (
      <div role="dialog" aria-modal="true" aria-labelledby="reading-push-title" dir={ar ? "rtl" : "ltr"}
        className="fixed inset-0 z-[200] flex items-end justify-center bg-black/50 p-3 sm:items-center">
        <div className="w-full max-w-sm space-y-3 rounded-3xl bg-[#FFFDF7] p-5 text-center shadow-xl">
          <BellRing size={34} className="mx-auto text-emerald-900" />
          <h2 id="reading-push-title" className="text-lg font-black text-emerald-950">{ar ? "لا تفوّت دروسك" : "Don't miss your class"}</h2>
          <p className="text-sm text-gray-600">
            {canAsk
              ? (ar ? "فعّل الإشعارات لتصلك رسالة التأكيد والتذكير اليومي ورسائل المحادثة." : "Turn on notifications to get your confirmation, daily reminders and chat messages.")
              : (ar ? "لتصلك الإشعارات افتح هذه الصفحة في المتصفح (في آيفون: أضفها إلى الشاشة الرئيسية ثم افتحها من هناك)." : "To get notifications, open this page in your browser (on iPhone, add it to your Home Screen and open it from there).")}
          </p>
          {canAsk && Notification.permission !== "denied" && (
            <button type="button" onClick={() => void enable()} disabled={busy}
              className="flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-900 px-4 text-sm font-bold text-[#FFF8E7] disabled:opacity-60">
              <Bell size={16} /> {ar ? "تفعيل الإشعارات" : "Allow notifications"}
            </button>
          )}
          {canAsk && Notification.permission === "denied" && (
            <p className="rounded-xl bg-amber-50 p-3 text-xs font-medium text-amber-900">
              {ar ? "لقد حظرت الإشعارات سابقًا. افتح إعدادات الموقع في المتصفح، وغيّر الإشعارات إلى سماح، ثم أعد تحميل الصفحة." : "Notifications are currently blocked. Open this website's browser permissions, change Notifications to Allow, then reload this page."}
            </p>
          )}
          {note && <p role="alert" className="text-xs text-rose-700">{note}</p>}
          <button type="button" onClick={later} className="min-h-11 w-full text-sm font-semibold text-gray-500 underline">
            {canAsk ? (ar ? "لاحقًا" : "Later") : (ar ? "حسنًا" : "Got it")}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="text-center">
      <button type="button" onClick={() => void enable()} disabled={busy}
        className="flex min-h-11 w-full items-center justify-center gap-2 rounded-2xl border border-emerald-900 px-4 text-sm font-bold text-emerald-900 disabled:opacity-60">
        <Bell size={16} /> {ar ? "فعّل التذكيرات اليومية" : "Turn on daily reminders"}
      </button>
      {note && <p role="alert" className="mt-1 text-xs text-rose-700">{note}</p>}
    </div>
  );
}
