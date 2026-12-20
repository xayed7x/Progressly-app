/**
 * THE single source of truth for challenge day numbers and completion.
 * Used by the dashboard, settings, analytics, end-of-day review and the AI
 * coach context - never compute a day number anywhere else.
 */
import { addDays, diffDays } from '@/lib/time';

export interface ChallengeLike {
  start_date: string;
  end_date: string;
  duration_days: number;
  status: 'active' | 'completed' | 'abandoned';
}

/** Last calendar day of a challenge: day `duration_days` falls on this date. */
export function challengeEndDate(startDate: string, durationDays: number): string {
  return addDays(startDate, Math.max(durationDays, 1) - 1);
}

/**
 * 1-based day number of `date` within the challenge, clamped to
 * [1, duration_days]. Dates before the start are day 1; dates after the end
 * stay at the final day (never "day 104 of 100").
 */
export function challengeDayNumber(
  challenge: Pick<ChallengeLike, 'start_date' | 'duration_days'>,
  date: string
): number {
  const raw = diffDays(challenge.start_date, date) + 1;
  return Math.min(Math.max(raw, 1), Math.max(challenge.duration_days, 1));
}

/** True once the user's `today` is strictly after the challenge's last day. */
export function isChallengePastEnd(
  challenge: Pick<ChallengeLike, 'end_date'>,
  today: string
): boolean {
  return today > challenge.end_date;
}

/** An active challenge whose time is up should be flipped to "completed". */
export function shouldAutoComplete(
  challenge: Pick<ChallengeLike, 'end_date' | 'status'>,
  today: string
): boolean {
  return challenge.status === 'active' && isChallengePastEnd(challenge, today);
}

export interface ChallengeProgress {
  dayNumber: number;
  totalDays: number;
  /** Days left after today (0 on the last day). */
  daysRemaining: number;
  /** 0-100, based on the capped day number. */
  percentComplete: number;
  isComplete: boolean;
}

/** Everything the UI needs about "where am I in this challenge". */
export function getChallengeProgress(
  challenge: Pick<ChallengeLike, 'start_date' | 'end_date' | 'duration_days' | 'status'>,
  today: string
): ChallengeProgress {
  const totalDays = Math.max(challenge.duration_days, 1);
  const dayNumber = challengeDayNumber(challenge, today);
  const isComplete = challenge.status === 'completed' || isChallengePastEnd(challenge, today);
  return {
    dayNumber: isComplete ? totalDays : dayNumber,
    totalDays,
    daysRemaining: isComplete ? 0 : totalDays - dayNumber,
    percentComplete: Math.round(((isComplete ? totalDays : dayNumber) / totalDays) * 100),
    isComplete,
  };
}
