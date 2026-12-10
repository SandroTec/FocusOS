import { Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { FocusCategory } from './data.models';
import { dateKeyInZone, evaluateGoal, goalValueLabel, oneTimeRange, periodRange, periodRangeFromDate, previousPeriod, versionForPeriod } from './goal-evaluator';
import { GoalDefinition, GoalDomain, GoalEvaluation, GoalFilters, GoalInput, GoalMetric, GoalPeriod } from './goal.models';
import { FocusStore } from './focus-store.service';
import { GoalsStore } from './goals-store.service';
import { PeriodSelection } from './period-selection.service';
import { MeasurementsService } from './measurements.service';

/** Defines personal goals and evaluates them from existing activity records. */
@Component({ standalone: true, imports: [FormsModule, RouterLink], templateUrl: './goals-page.html', styleUrl: './goals-page.scss' })
export class GoalsPage {
  protected readonly activity = inject(FocusStore).data;
  protected readonly store = inject(GoalsStore);
  protected readonly selected = inject(PeriodSelection);
  protected readonly measurements = inject(MeasurementsService);
  protected readonly timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  protected readonly habits = computed(() => this.activity().habits.filter(habit => !habit.archived));
  protected readonly activeGoals = computed(() => this.store.goals().filter(goal => goal.status === 'active'
    || (!this.selected.isCurrent() && goal.versions.some(version => version.effectiveFrom < this.selected.value().endExclusive))));
  protected readonly otherGoals = computed(() => this.store.goals().filter(goal => !this.activeGoals().includes(goal)));
  protected readonly categories: FocusCategory[] = ['Project', 'Learning', 'Other'];
  protected title = '';
  protected description = '';
  protected domain: GoalDomain = 'focus';
  protected metric: GoalMetric = 'minutes';
  protected period: GoalPeriod = 'week';
  protected targetValue = 300;
  protected startDate = periodRange('week', new Date(), this.timeZone).start;
  protected focusCategory: FocusCategory | '' = '';
  protected sportName = '';
  protected habitId = '';
  protected projectIds: string[] = [];
  protected measurementId = '';
  protected everyDay = false;
  protected endDate = '';
  protected editingId: string | null = null;
  protected message = '';

  /** Applies a starting configuration without preventing later edits. */
  protected applyPreset(preset: 'time' | 'project' | 'days' | 'count' | 'custom'): void {
    this.domain = preset === 'count' ? 'sport' : 'focus';
    this.domainChanged();
    this.metric = preset === 'days' ? 'days' : preset === 'count' ? 'sessions' : 'minutes';
    if (preset === 'project') this.focusCategory = 'Project';
    this.period = 'week';
    this.targetValue = this.metric === 'minutes' ? 300 : 3;
    this.periodChanged();
  }

  /** Provides metrics supported by the selected activity area. */
  protected metricOptions(): { value: GoalMetric; label: string }[] {
    if (this.domain === 'habit') return [{ value: 'completions', label: 'Completions' }, { value: 'days', label: 'Active days' }];
    const sessions = this.domain === 'sport' ? 'Workouts' : 'Sessions';
    const options: { value: GoalMetric; label: string }[] = [{ value: 'minutes', label: 'Minutes' }, { value: 'sessions', label: sessions }, { value: 'days', label: 'Active days' }];
    if (this.domain === 'focus' && this.commonMeasurements().length) options.push({ value: 'measurement', label: 'Project measurement' });
    return options;
  }

  /** Lists measurement definitions shared by every selected project. */
  protected commonMeasurements() {
    if (!this.projectIds.length) return [];
    return this.measurements.definitions().filter(item => !item.archived && this.projectIds.every(projectId =>
      this.measurements.projects().some(link => link.projectId === projectId && link.measurementId === item.id && link.active)));
  }

  /** Prevents selecting a project that cannot supply the chosen measurement. */
  protected projectEligible(projectId: string): boolean {
    return this.metric !== 'measurement' || !this.measurementId || this.projectIds.includes(projectId)
      || this.measurements.projects().some(link => link.projectId === projectId && link.measurementId === this.measurementId && link.active);
  }

  /** Updates the optional project filter while rejecting incompatible selections. */
  protected toggleProject(projectId: string, checked: boolean): void {
    const next = checked ? [...this.projectIds, projectId] : this.projectIds.filter(id => id !== projectId);
    if (checked && this.metric === 'measurement' && this.measurementId && !this.measurements.projects().some(link =>
      link.projectId === projectId && link.measurementId === this.measurementId && link.active)) {
      this.message = 'This project does not support the selected measurement.'; return;
    }
    this.projectIds = next;
    if (this.metric === 'measurement' && !this.commonMeasurements().some(item => item.id === this.measurementId)) this.measurementId = '';
    this.message = '';
  }

  /** Updates the suggested metric and clears filters from the previous area. */
  protected domainChanged(): void {
    this.metric = this.domain === 'habit' ? 'completions' : 'minutes';
    this.focusCategory = '';
    this.sportName = '';
    this.habitId = '';
    this.projectIds = []; this.measurementId = ''; this.everyDay = false;
  }

  /** Aligns a new goal's start date with its calendar period. */
  protected periodChanged(): void {
    if (this.period === 'once') { this.startDate = dateKeyInZone(new Date(), this.timeZone); this.everyDay = false; return; }
    this.startDate = periodRange(this.period, new Date(), this.timeZone).start;
  }

  /** Moves a selected historic start date to its week's Monday or month's first day. */
  protected alignStartDate(): void {
    if (this.period === 'once') return;
    if (this.startDate) this.startDate = periodRangeFromDate(this.period, this.startDate).start;
  }

  /** Creates a goal or schedules an edited definition for its next period. */
  protected async save(): Promise<void> {
    if (!this.title.trim() || !Number.isFinite(this.targetValue) || this.targetValue <= 0) return;
    if (this.metric === 'measurement' && (this.targetValue > 1_000_000_000 || this.targetValue < 0.000001 || Number(this.targetValue.toFixed(6)) !== this.targetValue)) { this.message = 'Measurement targets support up to six decimal places and a maximum of 1 billion.'; return; }
    if (this.metric === 'measurement' && (!this.projectIds.length || !this.measurementId)) { this.message = 'Choose compatible projects and a measurement.'; return; }
    if (this.period === 'once' && this.endDate && this.endDate < this.startDate) { this.message = 'The end date must be on or after the start date.'; return; }
    const input = this.input();
    const goal = this.store.goals().find(item => item.id === this.editingId);
    const saved = goal ? await this.store.revise(goal, input) : await this.store.create(input);
    if (!saved) return;
    this.message = goal ? 'Project links apply from this period; other recurring goal changes apply next period.' : 'Goal created. Progress is calculated from your existing activity.';
    this.resetForm();
  }

  /** Starts editing the latest planned definition for a goal. */
  protected edit(goal: GoalDefinition): void {
    const version = goal.versions.at(-1);
    if (!version) return;
    this.editingId = goal.id;
    this.title = version.title;
    this.description = version.filters.description ?? '';
    this.domain = version.domain;
    this.metric = version.metric;
    this.period = version.period;
    this.targetValue = version.targetValue;
    this.focusCategory = version.filters.focus_category ?? '';
    this.sportName = version.filters.sport_name ?? '';
    this.habitId = version.filters.habit_id ?? '';
    this.startDate = version.effectiveFrom;
    this.projectIds = [...(version.filters.project_ids ?? [])];
    this.measurementId = version.filters.measurement_id ?? '';
    this.everyDay = !!version.filters.every_day;
    this.endDate = version.filters.end_date ?? '';
    this.message = '';
  }

  /** Cancels editing and resets the goal form. */
  protected cancelEdit(): void { this.resetForm(); }

  /** Gets the evaluated value for a goal's current calendar period. */
  protected current(goal: GoalDefinition): GoalEvaluation | null {
    const latest = goal.versions.at(-1);
    if (!latest) return null;
    if (latest.period === 'once') return this.currentOneTime(goal);
    const range = periodRangeFromDate(latest.period, this.selected.value().start);
    const version = versionForPeriod(goal, range);
    return version ? evaluateGoal(version, this.activities(), range) : null;
  }

  /** Evaluates a one-time goal up to the selected date and its optional deadline. */
  private currentOneTime(goal: GoalDefinition): GoalEvaluation | null {
    const range = oneTimeRange(goal, this.selected.endInclusive());
    if (!range) return null;
    const version = versionForPeriod(goal, range);
    return version ? evaluateGoal(version, this.activities(), range) : null;
  }

  /** Builds the six latest fully defined historical periods for a goal. */
  protected history(goal: GoalDefinition): GoalEvaluation[] {
    const latest = goal.versions.at(-1);
    if (!latest) return [];
    if (latest.period === 'once') { const current = this.currentOneTime(goal); return current ? [current] : []; }
    let range = this.selected.value().mode === 'custom'
      ? periodRangeFromDate(latest.period, this.selected.value().start)
      : previousPeriod(latest.period, periodRangeFromDate(latest.period, this.selected.value().start));
    const entries: GoalEvaluation[] = [];
    const limit = this.selected.value().mode === 'custom' ? 500 : 6;
    for (let index = 0; index < limit && (this.selected.value().mode === 'week'
      || range.start < this.selected.value().endExclusive); index += 1) {
      const version = versionForPeriod(goal, range);
      if (version) entries.push(evaluateGoal(version, this.activities(), range));
      range = this.selected.value().mode === 'custom'
        ? periodRangeFromDate(latest.period, range.endExclusive)
        : previousPeriod(latest.period, range);
    }
    return entries;
  }

  /** Formats an actual or target value with the selected metric unit. */
  protected valueLabel(value: number | string, metric: GoalMetric, unit = ''): string { return goalValueLabel(value, metric, unit); }

  /** Switches an active goal to paused or restores a paused goal. */
  protected togglePause(goal: GoalDefinition): void {
    void this.store.setStatus(goal.id, goal.status === 'active' ? 'paused' : 'active');
  }

  /** Builds the optional filters for the chosen activity area. */
  private filters(): GoalFilters {
    if (this.domain === 'focus') return { ...(this.focusCategory ? { focus_category: this.focusCategory } : {}),
      ...(this.projectIds.length ? { project_ids: this.projectIds } : {}),
      ...(this.metric === 'measurement' ? { measurement_id: this.measurementId,
        measurement_unit: this.measurements.definitions().find(item => item.id === this.measurementId)?.unit ?? '' } : {}),
      ...(this.metric === 'days' && this.everyDay ? { every_day: true } : {}),
      ...(this.period === 'once' && this.endDate ? { end_date: this.endDate } : {}) };
    if (this.domain === 'sport') return this.sportName.trim() ? { sport_name: this.sportName.trim() } : {};
    return this.habitId ? { habit_id: this.habitId } : {};
  }

  /** Creates the validated API input from the current form fields. */
  private input(): GoalInput {
    const filters = { ...this.filters(), ...(this.description.trim() ? { description: this.description.trim() } : {}),
      ...(this.period === 'once' && this.endDate ? { end_date: this.endDate } : {}),
      ...(this.metric === 'days' && this.everyDay ? { every_day: true } : {}) };
    return { title: this.title.trim(), domain: this.domain, metric: this.metric, targetValue: this.targetValue,
      period: this.period, filters, effectiveFrom: this.startDate, timeZone: this.timeZone };
  }

  /** Returns only source records needed by the separate goal evaluator. */
  private activities() {
    const data = this.activity();
    return { sessions: data.sessions, sports: data.sports, habits: data.habits, completions: data.completions };
  }

  /** Clears edit state and restores the initial weekly focus goal form. */
  private resetForm(): void {
    this.editingId = null;
    this.title = '';
    this.description = '';
    this.domain = 'focus';
    this.metric = 'minutes';
    this.period = 'week';
    this.targetValue = 300;
    this.startDate = periodRange('week', new Date(), this.timeZone).start;
    this.focusCategory = '';
    this.sportName = '';
    this.habitId = '';
    this.projectIds = []; this.measurementId = ''; this.everyDay = false; this.endDate = '';
  }
}
