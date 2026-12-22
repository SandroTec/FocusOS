import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { emptyAppData } from './data.models';
import { FocusStore } from './focus-store.service';
import { FocusTimer } from './focus-timer';
import { MeasurementsService } from './measurements.service';

describe('shared focus timer', () => {
  it('reflects one running and paused session in both views', async () => {
    const data = signal(emptyAppData());
    const store = { data, pauseTimer: vi.fn(async () => data.update(value =>
      ({ ...value, timer: { ...value.timer, status: 'paused', startedAt: null } }))) };
    TestBed.configureTestingModule({ imports: [FocusTimer], providers: [
      { provide: FocusStore, useValue: store },
      { provide: MeasurementsService, useValue: { forProject: () => [], loading: signal(false), error: signal('') } },
    ] });
    const dashboard = TestBed.createComponent(FocusTimer);
    const focus = TestBed.createComponent(FocusTimer);
    data.update(value => ({ ...value, timer: { ...value.timer, title: 'Shared work', status: 'running', startedAt: Date.now() } }));
    dashboard.detectChanges(); focus.detectChanges();
    expect(dashboard.nativeElement.textContent).toContain('Shared work');
    expect(focus.nativeElement.textContent).toContain('Session running');
    dashboard.nativeElement.querySelector('.timer-actions button').click();
    await dashboard.whenStable();
    focus.detectChanges();
    expect(focus.nativeElement.textContent).toContain('Session paused');
    expect(store.pauseTimer).toHaveBeenCalledOnce();
    dashboard.destroy(); focus.destroy();
  });
});
