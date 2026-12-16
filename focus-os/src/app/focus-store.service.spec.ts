import { emptyAppData, SPORTS_HABIT_ID } from './data.models';
import { parseLegacyData } from './focus-store.service';
import { FocusStore } from './focus-store.service';
import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AuthService } from './auth.service';
import { FocusRepository } from './focus-repository.service';

/** Verifies LocalStorage migration parsing and generated habit behavior. */
describe('parseLegacyData', () => {
  /** Rejects values that cannot represent an application snapshot. */
  it('returns null for invalid snapshots', () => {
    expect(parseLegacyData(null)).toBeNull();
    expect(parseLegacyData('not data')).toBeNull();
  });

  /** Preserves sessions awaiting rating during the legacy import. */
  it('restores the pending review as an unrated session', () => {
    const data = {
      ...emptyAppData(),
      pendingSession: {
        id: 'session-1', title: 'Writing', category: 'Deep Work', startAt: '2026-10-20T09:00:00Z',
        endAt: '2026-10-20T09:30:00Z', durationMinutes: 30, notes: '',
      },
    };

    const migrated = parseLegacyData(data);

    expect(migrated?.sessions[0].rating).toBe(0);
    expect(migrated?.pendingSession?.id).toBe('session-1');
    expect(migrated?.sessions[0].category).toBe('Other');
    expect('isDeepWork' in (migrated?.sessions[0] ?? {})).toBe(false);
  });

  /** Adds the generated Sport habit when importing workout history. */
  it('creates one auto-tracked Sport habit for imported workouts', () => {
    const data = emptyAppData();
    data.sports = [{ id: 'sport-1', sport: 'Running', durationMinutes: 30, date: '2026-10-20', intensity: 3, notes: '' }];

    const migrated = parseLegacyData(data);

    expect(migrated?.habits.filter(item => item.id === SPORTS_HABIT_ID)).toHaveLength(1);
    expect(migrated?.habits.find(item => item.id === SPORTS_HABIT_ID)?.name).toBe('Sport');
  });
});

describe('interactive demo', () => {
  it('keeps activity changes in the demo without sending them to Supabase', async () => {
    const repository = { saveDiff: vi.fn() };
    TestBed.configureTestingModule({ providers: [FocusStore,
      { provide: AuthService, useValue: { ready: signal(true), user: signal(null), demo: signal(true) } },
      { provide: FocusRepository, useValue: repository }] });
    const store = TestBed.inject(FocusStore);
    const saved = await store.addSport({ sport: 'Running', durationMinutes: 30, date: '2026-12-16', intensity: 3, notes: '' });
    expect(saved).toBe(true);
    expect(repository.saveDiff).not.toHaveBeenCalled();
    expect(store.data().sports.some(item => item.sport === 'Running')).toBe(true);
  });
});
