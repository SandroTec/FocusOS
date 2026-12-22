import { AppData, emptyAppData, localDateKey, SPORTS_HABIT_ID, weekStart } from './data.models';
import { GoalDefinition, GoalInput } from './goal.models';
import { periodRange, shiftDate } from './goal-evaluator';

/** Creates sample activities relative to today, including previous weeks. */
export function demoData(today = new Date()): AppData {
  const date = localDateKey(today);
  const day = (offset: number) => shiftDate(date, -offset);
  const sessions = demoSessions(today);
  const habits: AppData['habits'] = [
    { id: 'habit-reading', name: 'Reading', color: 'violet', archived: false, createdAt: day(30) },
    { id: 'habit-planning', name: 'Daily planning', color: 'mint', archived: false, createdAt: day(30) },
    { id: SPORTS_HABIT_ID, name: 'Sport', color: 'orange', archived: false, createdAt: day(30) },
  ];
  const completions = Array.from({ length: 16 }, (_, i) => ({ id: `completion-${i}`, habitId: habits[i % 2].id, date: day(Math.floor(i / 2)) }));
  const sports = [1, 4, 8, 11, 15].map((offset, i) => ({ id: `sport-${i}`, sport: i % 2 ? 'Running' : 'Strength training', durationMinutes: 45, date: day(offset), intensity: 3, notes: '' }));
  const projects: AppData['projects'] = [
    { id: 'project-1', name: 'Portfolio website', description: 'Build and refine a personal portfolio.', color: '#a78bfa', status: 'Active', createdAt: day(30) },
    { id: 'project-2', name: 'FocusOS', description: 'Explore a productivity dashboard.', color: '#4ad8c0', status: 'Active', createdAt: day(30) },
    { id: 'project-3', name: 'Creative studio', description: 'Design and prototype new ideas.', color: '#f4a65e', status: 'Active', createdAt: day(30) },
    { id: 'project-4', name: 'Learning journal', description: 'Build skills and document progress.', color: '#5bb8ed', status: 'Active', createdAt: day(30) },
    { id: 'project-5', name: 'Angular framework', description: 'Example of a public GitHub repository.', color: '#f27692', status: 'Active', createdAt: day(30), githubUrl: 'https://github.com/angular/angular' },
  ];
  return { ...emptyAppData(), sessions, habits, completions, sports, projects };
}

/** Supplies up to four example weeks without sessions on future dates. */
function demoSessions(today: Date): AppData['sessions'] {
  const monday = localDateKey(weekStart(today));
  return Array.from({ length: 28 }, (_, dayIndex) => {
    const date = shiftDate(monday, dayIndex - 21);
    if (date > localDateKey(today)) return [];
    const durations = dayIndex % 7 < 5 ? [180, 150, 150] : [150, 150];
    return durations.map((minutes, part) => demoSession(date, dayIndex, part, minutes));
  }).flat();
}

/** Removes future sample sessions from a demo created by an older version. */
export function removeFutureDemoSessions(data: AppData, today = new Date()): AppData {
  const lastDay = localDateKey(today);
  return { ...data, sessions: data.sessions.filter(session =>
    !/^session-\d+$/.test(session.id) || localDateKey(new Date(session.startAt)) <= lastDay) };
}

/** Builds one example session with a distinct project and time slot. */
function demoSession(date: string, dayIndex: number, part: number, minutes: number): AppData['sessions'][number] {
  const index = dayIndex * 3 + part;
  const start = new Date(`${date}T${['08:00:00', '11:30:00', '15:00:00'][part]}`);
  const category = index % 4 === 1 ? 'Learning' : index % 4 === 3 ? 'Other' : 'Project';
  return { id: `session-${index}`, title: ['Portfolio design', 'Learn Angular', 'Build a dashboard', 'Research and planning'][index % 4],
    category, ...(category === 'Project' ? { projectId: `project-${dayIndex % 4 + 1}` } : {}),
    startAt: start.toISOString(), endAt: new Date(start.getTime() + minutes * 60000).toISOString(), durationMinutes: minutes, rating: 4, notes: '' };
}

/** Creates goals that evaluate the example activities in the visitor's time zone. */
export function demoGoals(today = new Date()): GoalDefinition[] {
  const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  const effectiveFrom = shiftDate(periodRange('week', today, timeZone).start, -28);
  const examples: GoalInput[] = [
    { title: 'Focus time', domain: 'focus', metric: 'minutes', targetValue: 3000, period: 'week', filters: {}, effectiveFrom, timeZone },
    { title: 'Keep moving', domain: 'sport', metric: 'days', targetValue: 3, period: 'week', filters: {}, effectiveFrom, timeZone },
    { title: 'Portfolio progress', domain: 'focus', metric: 'sessions', targetValue: 3, period: 'week', filters: { project_ids: ['project-1'] }, effectiveFrom, timeZone },
  ];
  return examples.map((item, index) => ({ id: `goal-${index}`, status: 'active', createdAt: effectiveFrom,
    versions: [{ ...item, id: `version-${index}`, revision: 1, effectiveUntil: null }] }));
}
