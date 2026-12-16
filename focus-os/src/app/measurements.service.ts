import { effect, inject, Injectable, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { MeasurementDefinition, ProjectMeasurement, SessionMeasurement } from './measurement.models';
import { MeasurementsRepository } from './measurements.repository';
import { readDemo, writeDemo } from './demo-storage';

/** Keeps account-specific measurement data separate from focus state. */
@Injectable({ providedIn: 'root' })
export class MeasurementsService {
  private readonly auth = inject(AuthService);
  private readonly repository = inject(MeasurementsRepository);
  readonly definitions = signal<MeasurementDefinition[]>([]);
  readonly projects = signal<ProjectMeasurement[]>([]);
  readonly values = signal<SessionMeasurement[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');
  private userId: string | null | undefined;
  private version = 0;

  constructor() { effect(() => this.userChanged(this.auth.ready(), this.auth.demo() ? '__demo__' : this.auth.user()?.id ?? null)); }

  /** Finds the currently active definitions for a project. */
  forProject(projectId: string): MeasurementDefinition[] {
    const ids = new Set(this.projects().filter(item => item.projectId === projectId && item.active).map(item => item.measurementId));
    return this.definitions().filter(item => ids.has(item.id) && !item.archived);
  }

  /** Creates or reuses a definition and attaches it to one project. */
  async attach(projectId: string, definition: MeasurementDefinition): Promise<void> {
    if (this.auth.demo()) { this.attachDemo(projectId, definition); return; }
    if (!this.userId || this.loading()) throw new Error('Measurements are not ready.');
    await this.repository.attach(projectId, definition);
    await this.refresh();
  }

  /** Changes a project's measurement availability. */
  async setActive(projectId: string, measurementId: string, active: boolean): Promise<void> {
    if (this.auth.demo()) {
      this.projects.update(items => items.map(item => item.projectId === projectId && item.measurementId === measurementId ? { ...item, active } : item));
      writeDemo('projects', this.projects()); return;
    }
    if (!this.userId || this.loading()) throw new Error('Measurements are not ready.');
    await this.repository.setActive(this.userId, projectId, measurementId, active);
    await this.refresh();
  }

  /** Reloads the signed-in user's data after a successful mutation. */
  async refresh(): Promise<void> {
    if (this.auth.demo()) return;
    const id = this.userId;
    if (id) await this.load(id, this.version);
  }

  /** Clears state on account changes and starts a fresh load. */
  private userChanged(ready: boolean, id: string | null): void {
    if (!ready || id === this.userId) return;
    this.userId = id; this.version++;
    this.definitions.set([]); this.projects.set([]); this.values.set([]); this.error.set('');
    if (id === '__demo__') {
      this.definitions.set(readDemo('definitions', () => [])); this.projects.set(readDemo('projects', () => []));
      this.loading.set(false); return;
    }
    if (id) void this.load(id, this.version); else this.loading.set(false);
  }

  /** Ignores stale responses after a user switch. */
  private async load(id: string, version: number): Promise<void> {
    this.loading.set(true);
    try {
      const data = await this.repository.load(id);
      if (version !== this.version) return;
      this.definitions.set(data.definitions); this.projects.set(data.projects); this.values.set(data.values); this.error.set('');
    } catch (error) {
      if (version === this.version) this.error.set(error instanceof Error ? error.message : 'Could not load measurements.');
    } finally { if (version === this.version) this.loading.set(false); }
  }

  /** Adds a measurement to the temporary demo workspace. */
  private attachDemo(projectId: string, definition: MeasurementDefinition): void {
    if (!this.definitions().some(item => item.id === definition.id)) this.definitions.update(items => [...items, definition]);
    this.projects.update(items => [...items.filter(item => item.projectId !== projectId || item.measurementId !== definition.id),
      { projectId, measurementId: definition.id, active: true }]);
    writeDemo('definitions', this.definitions()); writeDemo('projects', this.projects());
  }
}
