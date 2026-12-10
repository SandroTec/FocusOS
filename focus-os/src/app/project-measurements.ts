import { Component, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MeasurementDefinition, MeasurementNumberType } from './measurement.models';
import { MeasurementsService } from './measurements.service';

/** Edits reusable measurement associations for an existing project. */
@Component({ selector: 'app-project-measurements', standalone: true, imports: [FormsModule], templateUrl: './project-measurements.html' })
export class ProjectMeasurements {
  readonly projectId = input.required<string>();
  protected readonly measurements = inject(MeasurementsService);
  protected selected = '';
  protected name = '';
  protected unit = '';
  protected helpText = '';
  protected numberType: MeasurementNumberType = 'integer';
  protected readonly busy = signal(false);
  protected readonly error = signal('');

  /** Returns available definitions not currently active for this project. */
  protected available(): MeasurementDefinition[] {
    const active = new Set(this.measurements.forProject(this.projectId()).map(item => item.id));
    return this.measurements.definitions().filter(item => !item.archived && !active.has(item.id));
  }

  /** Associates a reusable definition with the project. */
  protected async reuse(): Promise<void> {
    const item = this.available().find(value => value.id === this.selected);
    if (!item) return;
    await this.run(() => this.measurements.attach(this.projectId(), item));
    this.selected = '';
  }

  /** Creates a definition and associates it with the project. */
  protected async create(): Promise<void> {
    if (!this.name.trim() || !this.unit.trim()) return;
    const definition: MeasurementDefinition = { id: crypto.randomUUID(), name: this.name.trim(), unit: this.unit.trim(),
      helpText: this.helpText.trim(), numberType: this.numberType, archived: false };
    if (await this.run(() => this.measurements.attach(this.projectId(), definition))) {
      this.name = ''; this.unit = ''; this.helpText = ''; this.numberType = 'integer';
    }
  }

  /** Deactivates a project association without removing recorded values. */
  protected async deactivate(id: string): Promise<void> {
    await this.run(() => this.measurements.setActive(this.projectId(), id, false));
  }

  /** Reports operation errors without closing the editor. */
  private async run(action: () => Promise<void>): Promise<boolean> {
    this.busy.set(true); this.error.set('');
    try { await action(); return true; }
    catch { this.error.set('Could not save this measurement. Please try again.'); return false; }
    finally { this.busy.set(false); }
  }
}
