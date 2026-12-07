import { Component, effect, inject, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AppearanceProfile, AppearanceService, CHART_DEFAULTS, DEFAULT_COLORS, standardProfile } from './appearance.service';

/** Edits one of the user's three appearance profiles. */
@Component({ standalone: true, selector: 'app-appearance-settings', imports: [FormsModule], templateUrl: './appearance-settings.html', styleUrl: './appearance-settings.scss' })
export class AppearanceSettings {
  protected readonly appearance = inject(AppearanceService);
  protected slot = 3;
  protected draft: AppearanceProfile = standardProfile();
  protected readonly busy = signal(false);
  protected readonly message = signal('');
  protected readonly error = signal('');

  constructor() {
    effect(() => {
      const profiles = this.appearance.profiles();
      const active = this.appearance.active();
      untracked(() => { this.slot = active; this.draft = active === 3 ? standardProfile() : { ...profiles[active] }; });
    });
  }

  /** Loads another saved slot into the editable preview. */
  protected selectSlot(slot: number): void {
    this.slot = slot;
    this.draft = slot === 3 ? standardProfile() : { ...this.appearance.profiles()[slot] };
    this.message.set(''); this.error.set('');
  }

  /** Restores the default accent colors for the selected theme. */
  protected resetColors(): void {
    [this.draft.primary, this.draft.secondary] = DEFAULT_COLORS[this.draft.theme];
    Object.assign(this.draft, CHART_DEFAULTS);
  }

  /** Restores one default accent color. */
  protected resetColor(index: 0 | 1): void {
    if (index === 0) this.draft.primary = DEFAULT_COLORS[this.draft.theme][0];
    else this.draft.secondary = DEFAULT_COLORS[this.draft.theme][1];
  }
  /** Restores one category color. */
  protected resetChartColor(key: 'project' | 'learning' | 'other'): void { this.draft[key] = CHART_DEFAULTS[key]; }

  /** Saves the draft and selects it as the active profile. */
  protected async save(): Promise<void> {
    this.busy.set(true); this.error.set(''); this.message.set('');
    try { await this.appearance.save(this.slot, this.draft); this.message.set('Appearance saved and applied.'); }
    catch (error) { this.error.set(this.saveError(error)); }
    finally { this.busy.set(false); }
  }

  /** Explains a missing database constraint update without hiding other errors. */
  private saveError(error: unknown): string {
    const code = error && typeof error === 'object' && 'code' in error ? error.code : null;
    if (this.slot === 3 && code === '23514') return 'The Standard profile requires the latest database migration. Please contact the app administrator.';
    return 'Could not save appearance. Check your connection and try again.';
  }
}
