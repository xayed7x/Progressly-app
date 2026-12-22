import { describe, expect, it } from 'vitest';
import { buildShareLinks, parseInviteInput, safeNextPath, toBuddySummary } from '@/lib/buddies';
import { hoursToMinutes, isStudyCategory, normalizeSubjects, studiedMinutes } from '@/lib/study';
import { activityMatchesCommitment, computeDayProgress } from '@/lib/challenge/commitments';
import { quickSetupSchema, studyPlanCommitment } from '@/server/study';

describe('toBuddySummary (what the browser may receive)', () => {
  it('drops every field that is not on the allow-list', () => {
    const out = toBuddySummary({
      buddy_id: 'b',
      display_name: 'Bilal',
      studied_minutes: 90.4,
      target_minutes: 600,
      is_live: true,
      live_subject: 'Physics',
      live_since: '2026-03-10T09:00:00Z',
      subjects_today: ['Physics'],
      room_ids: [],
      activity_name: 'SECRET',
      notes: 'SECRET',
      why_statement: 'SECRET',
      email: 'x@y.z',
    });
    expect(JSON.stringify(out)).not.toContain('SECRET');
    expect(Object.keys(out).sort()).toEqual(
      ['buddy_id', 'display_name', 'is_live', 'live_since', 'live_subject', 'room_ids', 'studied_minutes', 'subjects_today', 'target_minutes'].sort()
    );
    expect(out.studied_minutes).toBe(90);
  });

  it('never leaks a subject or start time when the buddy is not live', () => {
    const out = toBuddySummary({ buddy_id: 'b', is_live: false, live_subject: 'Physics', live_since: '2026-03-10T09:00:00Z' });
    expect(out.live_subject).toBeNull();
    expect(out.live_since).toBeNull();
    expect(out.display_name).toBe('Buddy');
  });
});

describe('invite input', () => {
  it('accepts codes and pasted links, rejects junk', () => {
    expect(parseInviteInput('abc 234')).toBe('ABC234');
    expect(parseInviteInput('https://progressly.app/invite/ABC234?d=3')).toBe('ABC234');
    expect(parseInviteInput('ABC23')).toBeNull();
    expect(parseInviteInput('ABC23!')).toBeNull();
    expect(parseInviteInput('')).toBeNull();
  });
  it('builds WhatsApp and Facebook links that carry the invite URL', () => {
    const l = buildShareLinks('https://x.app/invite/ABC234', 12, '6h 30m');
    expect(l.whatsapp.startsWith('https://wa.me/?text=')).toBe(true);
    expect(decodeURIComponent(l.whatsapp)).toContain('Day 12 - 6h 30m studied');
    expect(l.facebook).toContain(encodeURIComponent('https://x.app/invite/ABC234'));
  });
});

describe('post-login redirect', () => {
  it('only allows invite pages (no open redirect)', () => {
    expect(safeNextPath(encodeURIComponent('/invite/ABC234'))).toBe('/invite/ABC234');
    expect(safeNextPath('https://evil.example')).toBeNull();
    expect(safeNextPath('//evil.example')).toBeNull();
    expect(safeNextPath('/dashboard')).toBeNull();
    expect(safeNextPath('/invite/ABC234/../../x')).toBeNull();
    expect(safeNextPath(undefined)).toBeNull();
  });
});

describe('study subjects', () => {
  it('counts only subjects (and legacy Study) as studied time', () => {
    const acts = [
      { start_time: '09:00', end_time: '10:00', category: { name: 'Physics' } },
      { start_time: '10:00', end_time: '10:30', category: { name: 'study' } },
      { start_time: '11:00', end_time: '12:00', category: { name: 'Leisure & Hobbies' } },
    ];
    expect(studiedMinutes(acts, ['Physics'])).toBe(90);
    expect(studiedMinutes(acts)).toBe(30);
    expect(isStudyCategory('PHYSICS', ['physics'])).toBe(true);
    expect(isStudyCategory('Sleep', ['Physics'])).toBe(false);
  });
  it('normalizes subjects and hours', () => {
    expect(normalizeSubjects([' Physics ', 'physics', '', 'Bangla  1st'])).toEqual(['Physics', 'Bangla 1st']);
    expect(hoursToMinutes(6.5)).toBe(390);
    expect(hoursToMinutes(99)).toBe(1440);
    expect(hoursToMinutes(NaN)).toBe(0);
  });
});

describe('the default study plan', () => {
  it('a single "Study" commitment is satisfied by any subject', () => {
    const c = studyPlanCommitment(2, ['Physics', 'Chemistry']);
    const acts = [
      { start_time: '09:00', end_time: '10:00', category_id: 1, category_name: 'Physics' },
      { start_time: '10:00', end_time: '11:00', category_id: 2, category_name: 'Chemistry' },
      { start_time: '12:00', end_time: '15:00', category_id: 3, category_name: 'Leisure' },
    ];
    expect(activityMatchesCommitment(acts[0], c)).toBe(true);
    expect(activityMatchesCommitment(acts[2], c)).toBe(false);
    expect(computeDayProgress([c], acts, '2026-03-10').overallPct).toBe(100);
  });
  it('validates the quick setup', () => {
    expect(quickSetupSchema.safeParse({ daily_hours: 10, subjects: ['Physics'] }).success).toBe(true);
    expect(quickSetupSchema.safeParse({ daily_hours: 0, subjects: ['Physics'] }).success).toBe(false);
    expect(quickSetupSchema.safeParse({ daily_hours: 3, subjects: [] }).success).toBe(false);
    expect(quickSetupSchema.safeParse({ daily_hours: 3, subjects: ['x'], exam_date: '2026-13-40' }).success).toBe(false);
  });
});

import { isReadableName, resolveDisplayName, sortBuddies, liveElapsedMinutes } from '@/lib/buddies';

describe('buddy display names and live rows', () => {
  it('accepts Latin and Bengali, rejects other scripts', () => {
    expect(isReadableName('Zayed')).toBe(true);
    expect(isReadableName('জায়েদ')).toBe(true);
    expect(isReadableName('محمد')).toBe(false);
    expect(isReadableName('  ')).toBe(false);
  });
  it('falls back to the Google first name', () => {
    expect(resolveDisplayName('', 'Zayed Bin Hamid')).toBe('Zayed');
    expect(resolveDisplayName('محمد', 'Zayed Bin')).toBe('Zayed');
    expect(resolveDisplayName('Zed', 'Zayed Bin')).toBe('Zed');
    expect(resolveDisplayName('', 'محمد')).toBeNull();
  });
  it('sorts live first then by minutes incl. running time', () => {
    const now = Date.parse('2026-01-01T10:00:00Z');
    const b = (id: string, m: number, live = false) => ({
      buddy_id: id, display_name: id, studied_minutes: m, target_minutes: 60, is_live: live,
      live_subject: live ? 'Physics' : null, live_since: live ? '2026-01-01T09:30:00Z' : null, subjects_today: [], room_ids: [],
    });
    expect(liveElapsedMinutes('2026-01-01T09:30:00Z', now)).toBe(30);
    expect(sortBuddies([b('a', 90), b('b', 10, true), b('c', 50)], now).map((x) => x.buddy_id)).toEqual(['b', 'a', 'c']);
  });
});
