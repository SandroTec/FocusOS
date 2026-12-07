import { shiftDate } from './goal-evaluator';
import { monday } from './period-selection.service';

export interface CalendarDay { date: string; number: number; inMonth: boolean; }
export interface CalendarWeek { start: string; number: number; days: CalendarDay[]; }

/** Builds complete Monday-to-Sunday rows for a calendar month. */
export function weeksForMonth(year: number, month: number): CalendarWeek[] {
  const first = `${year}-${String(month + 1).padStart(2, '0')}-01`;
  const last = new Date(Date.UTC(year, month + 1, 0)).toISOString().slice(0, 10);
  const weeks: CalendarWeek[] = [];
  for (let start = monday(first); start <= last; start = shiftDate(start, 7)) {
    weeks.push({ start, number: isoWeekNumber(start), days: weekDays(start, first.slice(0, 7)) });
  }
  return weeks;
}

/** Gives all seven dates in a selectable week row. */
function weekDays(start: string, month: string): CalendarDay[] {
  return Array.from({ length: 7 }, (_, index) => {
    const date = shiftDate(start, index);
    return { date, number: Number(date.slice(-2)), inMonth: date.startsWith(month) };
  });
}

/** Uses the Thursday of a week to calculate its ISO week number. */
export function isoWeekNumber(start: string): number {
  const thursday = new Date(`${shiftDate(start, 3)}T12:00:00Z`);
  const yearStart = Date.UTC(thursday.getUTCFullYear(), 0, 1, 12);
  return 1 + Math.floor((thursday.getTime() - yearStart) / 604_800_000);
}

/** Labels the full week shown by a calendar row. */
export function weekRange(start: string): string {
  const format = (date: string) => new Intl.DateTimeFormat('en-GB', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
  }).format(new Date(`${date}T12:00:00Z`));
  return `${format(start)} – ${format(shiftDate(start, 6))}`;
}
