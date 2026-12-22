import { Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FocusStore } from './focus-store.service';
import { localDateKey, Project, ProjectStatus } from './data.models';
import { PeriodSelection } from './period-selection.service';
import { ProjectMeasurements } from './project-measurements';
import { MeasurementDefinition } from './measurement.models';
import { MeasurementsService } from './measurements.service';
import { GoalsStore } from './goals-store.service';
import { GoalDefinition, GoalVersion } from './goal.models';
import { dateKeyInZone } from './goal-evaluator';
import { AuthService } from './auth.service';
import { ProjectGithub } from './project-github';
import { normalizeGitHubUrl } from './github-repository.service';
import { formatMinutes } from './duration-format';

/** Manages project details, status, and linked focus time. */
@Component({ standalone: true, imports: [FormsModule, ProjectMeasurements, ProjectGithub], templateUrl: './projects-page.html' })
export class ProjectsPage {
  protected readonly store = inject(FocusStore);
  protected readonly data = this.store.data;
  protected readonly period = inject(PeriodSelection);
  protected readonly measurements = inject(MeasurementsService);
  protected readonly goals = inject(GoalsStore);
  private readonly auth = inject(AuthService);
  protected initialMeasurements: MeasurementDefinition[] = [];
  protected initialGoalIds: string[] = [];
  protected measurementName = '';
  protected measurementUnit = '';
  protected measurementType: 'integer' | 'decimal' = 'integer';
  protected reuseMeasurement = '';
  protected readonly palette = [
    { name: 'Mint', value: '#4ad8c0' },
    { name: 'Sky blue', value: '#5bb8ed' },
    { name: 'Violet', value: '#a78bfa' },
    { name: 'Orange', value: '#f4a65e' },
    { name: 'Rose', value: '#f27692' },
  ];
  protected name = '';
  protected description = '';
  protected color = this.palette[0].value;
  protected deadlineDate = '';
  protected deadlineMode: 'day' | 'date-time' = 'day';
  protected deadlineTime = '';
  protected githubUrl = '';
  protected githubError = '';
  protected editingProjectId: string | null = null;
  protected editName = '';
  protected editDescription = '';
  protected editColor = this.palette[0].value;
  protected editDeadlineDate = '';
  protected editDeadlineMode: 'day' | 'date-time' = 'day';
  protected editDeadlineTime = '';
  protected editGithubUrl = '';
  protected readonly activeCount = computed(() => this.data().projects.filter(project => project.status === 'Active').length);
  /** Returns focus minutes linked to the given project. */
  protected totalMinutes(projectId: string): number {
    const linked = this.data().sessions.filter(session => session.projectId === projectId);
    return linked.reduce((sum, item) => sum + item.durationMinutes, 0);
  }
  /** Returns linked minutes whose session date falls in the selected span. */
  protected periodMinutes(projectId: string): number {
    return this.data().sessions.filter(session => session.projectId === projectId
      && this.period.contains(localDateKey(new Date(session.startAt))))
      .reduce((sum, item) => sum + item.durationMinutes, 0);
  }
  /** Counts focus sessions linked to the given project. */
  protected sessionCount(projectId: string): number {
    return this.data().sessions.filter(session => session.projectId === projectId).length;
  }
  /** Returns focus minutes linked to any project. */
  protected get allTrackedMinutes(): number { return this.data().sessions.filter(session => !!session.projectId).reduce((sum, item) => sum + item.durationMinutes, 0); }
  /** Formats tracked minutes as hours and minutes. */
  protected durationLabel(minutes: number): string {
    return formatMinutes(minutes);
  }
  /** Formats a stored project deadline without converting its calendar day. */
  protected deadlineLabel(project: Project): string {
    if (!project.deadlineDate) return '';
    const date = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' })
      .format(new Date(`${project.deadlineDate}T00:00:00Z`));
    return project.deadlineTime ? `${date} · ${project.deadlineTime}` : date;
  }
  /** Applies a supported status selected in the project form. */
  protected statusChange(id: string, event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    if (value === 'Active' || value === 'Paused' || value === 'Completed') this.store.updateProjectStatus(id, value as ProjectStatus);
  }
  /** Opens a project in the inline editor. */
  protected beginEdit(project: Project): void {
    this.editingProjectId = project.id;
    this.editName = project.name;
    this.editDescription = project.description;
    this.editColor = project.color;
    this.editDeadlineDate = project.deadlineDate ?? '';
    this.editDeadlineMode = project.deadlineTime ? 'date-time' : 'day';
    this.editDeadlineTime = project.deadlineTime ?? '';
    this.editGithubUrl = project.githubUrl ?? '';
    this.githubError = '';
  }
  /** Saves valid project edits. */
  protected async saveEdit(project: Project): Promise<void> {
    if (!this.editName.trim() || this.invalidEditDeadline()) return;
    const githubUrl = this.validGithubUrl(this.editGithubUrl);
    if (githubUrl === null) return;
    const saved = await this.store.updateProject({ ...project, name: this.editName.trim(), description: this.editDescription.trim(), color: this.editColor,
      deadlineDate: this.editDeadlineDate || undefined, deadlineTime: this.selectedEditTime(), githubUrl: githubUrl || undefined });
    if (!saved) return;
    this.editingProjectId = null;
  }
  /** Creates a project from the new-project form. */
  protected async add(): Promise<void> {
    if (!this.name.trim() || this.invalidDeadline()) return;
    const githubUrl = this.validGithubUrl(this.githubUrl);
    if (githubUrl === null) return;
    if (this.initialGoalIds.some(id => { const goal = this.goals.goals().find(item => item.id === id); return !goal || !this.goalCompatible(goal); })) {
      this.store.error.set('A selected goal is no longer compatible with the project measurements.'); return;
    }
    const time = this.deadlineMode === 'date-time' ? this.deadlineTime : '';
    if (!await this.store.addProject(this.name, this.description, this.color, this.deadlineDate, time, this.initialMeasurements, this.initialGoalIds, githubUrl)) return;
    if (this.auth.demo()) {
      const projectId = this.data().projects[0].id;
      for (const item of this.initialMeasurements) await this.measurements.attach(projectId, item);
      for (const id of this.initialGoalIds) await this.goals.linkProject(id, projectId);
    }
    await this.measurements.refresh();
    await this.goals.refresh();
    this.initialMeasurements = [];
    this.initialGoalIds = [];
    this.name = '';
    this.description = '';
    this.githubUrl = '';
    this.deadlineDate = '';
    this.deadlineMode = 'day';
    this.deadlineTime = '';
  }

  /** Adds a new measurement definition to the pending project. */
  protected addInitialMeasurement(): void {
    if (!this.measurementName.trim() || !this.measurementUnit.trim()) return;
    this.initialMeasurements.push({ id: crypto.randomUUID(), name: this.measurementName.trim(), unit: this.measurementUnit.trim(),
      numberType: this.measurementType, helpText: '', archived: false });
    this.measurementName = ''; this.measurementUnit = ''; this.measurementType = 'integer';
  }

  /** Reuses an existing definition when creating a project. */
  protected reuseInitialMeasurement(): void {
    const item = this.measurements.definitions().find(value => value.id === this.reuseMeasurement && !value.archived);
    if (item && !this.initialMeasurements.some(value => value.id === item.id)) this.initialMeasurements.push(item);
    this.reuseMeasurement = '';
  }

  /** Removes one not-yet-saved measurement from the new project. */
  protected removeInitialMeasurement(id: string): void {
    this.initialMeasurements = this.initialMeasurements.filter(item => item.id !== id);
  }

  /** Finds the currently effective goal definition in its own time zone. */
  protected goalVersion(goal: GoalDefinition): GoalVersion | undefined {
    return goal.versions.find(version => {
      const today = dateKeyInZone(new Date(), version.timeZone);
      return version.effectiveFrom <= today && (!version.effectiveUntil || version.effectiveUntil >= today);
    });
  }

  /** Determines whether the pending project supports a goal's measurement. */
  protected goalCompatible(goal: GoalDefinition): boolean {
    const version = this.goalVersion(goal);
    return !!version && version.domain === 'focus' && (version.metric !== 'measurement'
      || this.initialMeasurements.some(item => item.id === version.filters.measurement_id));
  }

  /** Checks whether an existing project supports a goal's measurement. */
  protected existingProjectCompatible(goal: GoalDefinition, projectId: string): boolean {
    const version = this.goalVersion(goal);
    return !!version && version.domain === 'focus' && (version.metric !== 'measurement' ||
      this.measurements.forProject(projectId).some(item => item.id === version.filters.measurement_id));
  }

  /** Links an existing project to a goal from the start of its current period. */
  protected async linkExistingGoal(goalId: string, projectId: string): Promise<void> {
    await this.goals.linkProject(goalId, projectId);
  }

  /** Tracks the goals to link when the new project is saved. */
  protected toggleInitialGoal(id: string, checked: boolean): void {
    this.initialGoalIds = checked ? [...this.initialGoalIds, id] : this.initialGoalIds.filter(value => value !== id);
  }

  /** Avoids erasing historical goal and measurement relationships when deleting a project. */
  protected deleteProject(project: Project): void {
    if (this.goals.loading() || this.goals.error() || this.measurements.loading() || this.measurements.error()) {
      this.store.error.set('Goals and measurements must load before a project can be deleted.'); return;
    }
    const linkedGoal = this.goals.goals().some(goal => goal.versions.some(version => version.filters.project_ids?.includes(project.id)));
    const measured = this.data().sessions.some(session => session.projectId === project.id && Object.keys(session.measurements ?? {}).length > 0);
    if (linkedGoal || measured) {
      this.store.error.set('This project has goal links or recorded measurements. Change its status to Completed to preserve history.'); return;
    }
    void this.store.deleteProject(project.id);
  }

  /** Rejects a deadline that requests a time but has no date or time. */
  private invalidDeadline(): boolean { return this.deadlineMode === 'date-time' && Boolean(this.deadlineDate) && !this.deadlineTime; }

  /** Rejects an incomplete date-and-time deadline in the project editor. */
  private invalidEditDeadline(): boolean { return this.editDeadlineMode === 'date-time' && Boolean(this.editDeadlineDate) && !this.editDeadlineTime; }

  /** Returns the selected edit time only for a complete date-and-time deadline. */
  private selectedEditTime(): string | undefined {
    return this.editDeadlineDate && this.editDeadlineMode === 'date-time' ? this.editDeadlineTime : undefined;
  }

  /** Validates the optional link without requiring an active GitHub connection. */
  private validGithubUrl(input: string): string | null {
    this.githubError = '';
    if (!input.trim()) return '';
    const url = normalizeGitHubUrl(input);
    if (!url) this.githubError = 'Enter a GitHub repository URL, such as https://github.com/owner/repository.';
    return url;
  }
}
