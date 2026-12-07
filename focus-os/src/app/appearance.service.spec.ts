import { defaultProfile, safeProfile } from './appearance.service';

/** Ensures stored appearance values cannot introduce invalid CSS or profile state. */
describe('appearance profiles', () => {
  it('uses defaults for malformed or missing preferences', () => {
    expect(safeProfile(null, 1)).toEqual(defaultProfile(1));
    const profile = safeProfile({ name: '', theme: 'unknown', chart: 'unknown', primary: 'red', secondary: '#123456' }, 0);
    expect(profile).toEqual({ ...defaultProfile(0), secondary: '#123456' });
  });

  it('preserves valid light and bar preferences', () => {
    const profile = { ...defaultProfile(0), name: 'Day', theme: 'light', chart: 'bar', primary: '#123abc', secondary: '#abcdef' };
    expect(safeProfile(profile, 0)).toEqual(profile);
  });
});
