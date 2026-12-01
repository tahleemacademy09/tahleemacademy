// src/hooks/useRevisionAssignedCount.ts
// Number shown on the student's Hifdh nav item / dashboard tile:
// how many of today's Murājaʿah assignments are still waiting to be done.
//
// An assignment counts as "assigned today" when:
//   • it is active and its programme has started,
//   • today is a working day (not one of its days off),
//   • the programme hasn't run out of days,
//   • and there's no completed log (or teacher override) for today yet.
//
// Uses the same date convention as HifdhDailyRevisionPage (todayISO = UTC date)
// so the badge clears at the same moment the page marks the day as done.

import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

const todayISO = () => new Date().toISOString().split("T")[0];

function parseExtra(notes: any): any {
  try { return JSON.parse(notes || "{}"); } catch { return {}; }
}

function daysOffOf(a: any, extra: any): number[] {
  if (Array.isArray(extra?.daysOff)) return extra.daysOff;
  if (Array.isArray(a.days_off)) return a.days_off;
  if (Array.isArray(a.rest_days)) return a.rest_days;
  return a.weekend_off ? [0] : [];
}

/** Working days from start up to (not including) today. */
function workingDaysBeforeToday(start: string, daysOff: number[]): number {
  const cur = new Date(start + "T00:00:00");
  const now = new Date(); now.setHours(0, 0, 0, 0);
  let n = 0;
  while (cur < now) {
    if (!daysOff.includes(cur.getDay())) n++;
    cur.setDate(cur.getDate() + 1);
  }
  return n;
}

export function useRevisionAssignedCount(userId: string | undefined, _refreshKey?: string) {
  const today = todayISO();
  const query = useQuery({
    queryKey: ["revision-assigned-count", userId, today],
    enabled: !!userId,
    staleTime: 15_000,
    refetchInterval: 60_000,
    refetchOnWindowFocus: true,
    queryFn: async () => {
      if (!userId) return 0;
      const [{ data: asgn, error: assignmentsError }, { data: logs, error: logsError }] = await Promise.all([
        (supabase as any).from("hifdh_daily_assignments")
          .select("id, notes, rest_days, weekend_off, program_start_date, starts_on, program_days, program_duration_days")
          .eq("student_id", userId).eq("active", true),
        (supabase as any).from("hifdh_daily_logs")
          .select("assignment_id, completed, session_data")
          .eq("student_id", userId).eq("log_date", today),
      ]);
      if (assignmentsError) throw assignmentsError;
      if (logsError) throw logsError;

      const doneIds = new Set<string>();
      let doneUnlinked = false;
      for (const l of (logs ?? []) as any[]) {
        const done = l.completed || l.session_data?.teacher_override;
        if (!done) continue;
        if (l.assignment_id) doneIds.add(l.assignment_id); else doneUnlinked = true;
      }

      let pending = 0;
      for (const a of (asgn ?? []) as any[]) {
        const extra = parseExtra(a.notes);
        const start: string | undefined = extra.programStart ?? a.program_start ?? a.program_start_date ?? a.starts_on;
        if (!start || start > today) continue;

        const off = daysOffOf(a, extra);
        if (off.includes(new Date(today + "T00:00:00").getDay())) continue;

        const totalDays = extra.programDays ?? a.program_days ?? a.program_duration_days ?? 30;
        if (workingDaysBeforeToday(start, off) >= totalDays) continue;

        if (doneIds.has(a.id) || doneUnlinked) continue;
        pending++;
      }
      return pending;
    },
  });

  // React Query keeps this shared across route changes instead of issuing the
  // same two database reads every time the dashboard path changes.
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === "visible") void query.refetch();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }, [query.refetch]);

  return query.data ?? 0;
}
