import { Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { FocusStore } from './focus-store.service';
import { localDateKey, Project, ProjectStatus } from './data.models';
import { PeriodSelection } from './period-selection.service';

/** Manages project details, status, and linked focus time. */
@Component({ standalone: true, imports: [FormsModule], templateUrl: './projects-page.html' })
export class ProjectsPage {
  protected readonly store = inject(FocusStore);
  protected readonly data = this.store.data;
  protected readonly period = inject(PeriodSelection);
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
  protected editingProjectId: string | null = null;
  protected editName = '';
  protected editDescription = '';
  protected editColor = this.palette[0].value;
  protected editDeadlineDate = '';
  protected editDeadlineMode: 'day' | 'date-time' = 'day';
  protected editDeadlineTime = '';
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
    return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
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
  }
  /** Saves valid project edits. */
  protected async saveEdit(project: Project): Promise<void> {
    if (!this.editName.trim() || this.invalidEditDeadline()) return;
    const saved = await this.store.updateProject({ ...project, name: this.editName.trim(), description: this.editDescription.trim(), color: this.editColor,
      deadlineDate: this.editDeadlineDate || undefined, deadlineTime: this.selectedEditTime() });
    if (!saved) return;
    this.editingProjectId = null;
  }
  /** Creates a project from the new-project form. */
  protected async add(): Promise<void> {
    if (!this.name.trim() || this.invalidDeadline()) return;
    const time = this.deadlineMode === 'date-time' ? this.deadlineTime : '';
    if (!await this.store.addProject(this.name, this.description, this.color, this.deadlineDate, time)) return;
    this.name = '';
    this.description = '';
    this.deadlineDate = '';
    this.deadlineMode = 'day';
    this.deadlineTime = '';
  }

  /** Rejects a deadline that requests a time but has no date or time. */
  private invalidDeadline(): boolean { return this.deadlineMode === 'date-time' && Boolean(this.deadlineDate) && !this.deadlineTime; }

  /** Rejects an incomplete date-and-time deadline in the project editor. */
  private invalidEditDeadline(): boolean { return this.editDeadlineMode === 'date-time' && Boolean(this.editDeadlineDate) && !this.editDeadlineTime; }

  /** Returns the selected edit time only for a complete date-and-time deadline. */
  private selectedEditTime(): string | undefined {
    return this.editDeadlineDate && this.editDeadlineMode === 'date-time' ? this.editDeadlineTime : undefined;
  }
}
