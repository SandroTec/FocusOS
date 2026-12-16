import { effect, Injectable, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { dateKeyInZone, periodRange, shiftDate } from './goal-evaluator';
import { GoalDefinition, GoalInput } from './goal.models';
import { GoalsRepository } from './goals-repository.service';
import { demoGoals } from './demo-data';
import { readDemo, writeDemo } from './demo-storage';

/** Keeps goal definitions in sync with the signed-in account. */
@Injectable({ providedIn: 'root' })
export class GoalsStore {
  readonly goals = signal<GoalDefinition[]>([]);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly error = signal('');
  private activeUserId: string | null | undefined;
  private loadVersion = 0;

  constructor(private readonly auth: AuthService, private readonly repository: GoalsRepository) {
    effect(() => this.onAuthChange(this.auth.ready(), this.auth.demo() ? '__demo__' : this.auth.user()?.id ?? null));
  }

  /** Creates a goal with its first immutable effective-dated definition. */
  create(input: GoalInput): Promise<boolean> {
    if (this.auth.demo()) {
      const id = crypto.randomUUID();
      return this.saveDemo([...this.goals(), { id, status: 'active', createdAt: new Date().toISOString(),
        versions: [{ ...input, id: crypto.randomUUID(), revision: 1, effectiveUntil: null }] }]);
    }
    return this.mutate(() => this.repository.create(input));
  }

  /** Schedules a new version while preserving the current period's definition. */
  revise(goal: GoalDefinition, input: GoalInput): Promise<boolean> {
    const current = goal.versions.at(-1);
    if (!current) return Promise.resolve(false);
    if (this.auth.demo()) return this.reviseDemo(goal, input);
    if (current.period === 'once') return this.mutate(() => this.repository.revise(goal.id, { ...input, period: 'once', effectiveFrom: current.effectiveFrom }));
    const range = periodRange(current.period, new Date(), current.timeZone);
    return this.mutate(() => this.repository.revise(goal.id, { ...input, period: current.period, effectiveFrom: range.endExclusive }));
  }

  /** Pauses, resumes, or archives one goal. */
  setStatus(id: string, status: GoalDefinition['status']): Promise<boolean> {
    if (this.auth.demo()) return this.saveDemo(this.goals().map(goal => goal.id === id ? { ...goal, status } : goal));
    const userId = this.activeUserId;
    if (!userId) return Promise.resolve(false);
    return this.mutate(() => this.repository.setStatus(userId, id, status));
  }

  /** Reloads goals after an atomic project creation changes their project links. */
  async refresh(): Promise<void> {
    if (this.auth.demo()) return;
    if (this.activeUserId) await this.load(this.activeUserId, this.loadVersion);
  }

  /** Adds a project to the active period of a goal. */
  linkProject(goalId: string, projectId: string): Promise<boolean> {
    if (this.auth.demo()) return this.linkDemoProject(goalId, projectId);
    return this.mutate(() => this.repository.linkProject(goalId, projectId));
  }

  /** Refreshes definitions after authentication changes or a successful write. */
  private async load(userId: string | null, version: number): Promise<void> {
    if (userId === '__demo__') { this.goals.set(readDemo('goals', demoGoals)); this.loading.set(false); return; }
    if (!userId) { this.goals.set([]); this.loading.set(false); return; }
    this.loading.set(true);
    try {
      let goals = await this.repository.load(userId);
      if (!goals.length) goals = await this.createDefaults(userId);
      if (version === this.loadVersion) this.goals.set(goals);
    } catch (error) { if (version === this.loadVersion) this.error.set(this.message(error)); }
    finally { if (version === this.loadVersion) this.loading.set(false); }
  }

  /** Creates weekly learning and movement targets for a new account. */
  private async createDefaults(userId: string): Promise<GoalDefinition[]> {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
    const today = new Date();
    const week = periodRange('week', today, zone).start;
    const defaults: GoalInput[] = [
      { title: 'Learning', domain: 'focus', metric: 'minutes', targetValue: 300, period: 'week', filters: { focus_category: 'Learning' }, effectiveFrom: week, timeZone: zone },
      { title: 'Movement', domain: 'sport', metric: 'minutes', targetValue: 180, period: 'week', filters: {}, effectiveFrom: week, timeZone: zone },
    ];
    await this.repository.seedDefaults(defaults);
    return this.repository.load(userId);
  }

  /** Serializes a write and reloads the committed goal records. */
  private async mutate(write: () => Promise<void>): Promise<boolean> {
    const userId = this.activeUserId;
    if (!userId || this.loading() || this.saving()) return false;
    this.saving.set(true);
    this.error.set('');
    try { await write(); await this.load(userId, this.loadVersion); return true; }
    catch (error) { this.error.set(this.message(error)); return false; }
    finally { this.saving.set(false); }
  }

  /** Clears old account data and loads the newly authenticated user's goals. */
  private onAuthChange(ready: boolean, userId: string | null): void {
    if (!ready || userId === this.activeUserId) return;
    this.activeUserId = userId;
    this.goals.set([]);
    this.error.set('');
    void this.load(userId, ++this.loadVersion);
  }

  /** Converts thrown values into a readable page-level error. */
  private message(error: unknown): string {
    return error instanceof Error ? error.message : 'The goal could not be saved. Check your connection and try again.';
  }

  /** Saves goal changes only for the current demo tab. */
  private saveDemo(goals: GoalDefinition[]): Promise<boolean> {
    this.goals.set(goals); this.error.set(''); writeDemo('goals', goals); return Promise.resolve(true);
  }

  /** Revises a goal while keeping completed recurring periods intact. */
  private reviseDemo(goal: GoalDefinition, input: GoalInput): Promise<boolean> {
    const current = goal.versions.at(-1)!;
    if (current.period === 'once') {
      return this.replaceDemo(goal, goal.versions.map(v => v.id === current.id ? { ...v, ...input, effectiveFrom: v.effectiveFrom } : v));
    }
    const next = periodRange(current.period, new Date(), current.timeZone).endExclusive;
    const active = goal.versions.find(v => v.effectiveFrom <= dateKeyInZone(new Date(), v.timeZone)
      && (!v.effectiveUntil || v.effectiveUntil >= dateKeyInZone(new Date(), v.timeZone)));
    const boundary = periodRange(current.period, new Date(), current.timeZone).start;
    const versions = goal.versions.filter(v => v.effectiveFrom < next).flatMap(v => {
      if (v.id !== active?.id) return [v];
      const filters = { ...v.filters, project_ids: input.filters.project_ids ?? [] };
      const revised = { ...v, filters, effectiveUntil: shiftDate(next, -1) };
      return v.effectiveFrom < boundary ? [{ ...v, effectiveUntil: shiftDate(boundary, -1) },
        { ...revised, id: crypto.randomUUID(), revision: Math.max(...goal.versions.map(x => x.revision)) + 1, effectiveFrom: boundary }] : [revised];
    });
    versions.push({ ...input, id: crypto.randomUUID(), revision: Math.max(...goal.versions.map(v => v.revision), ...versions.map(v => v.revision)) + 1,
      effectiveFrom: next, effectiveUntil: null });
    return this.replaceDemo(goal, versions);
  }

  /** Links a project from the beginning of the current goal period. */
  private linkDemoProject(id: string, projectId: string): Promise<boolean> {
    const goal = this.goals().find(item => item.id === id);
    const version = goal?.versions.find(v => v.effectiveFrom <= dateKeyInZone(new Date(), v.timeZone)
      && (!v.effectiveUntil || v.effectiveUntil >= dateKeyInZone(new Date(), v.timeZone)));
    if (!goal || !version) return Promise.resolve(false);
    const ids = version.filters.project_ids;
    if (!ids?.length || ids.includes(projectId)) return Promise.resolve(true);
    const boundary = version.period === 'once' ? version.effectiveFrom : periodRange(version.period, new Date(), version.timeZone).start;
    const updated = { ...version, filters: { ...version.filters, project_ids: [...ids, projectId] } };
    const versions = goal.versions.flatMap(v => v.id !== version.id ? [v] : v.effectiveFrom < boundary
      ? [{ ...v, effectiveUntil: shiftDate(boundary, -1) }, { ...updated, id: crypto.randomUUID(), revision: Math.max(...goal.versions.map(x => x.revision)) + 1, effectiveFrom: boundary }] : [updated]);
    return this.replaceDemo(goal, versions.map(v => v.effectiveFrom > boundary && v.filters.project_ids?.length
      && !v.filters.project_ids.includes(projectId)
      ? { ...v, filters: { ...v.filters, project_ids: [...v.filters.project_ids, projectId] } } : v));
  }

  /** Replaces one goal's versions in the temporary workspace. */
  private replaceDemo(goal: GoalDefinition, versions: GoalDefinition['versions']): Promise<boolean> {
    return this.saveDemo(this.goals().map(item => item.id === goal.id ? { ...item, versions } : item));
  }
}
