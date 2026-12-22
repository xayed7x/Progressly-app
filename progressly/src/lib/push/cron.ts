/** Plans the time-based notifications (evening reminder, forgotten timer) from cron_push_candidates() rows. */
import {
  DEFAULT_PREFS,
  eveningSkipReason,
  forgottenSkipReason,
  localParts,
  type EveningSkip,
  type ForgottenSkip,
  type PushType,
} from './rules';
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

/** Why one reminder type was (not) planned for one person. Numbers and reasons only, never content. */
export interface CronDecision {
  userId: string;
  timeZone: string;
  localMinutes: number;
  studied: number;
  target: number;
  type: 'evening_reminder' | 'forgotten_timer';
  planned: boolean;
  reason: EveningSkip | ForgottenSkip | 'already_sent' | 'planned';
}

export interface CronPlan {
  plans: PlannedPush[];
  decisions: CronDecision[];
}

export function decideCron(rows: CronRow[], now: Date): CronPlan {
  const firstByUser = new Map<string, CronRow>();
  for (const r of rows) if (!firstByUser.has(r.uid)) firstByUser.set(r.uid, r);

  const plans: PlannedPush[] = [];
  const decisions: CronDecision[] = [];
  for (const target of groupTargets(rows, DEFAULT_PREFS)) {
    const row = firstByUser.get(target.userId)!;
    let sent = target.sentToday; // planned sends count against the daily cap too
    const studied = row.studied ?? 0;
    const goal = row.target ?? 0;
    const note = (type: CronDecision['type'], reason: CronDecision['reason']) =>
      decisions.push({
        userId: target.userId,
        timeZone: target.timeZone,
        localMinutes: localParts(now, target.timeZone).minutes,
        studied,
        target: goal,
        type,
        planned: reason === 'planned',
        reason,
      });
    const add = (type: PushType, ref: string, payload: PushPayload) => {
      plans.push({ target: { ...target, sentToday: sent }, type, ref, payload });
      sent++;
    };

    // A forgotten timer is more urgent than an evening nudge, so it goes first.
    const start = row.timer_start ? new Date(row.timer_start) : null;
    const forgottenSkip = forgottenSkipReason(start, now);
    if (forgottenSkip === null && row.forgotten_sent) {
      note('forgotten_timer', 'already_sent');
    } else if (forgottenSkip === null && start) {
      add('forgotten_timer', String(Math.floor(start.getTime() / 1000)), forgottenTimerMessage(now.getTime() - start.getTime()));
      note('forgotten_timer', 'planned');
    } else {
      note('forgotten_timer', forgottenSkip ?? 'no_timer');
    }

    const eveningSkip = eveningSkipReason({
      now,
      timeZone: target.timeZone,
      eveningTime: target.prefs.evening_time,
      studiedMinutes: studied,
      targetMinutes: goal,
    });
    if (eveningSkip === null && row.evening_sent) {
      note('evening_reminder', 'already_sent');
    } else if (eveningSkip === null) {
      add('evening_reminder', localDate(now, target.timeZone), eveningMessage(studied, goal));
      note('evening_reminder', 'planned');
    } else {
      note('evening_reminder', eveningSkip);
    }
  }
  return { plans, decisions };
}

export function planCron(rows: CronRow[], now: Date): PlannedPush[] {
  return decideCron(rows, now).plans;
}

function localDate(now: Date, tz: string): string {
  return localParts(now, tz).dateKey;
}
