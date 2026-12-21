/** Plans the time-based notifications (evening reminder, forgotten timer) from cron_push_candidates() rows. */
import { DEFAULT_PREFS, localParts, shouldSendEvening, shouldSendForgotten, type PushType } from './rules';
import { eveningMessage, forgottenTimerMessage, type PushPayload } from './messages';
import { groupTargets, type TargetRow, type UserTarget } from './dispatch';

export interface CronRow extends TargetRow {
  studied: number | null;
  target: number | null;
  timer_subject: string | null;
  timer_start: string | null;
  /** Already sent today's evening reminder (log ref = local date). */
  evening_sent: boolean | null;
  /** Already nudged about THIS timer (log ref = its start second). */
  forgotten_sent: boolean | null;
}

export interface PlannedPush {
  target: UserTarget;
  type: PushType;
  ref: string;
  payload: PushPayload;
}

export function planCron(rows: CronRow[], now: Date): PlannedPush[] {
  const firstByUser = new Map<string, CronRow>();
  for (const r of rows) if (!firstByUser.has(r.uid)) firstByUser.set(r.uid, r);

  const plans: PlannedPush[] = [];
  for (const target of groupTargets(rows, DEFAULT_PREFS)) {
    const row = firstByUser.get(target.userId)!;
    let sent = target.sentToday; // planned sends count against the daily cap too
    const add = (type: PushType, ref: string, payload: PushPayload) => {
      plans.push({ target: { ...target, sentToday: sent }, type, ref, payload });
      sent++;
    };

    // A forgotten timer is more urgent than an evening nudge, so it goes first.
    const start = row.timer_start ? new Date(row.timer_start) : null;
    if (start && !row.forgotten_sent && shouldSendForgotten(start, now)) {
      add('forgotten_timer', String(Math.floor(start.getTime() / 1000)), forgottenTimerMessage(now.getTime() - start.getTime()));
    }
    if (
      !row.evening_sent &&
      shouldSendEvening({
        now,
        timeZone: target.timeZone,
        eveningTime: target.prefs.evening_time,
        studiedMinutes: row.studied ?? 0,
        targetMinutes: row.target ?? 0,
      })
    ) {
      add('evening_reminder', localDate(now, target.timeZone), eveningMessage(row.studied ?? 0, row.target ?? 0));
    }
  }
  return plans;
}

function localDate(now: Date, tz: string): string {
  return localParts(now, tz).dateKey;
}
