import { FocusSession } from './data.models';
import { dateKeyInZone } from './goal-evaluator';
import { sumMeasurementValues } from './measurement.models';

/** Supported aggregations over linked project sessions. */
export type ProjectGoalMeasure = 'minutes' | 'sessions' | 'days' | 'measurement';

/** Selects activities whose local date and project match a goal period. */
export function projectGoalSessions(sessions: FocusSession[], projectIds: string[], start: string, endExclusive: string, timeZone: string): FocusSession[] {
  const projects = new Set(projectIds);
  return sessions.filter(session => {
    const date = dateKeyInZone(new Date(session.startAt), timeZone);
    return date >= start && date < endExclusive && (!projects.size || (!!session.projectId && projects.has(session.projectId)));
  });
}

/** Evaluates one measurement from already selected sessions. */
export function projectGoalValue(sessions: FocusSession[], metric: ProjectGoalMeasure, timeZone: string, measurementId = ''): string {
  if (metric === 'sessions') return String(sessions.length);
  if (metric === 'days') return String(new Set(sessions.map(session => dateKeyInZone(new Date(session.startAt), timeZone))).size);
  if (metric === 'minutes') return String(sessions.reduce((sum, session) => sum + session.durationMinutes, 0));
  return sumMeasurementValues(sessions.flatMap(session => session.measurements?.[measurementId] === undefined
    ? [] : [session.measurements[measurementId]]));
}
