import { emptyAppData, FocusSession } from './data.models';
import { evaluateGoal, oneTimeRange, periodRangeFromDate, versionForPeriod } from './goal-evaluator';
import { GoalDefinition, GoalVersion } from './goal.models';

/** Supplies a focus activity for a selected project and date. */
function session(id: string, projectId: string, day: string, value: string): FocusSession {
  return { id, title: id, projectId, category: 'Project', startAt: `${day}T12:00:00Z`, endAt: `${day}T12:30:00Z`,
    durationMinutes: 30, rating: 4, notes: '', measurements: { pages: value } };
}

describe('goal evaluation for linked projects', () => {
  const base: GoalVersion = { id: 'v1', revision: 1, title: 'Reading', domain: 'focus', metric: 'measurement', targetValue: 1,
    period: 'month', filters: { project_ids: ['a', 'b'], measurement_id: 'pages' }, effectiveFrom: '2026-02-01', effectiveUntil: null, timeZone: 'UTC' };

  it('only adds selected projects and includes fractional measurements', () => {
    const data = emptyAppData();
    data.sessions = [session('1', 'a', '2026-02-01', '0.1'), session('2', 'b', '2026-02-01', '0.2'), session('3', 'c', '2026-02-01', '5')];
    expect(evaluateGoal(base, data, periodRangeFromDate('month', '2026-02-03')).value).toBe(0.3);
  });

  it('counts shared days once and derives an every-day target from the month', () => {
    const data = emptyAppData();
    data.sessions = [session('1', 'a', '2026-02-01', '1'), session('2', 'b', '2026-02-01', '1')];
    const result = evaluateGoal({ ...base, metric: 'days', filters: { project_ids: ['a', 'b'], every_day: true } }, data,
      periodRangeFromDate('month', '2026-02-03'));
    expect(result.value).toBe(1);
    expect(result.version.targetValue).toBe(28);
  });

  it('limits one-time goals to their start and inclusive deadline', () => {
    const goal: GoalDefinition = { id: 'g', status: 'active', createdAt: '', versions: [{ ...base, period: 'once',
      effectiveFrom: '2026-02-10', filters: { end_date: '2026-02-20' } }] };
    expect(oneTimeRange(goal, '2026-02-09')).toBeNull();
    expect(oneTimeRange(goal, '2026-02-15')?.endExclusive).toBe('2026-02-16');
    expect(oneTimeRange(goal, '2026-02-28')?.endExclusive).toBe('2026-02-21');
  });

  it('uses the goal version that covers the selected historical period', () => {
    const goal: GoalDefinition = { id: 'g', status: 'active', createdAt: '', versions: [
      { ...base, effectiveFrom: '2026-01-01', effectiveUntil: '2026-01-31', filters: { project_ids: ['a'] } },
      { ...base, id: 'v2', revision: 2, effectiveFrom: '2026-02-01', filters: { project_ids: ['a', 'b'] } },
    ] };
    expect(versionForPeriod(goal, periodRangeFromDate('month', '2026-01-10'))?.filters.project_ids).toEqual(['a']);
    expect(versionForPeriod(goal, periodRangeFromDate('month', '2026-02-10'))?.filters.project_ids).toEqual(['a', 'b']);
  });

  it('compares precise decimal measurement totals without floating-point errors', () => {
    const data = emptyAppData();
    data.sessions = [session('1', 'a', '2026-02-01', '0.1'), session('2', 'b', '2026-02-01', '0.2')];
    const result = evaluateGoal({ ...base, targetValue: 0.3 }, data, periodRangeFromDate('month', '2026-02-03'));
    expect(result.valueExact).toBe('0.3');
    expect(result.remainingExact).toBe('0');
    expect(result.achieved).toBe(true);
  });
});
