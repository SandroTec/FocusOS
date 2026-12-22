import { Component, computed, inject, OnDestroy, signal } from '@angular/core';
import { Router, RouterLink, RouterLinkActive, RouterOutlet } from '@angular/router';
import { FocusStore } from './focus-store.service';
import { AuthService } from './auth.service';
import { FormsModule } from '@angular/forms';
import { monday, PeriodSelection } from './period-selection.service';
import { localDateKey } from './data.models';
import { AppearanceService } from './appearance.service';
import { weekRange, weeksForMonth } from './week-calendar';

/** Provides the application shell and shared navigation. */
@Component({
  selector: 'app-root',
  imports: [FormsModule, RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App implements OnDestroy {
  protected readonly store = inject(FocusStore);
  protected readonly auth = inject(AuthService);
  private readonly appearance = inject(AppearanceService);
  protected readonly period = inject(PeriodSelection);
  protected readonly todayKey = localDateKey();
  protected readonly currentWeekStart = monday(this.todayKey);
  protected readonly currentCalendarYear = Number(this.todayKey.slice(0, 4));
  protected readonly currentCalendarMonth = Number(this.todayKey.slice(5, 7)) - 1;
  protected pickerOpen = false;
  protected pickerMode: 'week' | 'custom' = 'week';
  protected pickerWeek = this.period.value().start;
  protected pickerCalendarYear = Number(this.pickerWeek.slice(0, 4));
  protected pickerCalendarMonth = Number(this.pickerWeek.slice(5, 7)) - 1;
  protected readonly calendarMonths = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  protected readonly calendarYears = Array.from({ length: this.currentCalendarYear - 1999 }, (_, index) => 2000 + index);
  protected readonly weekRange = weekRange;
  protected pickerStart = this.period.value().start;
  protected pickerEnd = this.period.endInclusive();
  protected choosingEnd = false;
  private readonly router = inject(Router);
  protected get isAccountPage(): boolean { return this.router.url.split('?')[0] === '/account'; }
  protected get isImpressumPage(): boolean { return this.router.url.split('?')[0] === '/impressum'; }
  protected get calendarWeeks() { return weeksForMonth(this.pickerCalendarYear, this.pickerCalendarMonth); }
  protected get canPreviousMonth(): boolean { return this.pickerCalendarYear > 2000 || this.pickerCalendarMonth > 0; }
  protected get canNextMonth(): boolean { return this.pickerCalendarYear < this.currentCalendarYear || this.pickerCalendarMonth < this.currentCalendarMonth; }
  protected get isStandaloneAuthRoute(): boolean {
    return ['/login', '/register', '/forgot-password', '/reset-password', '/auth/callback'].includes(this.router.url.split('?')[0]);
  }
  protected readonly dateLabel = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date());
  protected readonly now = signal(Date.now());
  protected get userInitial(): string { return this.auth.user()?.email?.charAt(0).toUpperCase() ?? 'U'; }
  protected readonly timerLabel = computed(() => {
    const timer = this.store.data().timer;
    const elapsed = timer.elapsedMs + (timer.status === 'running' && timer.startedAt !== null ? this.now() - timer.startedAt : 0);
    const seconds = Math.floor(elapsed / 1000);
    const pad = (value: number) => String(value).padStart(2, '0');
    return pad(Math.floor(seconds / 3600)) + ':' + pad(Math.floor(seconds / 60) % 60) + ':' + pad(seconds % 60);
  });
  private readonly ticker = window.setInterval(() => this.now.set(Date.now()), 1000);
  /** Resolves the current page title from the active route. */
  protected get pageTitle(): string {
    const route = this.router.url.split('?')[0].split('/')[1];
    if (route === 'sports') return 'Sport';
    return route ? route.charAt(0).toUpperCase() + route.slice(1) : 'Dashboard';
  }
  /** Opens the calendar with the currently displayed dates. */
  protected openPicker(): void {
    this.pickerMode = this.period.value().mode;
    this.pickerWeek = monday(this.period.value().start);
    this.pickerStart = this.period.value().start;
    this.pickerEnd = this.period.endInclusive() > this.todayKey ? this.todayKey : this.period.endInclusive();
    this.pickerCalendarYear = Number(this.pickerStart.slice(0, 4));
    this.pickerCalendarMonth = Number(this.pickerStart.slice(5, 7)) - 1;
    this.choosingEnd = false;
    this.pickerOpen = !this.pickerOpen;
  }
  /** Applies a week or inclusive custom span from the calendar. */
  protected applyPicker(): void {
    if (this.pickerMode === 'week') this.period.selectWeek(this.pickerWeek);
    else if (!this.period.selectCustom(this.pickerStart, this.pickerEnd)) return;
    this.pickerOpen = false;
  }
  /** Selects two inclusive dates, starting a new range on the first click. */
  protected selectRangeDay(date: string): void {
    if (!this.choosingEnd) { this.pickerStart = date; this.pickerEnd = ''; this.choosingEnd = true; return; }
    if (date < this.pickerStart) { this.pickerEnd = this.pickerStart; this.pickerStart = date; }
    else this.pickerEnd = date;
    this.choosingEnd = false;
  }
  /** Moves the visible week calendar by one month. */
  protected moveCalendarMonth(offset: number): void {
    const date = new Date(Date.UTC(this.pickerCalendarYear, this.pickerCalendarMonth + offset, 1));
    this.pickerCalendarYear = date.getUTCFullYear();
    this.pickerCalendarMonth = date.getUTCMonth();
  }
  /** Keeps the visible month within the current calendar year limit. */
  protected selectCalendarYear(year: number): void {
    this.pickerCalendarYear = year;
    if (year === this.currentCalendarYear && this.pickerCalendarMonth > this.currentCalendarMonth) this.pickerCalendarMonth = this.currentCalendarMonth;
  }
  /** Signs out and reports service failures in the shared error banner. */
  protected async signOut(): Promise<void> {
    try { await this.auth.signOut(); }
    catch (error) { this.store.error.set(error instanceof Error ? error.message : 'Sign out failed.'); }
  }
  /** Stops the timer display ticker when the shell is destroyed. */
  ngOnDestroy(): void { window.clearInterval(this.ticker); }
}
