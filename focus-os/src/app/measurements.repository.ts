import { Injectable } from '@angular/core';
import { MeasurementDefinition, ProjectMeasurement, SessionMeasurement } from './measurement.models';
import { SupabaseClientService } from './supabase-client.service';

/** Persists reusable measurement definitions and project/session associations. */
@Injectable({ providedIn: 'root' })
export class MeasurementsRepository {
  constructor(private readonly supabase: SupabaseClientService) {}

  /** Loads all measurement data for the current authenticated user. */
  async load(userId: string): Promise<{ definitions: MeasurementDefinition[]; projects: ProjectMeasurement[]; values: SessionMeasurement[] }> {
    const [definitions, projects, values] = await Promise.all([
      this.read('measurement_definitions', userId), this.read('project_measurements', userId), this.read('focus_session_measurement_values', userId),
    ]);
    return { definitions: definitions.map(row => ({ id: row['id'], name: row['name'], unit: row['unit'],
      numberType: row['number_type'], helpText: row['help_text'], archived: row['archived'] })),
    projects: projects.map(row => ({ projectId: row['project_id'], measurementId: row['measurement_id'], active: row['active'] })),
    values: values.map(row => ({ sessionId: row['session_id'], measurementId: row['measurement_id'], value: String(row['value']) })) };
  }

  /** Loads all pages of one user-owned table. */
  private async read(table: string, userId: string): Promise<Record<string, any>[]> {
    const result: Record<string, any>[] = [];
    const keys = table === 'measurement_definitions' ? ['id'] : table === 'project_measurements' ? ['project_id', 'measurement_id'] : ['session_id', 'measurement_id'];
    for (let offset = 0; ; offset += 500) {
      let query = this.client.from(table).select('*').eq('user_id', userId);
      for (const key of keys) query = query.order(key);
      const { data, error } = await query.range(offset, offset + 499);
      if (error) throw error;
      result.push(...(data ?? []));
      if ((data?.length ?? 0) < 500) return result;
    }
  }

  /** Writes one definition and its project association atomically. */
  async attach(projectId: string, definition: MeasurementDefinition): Promise<void> {
    const { error } = await this.client.rpc('attach_project_measurement', { project_key: projectId,
      definition_record: { id: definition.id, name: definition.name, unit: definition.unit,
        number_type: definition.numberType, help_text: definition.helpText } });
    if (error) throw error;
  }

  /** Enables or disables a project association without deleting historical values. */
  async setActive(userId: string, projectId: string, measurementId: string, active: boolean): Promise<void> {
    const { error } = await this.client.from('project_measurements').update({ active })
      .eq('user_id', userId).eq('project_id', projectId).eq('measurement_id', measurementId);
    if (error) throw error;
  }

  /** Returns the configured public client. */
  private get client() {
    if (!this.supabase.client) throw new Error('Supabase is not configured.');
    return this.supabase.client;
  }
}
