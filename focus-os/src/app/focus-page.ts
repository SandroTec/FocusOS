import { Component, computed, inject, OnDestroy, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { FocusCategory, FocusSession, localDateKey } from './data.models';
import { FocusStore } from './focus-store.service';
import { PeriodSelection } from './period-selection.service';
import { MeasurementsService } from './measurements.service';
import { MeasurementDefinition, validMeasurementValue } from './measurement.models';

/** Provides timed and manually logged focus sessions. */
@Component({ standalone: true, imports: [FormsModule, DatePipe], templateUrl: './focus-page.html' })
export class FocusPage implements OnDestroy {
  protected readonly store = inject(FocusStore);
  protected readonly data = this.store.data;
  protected readonly period = inject(PeriodSelection);
  protected readonly measurements = inject(MeasurementsService);
  protected manualValues: Record<string, string> = {};
  protected reviewValues: Record<string, string> = {};
  protected measurementError = '';
  protected readonly visibleSessions = computed(() => this.data().sessions.filter(session =>
    this.period.contains(localDateKey(new Date(session.startAt)))));
  protected readonly now = signal(Date.now());
  protected readonly elapsed = computed(() => {
    const timer = this.data().timer;
    return timer.elapsedMs + (timer.status === 'running' && timer.startedAt !== null ? this.now() - timer.startedAt : 0);
  });
  protected readonly categoryOptions: FocusCategory[] = ['Project', 'Learning', 'Other'];
  protected readonly today = localDateKey();
  protected title = '';
  protected category: FocusCategory | '' = '';
  protected projectId = '';
  protected manualTitle = '';
  protected manualCategory: FocusCategory = 'Project';
  protected manualProjectId = '';
  protected manualStart = this.today;
  protected manualDuration = 60;
  protected manualDurationUnit: 'minutes' | 'hours' = 'minutes';
  protected manualRating = 4;
  protected manualNotes = '';
  protected editingId: string | null = null;
  protected readonly activeTab = signal<'timer' | 'rating'>(this.store.data().pendingSession ? 'rating' : 'timer');
  protected rating = 0;
  protected ratingNotes = '';
  private readonly ticker = window.setInterval(() => this.now.set(Date.now()), 1000);

  /** Stops the display clock when the page is destroyed. */
  ngOnDestroy(): void { window.clearInterval(this.ticker); }

  /** Formats elapsed milliseconds as a clock-style duration. */
  protected formatTime(ms: number): string {
    const total = Math.floor(ms / 1000);
    const pad = (value: number) => String(value).padStart(2, '0');
    return pad(Math.floor(total / 3600)) + ':' + pad(Math.floor(total / 60) % 60) + ':' + pad(total % 60);
  }
  /** Starts a timer after validating its required fields. */
  protected async start(): Promise<void> {
    if (!this.title.trim() || !this.category || !this.projectId || this.data().pendingSession) return;
    const saved = await this.store.startTimer(this.title, this.category, this.projectId === 'none' ? '' : this.projectId);
    if (!saved) return;
    this.title = '';
    this.category = '';
    this.projectId = '';
  }
  /** Stops the timer and opens its rating form. */
  protected async stop(): Promise<void> {
    if (!await this.store.stopTimer()) return;
    this.projectId = '';
    this.rating = 0;
    this.ratingNotes = '';
    this.activeTab.set('rating');
  }

  /** Saves the required rating for a completed timer session. */
  protected async saveTimerReview(): Promise<void> {
    if (!this.data().pendingSession || this.rating < 1 || this.rating > 5) return;
    if (!this.measurementsReady(this.data().pendingSession?.projectId ?? '')) return;
    const values = this.validValues(this.reviewValues, this.fieldsFor(this.data().pendingSession?.projectId ?? ''));
    if (!values || !await this.store.savePendingSession(this.rating, this.ratingNotes, values)) return;
    this.rating = 0;
    this.ratingNotes = '';
    this.reviewValues = {};
    this.activeTab.set('timer');
  }

  /** Adds a manual session or saves edits to an existing session. */
  protected async submitManual(): Promise<void> {
    const input = this.buildManualSession();
    if (!input) return;
    if (!await this.persistManualSession(input)) return;
    this.cancelEdit();
  }

  /** Builds a validated manual session record from the form. */
  private buildManualSession(): Omit<FocusSession, 'id'> | null {
    const start = new Date(`${this.manualStart}T00:00`);
    const minutes = this.durationInMinutes();
    const end = new Date(start.getTime() + minutes * 60_000);
    if (!this.manualTitle.trim() || !Number.isFinite(minutes) || minutes <= 0 || this.manualRating < 1 || this.manualRating > 5) return null;
    if (!this.measurementsReady(this.manualProjectId)) return null;
    const values = this.validValues(this.manualValues, this.fieldsFor(this.manualProjectId, this.manualValues));
    return values ? { ...this.manualSessionValues(start, end, minutes), measurements: values } : null;
  }

  /** Converts the manual duration input to the stored minute unit. */
  private durationInMinutes(): number {
    const multiplier = this.manualDurationUnit === 'hours' ? 60 : 1;
    return Math.round(Number(this.manualDuration) * multiplier);
  }

  /** Keeps the entered duration unchanged when switching its display unit. */
  protected setManualDurationUnit(unit: 'minutes' | 'hours'): void {
    const minutes = this.durationInMinutes();
    this.manualDurationUnit = unit;
    this.manualDuration = unit === 'hours' ? minutes / 60 : minutes;
  }

  /** Collects the validated values shared by manual create and edit. */
  private manualSessionValues(start: Date, end: Date, minutes: number): Omit<FocusSession, 'id'> {
    return {
      title: this.manualTitle.trim(),
      category: this.manualCategory,
      ...(this.manualProjectId ? { projectId: this.manualProjectId } : {}),
      startAt: start.toISOString(),
      endAt: end.toISOString(),
      durationMinutes: minutes,
      durationSeconds: minutes * 60,
      rating: this.manualRating,
      notes: this.manualNotes.trim(),
    };
  }

  /** Saves a manual record as a create or update operation. */
  private async persistManualSession(input: Omit<FocusSession, 'id'>): Promise<boolean> {
    if (!this.editingId) {
      return this.store.addSession(input);
    }
    const prior = this.data().sessions.find(session => session.id === this.editingId);
    return prior ? this.store.updateSession({ ...prior, ...input, projectId: input.projectId }) : false;
  }

  /** Loads a saved session into the manual entry form. */
  protected edit(session: FocusSession): void {
    this.editingId = session.id;
    this.manualTitle = session.title;
    this.manualCategory = session.category;
    this.manualProjectId = session.projectId ?? '';
    this.manualStart = localDateKey(new Date(session.startAt));
    this.manualDuration = session.durationMinutes;
    this.manualDurationUnit = 'minutes';
    this.manualRating = session.rating;
    this.manualNotes = session.notes;
    this.manualValues = { ...session.measurements };
    this.measurementError = '';
  }
  /** Resets manual-entry fields and exits edit mode. */
  protected cancelEdit(): void {
    this.editingId = null;
    this.manualTitle = '';
    this.manualCategory = 'Project';
    this.manualProjectId = '';
    this.manualStart = this.today;
    this.manualDuration = 60;
    this.manualDurationUnit = 'minutes';
    this.manualRating = 4;
    this.manualNotes = '';
    this.manualValues = {};
    this.measurementError = '';
  }
  /** Includes inactive definitions when editing an existing recorded value. */
  protected fieldsFor(projectId: string, values: Record<string, string> = {}): MeasurementDefinition[] {
    const active = this.measurements.forProject(projectId);
    const ids = new Set(active.map(item => item.id));
    const previous = this.measurements.definitions().filter(item => item.id in values && !ids.has(item.id));
    return [...active, ...previous];
  }

  /** Prevents saving an incomplete edit while project measurements are unavailable. */
  private measurementsReady(projectId: string): boolean {
    if (!projectId || (!this.measurements.loading() && !this.measurements.error())) return true;
    this.measurementError = 'Project measurements are unavailable. Reload the page and try again.';
    return false;
  }

  /** Validates optional values and keeps their decimal representation intact. */
  private validValues(values: Record<string, string>, fields: MeasurementDefinition[]): Record<string, string> | null {
    const result: Record<string, string> = {};
    this.measurementError = '';
    for (const field of fields) {
      const value = (values[field.id] ?? '').trim().replace(',', '.');
      if (!value) continue;
      if (!validMeasurementValue(value, field.numberType)) { this.measurementError = `Enter a valid non-negative value for ${field.name}.`; return null; }
      result[field.id] = value;
    }
    return result;
  }

  /** Keeps existing values safe when an edited session changes projects. */
  protected changeManualProject(projectId: string): void {
    const saved = this.data().sessions.find(item => item.id === this.editingId);
    if (saved && projectId !== (saved.projectId ?? '') && Object.keys(saved.measurements ?? {}).length) {
      this.measurementError = 'Remove the saved measurement values before changing the project.';
      return;
    }
    this.manualProjectId = projectId;
    this.manualValues = {};
    this.measurementError = '';
  }
  /** Formats session duration using seconds when available. */
  protected durationLabel(minutes: number, seconds?: number): string {
    const totalSeconds = seconds ?? Math.round(minutes * 60);
    if (totalSeconds < 60) return totalSeconds + 's';
    const hours = Math.floor(totalSeconds / 3600);
    const remainingMinutes = Math.floor(totalSeconds % 3600 / 60);
    const remainingSeconds = totalSeconds % 60;
    if (hours) return hours + 'h ' + remainingMinutes + 'm';
    return remainingMinutes + 'm' + (remainingSeconds ? ' ' + remainingSeconds + 's' : '');
  }
  /** Indicates whether a session timestamp contains a visible time of day. */
  protected hasRecordedTime(value: string): boolean {
    const date = new Date(value);
    return date.getHours() !== 0 || date.getMinutes() !== 0;
  }
  /** Looks up a project's display name. */
  protected projectName(id: string): string { return this.data().projects.find(item => item.id === id)?.name ?? 'Project'; }

}
