import { TestBed } from '@angular/core/testing';
import { signal } from '@angular/core';
import { AuthService } from './auth.service';
import { GoalsRepository } from './goals-repository.service';
import { GoalsStore } from './goals-store.service';
import { clearDemoData, readDemo } from './demo-storage';
import { demoGoals } from './demo-data';

describe('interactive demo goals', () => {
  it('creates and links goals locally without calling Supabase', async () => {
    clearDemoData();
    const repository = { create: vi.fn(), linkProject: vi.fn() };
    TestBed.configureTestingModule({ providers: [GoalsStore,
      { provide: AuthService, useValue: { ready: signal(true), user: signal(null), demo: signal(true) } },
      { provide: GoalsRepository, useValue: repository }] });
    const store = TestBed.inject(GoalsStore);
    TestBed.tick();
    const goal = store.goals().find(item => item.versions[0].filters.project_ids?.length)!;
    expect(await store.linkProject(goal.id, 'project-2')).toBe(true);
    expect(store.goals().find(item => item.id === goal.id)?.versions.at(-1)?.filters.project_ids).toContain('project-2');
    const version = goal.versions[0];
    expect(await store.create({ ...version, title: 'Demo goal' })).toBe(true);
    expect(readDemo('goals', demoGoals).some(item => item.versions[0].title === 'Demo goal')).toBe(true);
    expect(repository.create).not.toHaveBeenCalled();
    expect(repository.linkProject).not.toHaveBeenCalled();
    clearDemoData();
  });
});
