import { formatMinutes } from './duration-format';

describe('duration display', () => {
  it('rounds accumulated minutes without floating-point tails', () => {
    expect(formatMinutes(525.6833333333334)).toBe('8h 46m');
    expect(formatMinutes(59.6)).toBe('1h 0m');
    expect(formatMinutes(0.6833333333333)).toBe('<1m');
    expect(formatMinutes(0.2, 'compact')).toBe('<1 min');
    expect(formatMinutes(0, 'compact')).toBe('0 min');
  });
});
