import { demoData, demoGoals, removeFutureDemoSessions } from './demo-data';
import { evaluateGoal, periodRangeFromDate, shiftDate } from './goal-evaluator';
import { localDateKey } from './data.models';

describe('demo workspace', () => {
  it('creates recent example activities and goals that evaluate those activities', () => {
    const now = new Date(2026, 11, 16, 12);
    const data = demoData(now);
    const goal = demoGoals(now)[0].versions[0];
    const range = periodRangeFromDate('week', localDateKey(now));
    expect(data.projects.length).toBeGreaterThan(0);
    expect(data.sports.length).toBeGreaterThan(0);
    expect(evaluateGoal(goal, data, range).value).toBeGreaterThan(0);
  });

  it('shows only past and current days while previous weeks retain 50 hours', () => {
    const now = new Date(2026, 11, 14, 12);
    const data = demoData(now);
    const range = periodRangeFromDate('week', localDateKey(now));
    const version = demoGoals(now)[0].versions[0];
    expect(evaluateGoal(version, data, range).value).toBe(480);
    const previous = periodRangeFromDate('week', shiftDate(range.start, -7));
    expect(evaluateGoal(version, data, previous).value).toBe(3000);
    expect(data.sessions.every(item => localDateKey(new Date(item.startAt)) <= localDateKey(now))).toBe(true);
  });

  it('removes old future sample sessions without deleting visitor entries', () => {
    const now = new Date(2026, 11, 14, 12);
    const data = demoData(now);
    const future = { ...data.sessions[0], startAt: '2026-12-20T12:00:00Z' };
    data.sessions.push({ ...future, id: 'session-99' }, { ...future, id: 'visitor-created' });
    const result = removeFutureDemoSessions(data, now);
    expect(result.sessions.some(item => item.id === 'session-99')).toBe(false);
    expect(result.sessions.some(item => item.id === 'visitor-created')).toBe(true);
  });
});
