import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { emptyAppData, FocusSession } from './data.models';
import { FocusPage } from './focus-page';
import { FocusStore } from './focus-store.service';
import { MeasurementsService } from './measurements.service';
import { PeriodSelection } from './period-selection.service';

describe('editing timed sessions', () => {
  it('keeps the original seconds when the displayed duration was not edited', async () => {
    const session: FocusSession = { id: 'one', title: 'Focus', category: 'Other', startAt: '2026-01-01T10:00:00Z',
      endAt: '2026-01-01T10:00:41Z', durationMinutes: 41 / 60, durationSeconds: 41, rating: 4, notes: '' };
    const data = signal({ ...emptyAppData(), sessions: [session] });
    const updateSession = vi.fn().mockResolvedValue(true);
    TestBed.configureTestingModule({ imports: [FocusPage], providers: [
      { provide: FocusStore, useValue: { data, updateSession } },
      { provide: PeriodSelection, useValue: { contains: () => true } },
      { provide: MeasurementsService, useValue: { forProject: () => [], definitions: signal([]), loading: signal(false), error: signal('') } },
    ] });
    const fixture = TestBed.createComponent(FocusPage);
    const page = fixture.componentInstance as unknown as { edit(value: FocusSession): void; submitManual(): Promise<void>; manualDuration: number };
    page.edit(session);
    expect(page.manualDuration).toBe(0.68);
    await page.submitManual();
    expect(updateSession).toHaveBeenCalledWith(expect.objectContaining({ durationSeconds: 41, durationMinutes: 41 / 60 }));
    fixture.destroy();
  });
});
