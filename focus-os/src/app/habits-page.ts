import { Component, computed, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { FocusStore } from './focus-store.service';
import { localDateKey, SPORTS_HABIT_ID } from './data.models';
import { shiftDate } from './goal-evaluator';
import { PeriodSelection } from './period-selection.service';

/** Tracks recurring habits and their weekly completion history. */
@Component({ standalone: true, imports: [FormsModule, RouterLink], templateUrl: './habits-page.html' })
export class HabitsPage {
  protected readonly store = inject(FocusStore);
  protected readonly data = this.store.data;
  protected readonly period = inject(PeriodSelection);
  protected readonly today = localDateKey();
  protected name = '';
  protected color = 'mint';
  protected editingId: string | null = null;
  protected editName = '';
  protected editColor = 'mint';
  protected readonly palette = ['mint', 'cyan', 'violet', 'orange'];
  protected readonly week = computed(() => Array.from({ length: 7 }, (_, index) => {
    const key = shiftDate(this.period.value().start, index);
    const date = new Date(`${key}T12:00:00`);
    return { key, label: new Intl.DateTimeFormat('en-GB', { weekday: 'short' }).format(date),
      day: date.getDate(), future: key > localDateKey() };
  }));
  /** Lists active habits for the habit grid. */
  protected readonly activeHabits = computed(() => this.data().habits.filter(habit => !habit.archived
    && habit.createdAt < this.period.value().endExclusive));
  /** Lists archived habits separately from active habits. */
  protected readonly archivedHabits = computed(() => this.data().habits.filter(habit => habit.archived));
  /** Counts check-ins made within the displayed week. */
  protected readonly completionCount = computed(() => this.weeklyCompletionCount());
  /** Calculates check-ins as a percentage of possible active habit-days. */
  protected readonly completionRate = computed(() => {
    const possible = this.activeHabits().length * this.period.days();
    return possible ? Math.round(this.completionCount() / possible * 100) : 0;
  });
  /** Adds a habit and clears its name field. */
  protected async add(): Promise<void> {
    if (!this.name.trim()) return;
    if (!await this.store.addHabit(this.name, this.color)) return;
    this.name = '';
  }
  /** Checks whether a habit is complete on a given date. */
  protected completed(habitId: string, date: string): boolean {
    if (habitId === SPORTS_HABIT_ID) return this.data().sports.some(item => item.date === date);
    return this.data().completions.some(item => item.habitId === habitId && item.date === date);
  }
  /** Identifies a habit whose check-ins come from the workout log. */
  protected isSportsHabit(habitId: string): boolean { return habitId === SPORTS_HABIT_ID; }
  /** Counts one habit's check-ins across the selected interval. */
  protected habitCount(habitId: string): number {
    if (habitId === SPORTS_HABIT_ID) return new Set(this.data().sports
      .filter(item => this.period.contains(item.date)).map(item => item.date)).size;
    return this.data().completions.filter(item => item.habitId === habitId && this.period.contains(item.date)).length;
  }

  /** Counts normal check-ins and distinct workout days in the current week. */
  private weeklyCompletionCount(): number {
    const data = this.data();
    const visibleIds = new Set(this.activeHabits().map(habit => habit.id));
    const regular = data.completions.filter(item => visibleIds.has(item.habitId) && item.habitId !== SPORTS_HABIT_ID
      && this.period.contains(item.date)).length;
    const sportDates = new Set((visibleIds.has(SPORTS_HABIT_ID) ? data.sports : []).map(item => item.date)
      .filter(date => this.period.contains(date)));
    return regular + sportDates.size;
  }
  /** Opens a habit in the inline editor. */
  protected beginEdit(habit: { id: string; name: string; color: string }): void {
    this.editingId = habit.id;
    this.editName = habit.name;
    this.editColor = habit.color;
  }
  /** Saves a non-empty habit name. */
  protected async saveEdit(id: string): Promise<void> {
    if (!this.editName.trim()) return;
    if (!await this.store.updateHabit(id, this.editName, this.editColor)) return;
    this.editingId = null;
  }
}
