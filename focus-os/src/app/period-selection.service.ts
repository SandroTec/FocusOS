import { computed, inject, Injectable, signal } from '@angular/core';
import { NavigationEnd, Router } from '@angular/router';
import { localDateKey } from './data.models';
import { shiftDate } from './goal-evaluator';

export interface SelectedPeriod { mode: 'week' | 'custom'; start: string; endExclusive: string; }

/** Returns the Monday containing a local calendar date. */
export function monday(date: string): string {
  const day = new Date(`${date}T12:00:00Z`).getUTCDay();
  return shiftDate(date, -(day === 0 ? 6 : day - 1));
}

/** Validates a calendar date without accepting normalized invalid dates. */
function validDate(date: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return false;
  const parsed = new Date(`${date}T12:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === date;
}

/** Keeps one date selection across the app and makes it linkable. */
@Injectable({ providedIn: 'root' })
export class PeriodSelection {
  private readonly router = inject(Router);
  readonly value = signal<SelectedPeriod>(this.week(localDateKey()));
  readonly days = computed(() => Math.round((Date.parse(this.value().endExclusive) - Date.parse(this.value().start)) / 86_400_000));
  readonly endInclusive = computed(() => shiftDate(this.value().endExclusive, -1));
  readonly isCurrent = computed(() => this.value().mode === 'week' && this.value().start === monday(localDateKey()));
  readonly canMoveForward = computed(() => this.value().start < monday(localDateKey()));
  readonly label = computed(() => this.format(this.value().start) + ' – ' + this.format(this.endInclusive()));

  constructor() {
    this.router.events.subscribe(event => { if (event instanceof NavigationEnd) this.readUrl(); });
    this.readUrl();
  }

  /** Selects a Monday-to-Sunday week containing the supplied day. */
  selectWeek(date: string): void { if (validDate(date)) this.commit(this.week(date)); }

  /** Selects an inclusive, arbitrary date span. */
  selectCustom(start: string, end: string): boolean {
    if (!validDate(start) || !validDate(end) || end < start) return false;
    this.commit({ mode: 'custom', start, endExclusive: shiftDate(end, 1) });
    return true;
  }

  /** Moves a whole calendar week in either direction. */
  moveWeek(offset: number): void { this.selectWeek(shiftDate(this.value().start, offset * 7)); }

  /** Returns to the current calendar week. */
  today(): void { this.selectWeek(localDateKey()); }

  /** Checks whether a date key belongs to the selected interval. */
  contains(date: string): boolean { return date >= this.value().start && date < this.value().endExclusive; }

  private week(date: string): SelectedPeriod {
    const start = monday(date);
    return { mode: 'week', start, endExclusive: shiftDate(start, 7) };
  }

  private format(date: string): string {
    return new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
      .format(new Date(`${date}T12:00:00Z`));
  }

  private commit(period: SelectedPeriod, replaceUrl = false): void {
    this.value.set(period);
    void this.router.navigate([], { queryParams: { view: period.mode, from: period.start,
      to: shiftDate(period.endExclusive, -1) }, queryParamsHandling: 'merge', replaceUrl });
  }

  private readUrl(): void {
    const path = this.router.url.split('?')[0];
    if (!/^\/(dashboard|focus|sports|projects|habits|goals)$/.test(path)) return;
    const query = this.router.parseUrl(this.router.url).queryParams;
    if (validDate(query['from']) && validDate(query['to']) && query['to'] >= query['from']) {
      this.value.set(query['view'] === 'custom'
        ? { mode: 'custom', start: query['from'], endExclusive: shiftDate(query['to'], 1) }
        : this.week(query['from']));
    } else this.commit(this.value(), true);
  }
}
