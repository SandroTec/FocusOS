import { isoWeekNumber, weeksForMonth } from './week-calendar';

/** Verifies that calendar selection always targets full ISO weeks. */
describe('week calendar', () => {
  it('shows complete Monday-to-Sunday rows across month boundaries', () => {
    const weeks = weeksForMonth(2026, 11);
    expect(weeks[0].start).toBe('2026-11-30');
    expect(weeks[0].days.map(day => day.date)).toEqual([
      '2026-11-30', '2026-12-01', '2026-12-02', '2026-12-03',
      '2026-12-04', '2026-12-05', '2026-12-06',
    ]);
    expect(weeks.at(-1)?.start).toBe('2026-12-28');
  });

  it('uses the correct ISO week numbers at the year boundary', () => {
    expect(isoWeekNumber('2026-12-28')).toBe(53);
    expect(isoWeekNumber('2027-01-04')).toBe(1);
  });
});
