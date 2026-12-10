import { FocusCategory, FocusSession, Habit, HabitCompletion, SportEntry } from './data.models';

export type GoalDomain = 'focus' | 'sport' | 'habit';
export type GoalMetric = 'minutes' | 'sessions' | 'days' | 'completions' | 'measurement';
export type GoalPeriod = 'week' | 'month' | 'once';
export type GoalStatus = 'active' | 'paused' | 'archived';

export interface GoalFilters {
  description?: string;
  focus_category?: FocusCategory;
  sport_name?: string;
  habit_id?: string;
  project_ids?: string[];
  measurement_id?: string;
  measurement_unit?: string;
  every_day?: boolean;
  end_date?: string;
}

export interface GoalVersion {
  id: string;
  revision: number;
  title: string;
  domain: GoalDomain;
  metric: GoalMetric;
  targetValue: number;
  period: GoalPeriod;
  filters: GoalFilters;
  effectiveFrom: string;
  effectiveUntil: string | null;
  timeZone: string;
}

export interface GoalDefinition {
  id: string;
  status: GoalStatus;
  createdAt: string;
  versions: GoalVersion[];
}

export interface GoalInput {
  title: string;
  domain: GoalDomain;
  metric: GoalMetric;
  targetValue: number;
  period: GoalPeriod;
  filters: GoalFilters;
  effectiveFrom: string;
  timeZone: string;
}

export interface GoalActivities {
  sessions: FocusSession[];
  sports: SportEntry[];
  habits: Habit[];
  completions: HabitCompletion[];
}

export interface GoalPeriodRange {
  start: string;
  endExclusive: string;
  label: string;
}

export interface GoalEvaluation {
  version: GoalVersion;
  range: GoalPeriodRange;
  value: number;
  remaining: number;
  percent: number;
  achieved: boolean;
  valueExact?: string;
  remainingExact?: string;
}
