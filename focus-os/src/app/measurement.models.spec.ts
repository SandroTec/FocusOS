import { sumMeasurementValues, validMeasurementValue } from './measurement.models';

describe('measurement values', () => {
  it('accepts zero and whole numbers, but no fractions for integers', () => {
    expect(validMeasurementValue('0', 'integer')).toBe(true);
    expect(validMeasurementValue('42', 'integer')).toBe(true);
    expect(validMeasurementValue('1.5', 'integer')).toBe(false);
  });

  it('accepts bounded decimal amounts and rejects negative or invalid input', () => {
    expect(validMeasurementValue('3.5', 'decimal')).toBe(true);
    expect(validMeasurementValue('-1', 'decimal')).toBe(false);
    expect(validMeasurementValue('Infinity', 'decimal')).toBe(false);
    expect(validMeasurementValue('1.1234567', 'decimal')).toBe(false);
  });

  it('sums decimal quantities exactly, including values larger than safe scaled integers', () => {
    expect(sumMeasurementValues(['0.1', '0.2'])).toBe('0.3');
    expect(sumMeasurementValues(['999999999999.999999', '0.000001'])).toBe('1000000000000');
    expect(() => sumMeasurementValues(['-1'])).toThrow();
  });
});
