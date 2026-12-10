import { FocusSession } from './data.models';
import { projectGoalSessions, projectGoalValue } from './project-goal-evaluator';

/** Builds a minimal session for project-goal evaluation. */
function session(id: string, projectId: string, startAt: string, value?: string): FocusSession {
  return { id, title: id, projectId, startAt, endAt: startAt, category: 'Project', durationMinutes: 30,
    rating: 4, notes: '', measurements: value === undefined ? {} : { pages: value } };
}

describe('project goal evaluation', () => {
  const sessions = [session('a', 'one', '2026-12-01T10:00:00Z', '0.1'),
    session('b', 'two', '2026-12-01T11:00:00Z', '0.2'), session('c', 'three', '2026-12-02T10:00:00Z', '9')];

  it('sums only linked projects and counts shared days once', () => {
    const selected = projectGoalSessions(sessions, ['one', 'two'], '2026-12-01', '2027-01-01', 'Europe/Berlin');
    expect(projectGoalValue(selected, 'measurement', 'Europe/Berlin', 'pages')).toBe('0.3');
    expect(projectGoalValue(selected, 'days', 'Europe/Berlin')).toBe('1');
    expect(projectGoalValue(selected, 'minutes', 'Europe/Berlin')).toBe('60');
  });

  it('uses the goal time zone and an exclusive period end', () => {
    const nearMidnight = [session('d', 'one', '2026-11-30T23:30:00Z')];
    expect(projectGoalSessions(nearMidnight, [], '2026-12-01', '2026-12-02', 'Europe/Berlin')).toHaveLength(1);
    expect(projectGoalSessions(nearMidnight, [], '2026-12-02', '2026-12-03', 'Europe/Berlin')).toHaveLength(0);
  });
});
