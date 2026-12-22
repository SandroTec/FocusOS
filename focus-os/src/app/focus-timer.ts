import { Component, computed, inject, OnDestroy, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FocusCategory } from './data.models';
import { FocusStore } from './focus-store.service';
import { MeasurementsService } from './measurements.service';
import { MeasurementDefinition, validMeasurementValue } from './measurement.models';

/** Displays and controls the shared focus timer and its pending review. */
@Component({ selector: 'app-focus-timer', standalone: true, imports: [FormsModule], templateUrl: './focus-timer.html' })
export class FocusTimer implements OnDestroy {
  protected readonly store = inject(FocusStore);
  protected readonly data = this.store.data;
  private readonly measurements = inject(MeasurementsService);
  protected readonly now = signal(Date.now());
  protected readonly elapsed = computed(() => {
    const timer = this.data().timer;
    return timer.elapsedMs + (timer.status === 'running' && timer.startedAt !== null ? this.now() - timer.startedAt : 0);
  });
  protected readonly categoryOptions: FocusCategory[] = ['Project', 'Learning', 'Other'];
  protected readonly activeTab = signal<'timer' | 'rating'>(this.data().pendingSession ? 'rating' : 'timer');
  protected title = '';
  protected category: FocusCategory | '' = '';
  protected projectId = '';
  protected rating = 0;
  protected ratingNotes = '';
  protected reviewValues: Record<string, string> = {};
  protected measurementError = '';
  private readonly ticker = window.setInterval(() => this.now.set(Date.now()), 1000);

  /** Stops the display clock when this view is removed. */
  ngOnDestroy(): void { window.clearInterval(this.ticker); }

  /** Formats elapsed milliseconds as a clock-style duration. */
  protected formatTime(ms: number): string {
    const total = Math.floor(ms / 1000);
    const pad = (value: number) => String(value).padStart(2, '0');
    return pad(Math.floor(total / 3600)) + ':' + pad(Math.floor(total / 60) % 60) + ':' + pad(total % 60);
  }

  /** Starts the shared timer using the required fields. */
  protected async start(): Promise<void> {
    if (!this.title.trim() || !this.category || !this.projectId || this.data().pendingSession) return;
    if (!await this.store.startTimer(this.title, this.category, this.projectId === 'none' ? '' : this.projectId)) return;
    this.title = ''; this.category = ''; this.projectId = '';
  }

  /** Finishes the shared timer and opens its review. */
  protected async stop(): Promise<void> {
    if (!await this.store.stopTimer()) return;
    this.rating = 0; this.ratingNotes = ''; this.activeTab.set('rating');
  }

  /** Validates and saves the pending session review. */
  protected async saveTimerReview(): Promise<void> {
    const pending = this.data().pendingSession;
    if (!pending || this.rating < 1 || this.rating > 5) return;
    if (pending.projectId && (this.measurements.loading() || this.measurements.error())) {
      this.measurementError = 'Project measurements are unavailable. Reload the page and try again.'; return;
    }
    const values = this.validValues(this.fieldsFor(pending.projectId ?? ''));
    if (!values || !await this.store.savePendingSession(this.rating, this.ratingNotes, values)) return;
    this.rating = 0; this.ratingNotes = ''; this.reviewValues = {}; this.activeTab.set('timer');
  }

  /** Returns the active measurements of the linked project. */
  protected fieldsFor(projectId: string): MeasurementDefinition[] { return this.measurements.forProject(projectId); }

  /** Validates optional measurement values without rounding decimals. */
  private validValues(fields: MeasurementDefinition[]): Record<string, string> | null {
    const result: Record<string, string> = {};
    this.measurementError = '';
    for (const field of fields) {
      const value = (this.reviewValues[field.id] ?? '').trim().replace(',', '.');
      if (!value) continue;
      if (!validMeasurementValue(value, field.numberType)) { this.measurementError = `Enter a valid non-negative value for ${field.name}.`; return null; }
      result[field.id] = value;
    }
    return result;
  }

  /** Formats the duration of a completed session. */
  protected durationLabel(minutes: number, seconds?: number): string {
    const total = seconds ?? Math.round(minutes * 60);
    if (total < 60) return total + 's';
    const hours = Math.floor(total / 3600), mins = Math.floor(total % 3600 / 60), secs = total % 60;
    return hours ? `${hours}h ${mins}m` : `${mins}m${secs ? ` ${secs}s` : ''}`;
  }

  /** Looks up a linked project's name. */
  protected projectName(id: string): string { return this.data().projects.find(item => item.id === id)?.name ?? 'Project'; }
}
