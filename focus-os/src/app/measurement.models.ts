/** Numeric format used by a reusable project measurement. */
export type MeasurementNumberType = 'integer' | 'decimal';

/** A user-owned measurement that can be shared by multiple projects. */
export interface MeasurementDefinition {
  id: string;
  name: string;
  unit: string;
  numberType: MeasurementNumberType;
  helpText: string;
  archived: boolean;
}

/** Associates a reusable measurement with one project. */
export interface ProjectMeasurement {
  projectId: string;
  measurementId: string;
  active: boolean;
}

/** A measured amount recorded for a single focus session. */
export interface SessionMeasurement {
  sessionId: string;
  measurementId: string;
  value: string;
}

/** Validates a non-negative, finite amount without losing decimal precision. */
export function validMeasurementValue(value: string, type: MeasurementNumberType): boolean {
  const pattern = type === 'integer' ? /^\d{1,12}$/ : /^\d{1,12}(?:\.\d{1,6})?$/;
  return pattern.test(value);
}

/** Adds validated amounts using fixed-point integers to avoid floating-point rounding. */
export function sumMeasurementValues(values: string[]): string {
  const scale = 1_000_000n;
  const total = values.reduce((sum, value) => sum + measurementMicrounits(value), 0n);
  const fraction = String(total % scale).padStart(6, '0').replace(/0+$/, '');
  return String(total / scale) + (fraction ? `.${fraction}` : '');
}

/** Converts a decimal string to a fixed six-place integer. */
function measurementMicrounits(value: string): bigint {
  if (!validMeasurementValue(value, 'decimal')) throw new Error('Invalid measurement value.');
  const [whole, fraction = ''] = value.split('.');
  return BigInt(whole) * 1_000_000n + BigInt(fraction.padEnd(6, '0'));
}
