import {
  endOfDay,
  endOfMonth,
  endOfWeek,
  format as formatDate,
  startOfDay,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { fromZonedTime, toZonedTime } from 'date-fns-tz';
import { env } from '../config/env';

/**
 * All instants are persisted in UTC. Reporting boundaries and displayed dates
 * are computed in the clinic time zone (default Asia/Kabul, i.e. UTC+04:30).
 */
export const CLINIC_TZ = env.CLINIC_TIMEZONE;

export interface DateRange {
  start: Date;
  end: Date;
}

export function toClinicLocal(instant: Date): Date {
  return toZonedTime(instant, CLINIC_TZ);
}

export function clinicLocalToUtc(wallClock: Date): Date {
  return fromZonedTime(wallClock, CLINIC_TZ);
}

/**
 * Parses a date-only string (yyyy-MM-dd) as clinic-local midnight, or any other
 * value as an absolute instant.
 */
export function parseClinicDate(input: string | Date): Date {
  if (input instanceof Date) return input;
  const dateOnly = /^(\d{4})-(\d{2})-(\d{2})$/.exec(input);
  if (dateOnly) {
    const year = Number(dateOnly[1]);
    const month = Number(dateOnly[2]);
    const day = Number(dateOnly[3]);
    return fromZonedTime(new Date(year, month - 1, day, 0, 0, 0, 0), CLINIC_TZ);
  }
  return new Date(input);
}

export function clinicDayRange(reference: Date = new Date()): DateRange {
  const local = toZonedTime(reference, CLINIC_TZ);
  return {
    start: fromZonedTime(startOfDay(local), CLINIC_TZ),
    end: fromZonedTime(endOfDay(local), CLINIC_TZ),
  };
}

export function clinicRangeFor(reference: Date, unit: 'day' | 'week' | 'month'): DateRange {
  const local = toZonedTime(reference, CLINIC_TZ);
  const pairs: Record<typeof unit, [Date, Date]> = {
    day: [startOfDay(local), endOfDay(local)],
    week: [startOfWeek(local, { weekStartsOn: 6 }), endOfWeek(local, { weekStartsOn: 6 })],
    month: [startOfMonth(local), endOfMonth(local)],
  };
  const [start, end] = pairs[unit];
  return { start: fromZonedTime(start, CLINIC_TZ), end: fromZonedTime(end, CLINIC_TZ) };
}

export function formatClinicDate(instant: Date, pattern = 'yyyy-MM-dd HH:mm'): string {
  return formatDate(toZonedTime(instant, CLINIC_TZ), pattern);
}

export function toIso(instant: Date | null | undefined): string | null {
  return instant ? instant.toISOString() : null;
}
