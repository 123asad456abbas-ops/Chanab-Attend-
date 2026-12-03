import { DayKey, Holiday, TimetableSlot } from '../types';

export function cn(...classes: (string | boolean | undefined | null)[]): string {
  return classes.filter(Boolean).join(' ');
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function toSafeInviteId(email: string): string {
  const norm = normalizeEmail(email);
  return 'inv_' + norm.replace(/[^a-z0-9]/g, '_').slice(0, 160);
}

export function generateId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${rand}`.replace(/[^a-zA-Z0-9_-]/g, '_');
}

export function makeAttendanceId(date: string, sessionId: string, studentId: string): string {
  return `${date}_${sessionId}_${studentId}`.replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 128);
}

export function sanitizeField(value: string, maxLen: number): string {
  return value.trim().slice(0, maxLen);
}

export function makePrivateConversationId(uidA: string, uidB: string): string {
  const sorted = [uidA, uidB].map((u) => u.replace(/[^a-zA-Z0-9_-]/g, '_')).sort();
  return `dm_${sorted[0]}_${sorted[1]}`.slice(0, 180);
}

export function makeAnnouncementReadId(announcementId: string, teacherUid: string): string {
  const a = announcementId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const t = teacherUid.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `aread_${a}_${t}`.slice(0, 180);
}

export function makeMessageReadId(conversationId: string, userId: string): string {
  const c = conversationId.replace(/[^a-zA-Z0-9_-]/g, '_');
  const u = userId.replace(/[^a-zA-Z0-9_-]/g, '_');
  return `mread_${c}_${u}`.slice(0, 180);
}

export function toMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'number') return ts;
  if (typeof ts === 'object' && ts !== null) {
    const maybe = ts as { seconds?: number; nanoseconds?: number; toMillis?: () => number };
    if (typeof maybe.toMillis === 'function') return maybe.toMillis();
    if (typeof maybe.seconds === 'number') {
      return maybe.seconds * 1000 + Math.floor((maybe.nanoseconds || 0) / 1e6);
    }
  }
  return 0;
}

export function formatRelativeTimestamp(ts: unknown): string {
  const ms = toMillis(ts);
  if (!ms) return 'Just now';
  const d = new Date(ms);
  const now = new Date();
  const sameDay =
    d.getFullYear() === now.getFullYear() &&
    d.getMonth() === now.getMonth() &&
    d.getDate() === now.getDate();
  if (sameDay) {
    return d.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit' });
  }
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
}

const DAY_INDEX_TO_KEY: DayKey[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];

export function getTimeInTimezone(timezone: string = 'Asia/Karachi'): {
  dateStr: string;
  time24: string;
  minutesSinceMidnight: number;
  dayKey: Exclude<DayKey, 'all'>;
  dayIndex: number;
  displayDate: string;
  displayClock: string;
} {
  const now = new Date();
  let tz = timezone;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz }).format(now);
  } catch {
    tz = 'Asia/Karachi';
  }

  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const getPart = (type: string) => parts.find((p) => p.type === type)?.value || '00';
  const year = getPart('year');
  const month = getPart('month');
  const day = getPart('day');
  let hour = parseInt(getPart('hour'), 10);
  if (hour === 24) hour = 0;
  const minute = parseInt(getPart('minute'), 10);
  const hh = String(hour).padStart(2, '0');
  const mm = String(minute).padStart(2, '0');

  const weekdayShort = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    weekday: 'short',
  })
    .format(now)
    .toLowerCase();

  const weekdayMap: Record<string, number> = {
    sun: 0,
    mon: 1,
    tue: 2,
    wed: 3,
    thu: 4,
    fri: 5,
    sat: 6,
  };
  const dayIndex = weekdayMap[weekdayShort] ?? now.getDay();
  const dayKey = DAY_INDEX_TO_KEY[dayIndex] as Exclude<DayKey, 'all'>;

  const displayDate = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    weekday: 'long',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  }).format(now);

  const displayClock = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  }).format(now);

  return {
    dateStr: `${year}-${month}-${day}`,
    time24: `${hh}:${mm}`,
    minutesSinceMidnight: hour * 60 + minute,
    dayKey,
    dayIndex,
    displayDate,
    displayClock,
  };
}

export function timeToMinutes(hhmm: string): number {
  const [h, m] = hhmm.split(':').map((n) => parseInt(n, 10));
  if (Number.isNaN(h) || Number.isNaN(m)) return 0;
  return h * 60 + m;
}

export function formatTime12h(hhmm: string): string {
  const [hRaw, mRaw] = hhmm.split(':').map((n) => parseInt(n, 10));
  if (Number.isNaN(hRaw) || Number.isNaN(mRaw)) return hhmm;
  const period = hRaw >= 12 ? 'PM' : 'AM';
  const h12 = hRaw % 12 === 0 ? 12 : hRaw % 12;
  return `${String(h12).padStart(2, '0')}:${String(mRaw).padStart(2, '0')} ${period}`;
}

export function resolveSlotsForDay(
  slots: TimetableSlot[],
  dayKey: Exclude<DayKey, 'all'>
): TimetableSlot[] {
  const specific = slots.filter((s) => s.dayOfWeek === dayKey);
  const base = specific.length > 0 ? specific : slots.filter((s) => s.dayOfWeek === 'all');
  return [...base].sort((a, b) => a.order - b.order || timeToMinutes(a.startTime) - timeToMinutes(b.startTime));
}

export interface LivePeriodState {
  todaySlots: TimetableSlot[];
  currentSlot: TimetableSlot | null;
  nextSlot: TimetableSlot | null;
  remainingMinutes: number;
  isBreakActive: boolean;
  schoolStatus: 'active' | 'before_hours' | 'after_hours' | 'no_schedule';
}

export function getLivePeriodState(
  slots: TimetableSlot[],
  minutesNow: number,
  dayKey: Exclude<DayKey, 'all'>
): LivePeriodState {
  const todaySlots = resolveSlotsForDay(slots, dayKey);
  if (todaySlots.length === 0) {
    return {
      todaySlots: [],
      currentSlot: null,
      nextSlot: null,
      remainingMinutes: 0,
      isBreakActive: false,
      schoolStatus: 'no_schedule',
    };
  }

  let currentSlot: TimetableSlot | null = null;
  let nextSlot: TimetableSlot | null = null;

  for (let i = 0; i < todaySlots.length; i++) {
    const slot = todaySlots[i];
    const start = timeToMinutes(slot.startTime);
    const end = timeToMinutes(slot.endTime);
    if (minutesNow >= start && minutesNow < end) {
      currentSlot = slot;
      nextSlot = todaySlots[i + 1] || null;
      break;
    }
    if (minutesNow < start && !nextSlot) {
      nextSlot = slot;
    }
  }

  if (currentSlot) {
    const remainingMinutes = Math.max(0, timeToMinutes(currentSlot.endTime) - minutesNow);
    return {
      todaySlots,
      currentSlot,
      nextSlot,
      remainingMinutes,
      isBreakActive: currentSlot.type === 'break' || currentSlot.type === 'lunch',
      schoolStatus: 'active',
    };
  }

  const firstStart = timeToMinutes(todaySlots[0].startTime);
  const lastEnd = timeToMinutes(todaySlots[todaySlots.length - 1].endTime);

  return {
    todaySlots,
    currentSlot: null,
    nextSlot,
    remainingMinutes: nextSlot ? Math.max(0, timeToMinutes(nextSlot.startTime) - minutesNow) : 0,
    isBreakActive: false,
    schoolStatus: minutesNow < firstStart ? 'before_hours' : minutesNow >= lastEnd ? 'after_hours' : 'before_hours',
  };
}

export function getMonthDates(year: number, month1to12: number): string[] {
  const daysInMonth = new Date(year, month1to12, 0).getDate();
  const list: string[] = [];
  for (let d = 1; d <= daysInMonth; d++) {
    list.push(
      `${year}-${String(month1to12).padStart(2, '0')}-${String(d).padStart(2, '0')}`
    );
  }
  return list;
}

export function isDateClosedOrHoliday(
  dateStr: string,
  weeklyClosedDays: number[],
  holidays: Holiday[]
): { closed: boolean; reason?: string; type?: 'holiday' | 'closed' } {
  const activeHoliday = holidays.find(
    (h) => h.status === 'active' && h.date === dateStr
  );
  if (activeHoliday) {
    return { closed: true, reason: activeHoliday.title, type: 'holiday' };
  }

  const [y, m, d] = dateStr.split('-').map((n) => parseInt(n, 10));
  const dayOfWeek = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  if (weeklyClosedDays.includes(dayOfWeek)) {
    const names = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
    return { closed: true, reason: `Weekly Off (${names[dayOfWeek]})`, type: 'closed' };
  }

  return { closed: false };
}

export function getWorkingDaysInMonth(
  year: number,
  month1to12: number,
  weeklyClosedDays: number[],
  holidays: Holiday[],
  maxDateStr?: string
): string[] {
  const dates = getMonthDates(year, month1to12);
  return dates.filter((d) => {
    if (maxDateStr && d > maxDateStr) return false;
    return !isDateClosedOrHoliday(d, weeklyClosedDays, holidays).closed;
  });
}

export const DAY_OPTIONS: { value: DayKey; label: string }[] = [
  { value: 'all', label: 'All School Days' },
  { value: 'mon', label: 'Monday' },
  { value: 'tue', label: 'Tuesday' },
  { value: 'wed', label: 'Wednesday' },
  { value: 'thu', label: 'Thursday' },
  { value: 'fri', label: 'Friday' },
  { value: 'sat', label: 'Saturday' },
  { value: 'sun', label: 'Sunday' },
];

export const WEEKDAY_NUMBERS: { value: number; label: string; short: string }[] = [
  { value: 0, label: 'Sunday', short: 'Sun' },
  { value: 1, label: 'Monday', short: 'Mon' },
  { value: 2, label: 'Tuesday', short: 'Tue' },
  { value: 3, label: 'Wednesday', short: 'Wed' },
  { value: 4, label: 'Thursday', short: 'Thu' },
  { value: 5, label: 'Friday', short: 'Fri' },
  { value: 6, label: 'Saturday', short: 'Sat' },
];

export const COMMON_TIMEZONES = [
  'Asia/Karachi',
  'Asia/Dubai',
  'Asia/Riyadh',
  'Asia/Kolkata',
  'Europe/London',
  'America/New_York',
  'UTC',
];
