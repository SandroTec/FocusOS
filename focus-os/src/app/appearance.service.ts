import { effect, inject, Injectable, signal } from '@angular/core';
import { AuthService } from './auth.service';
import { SupabaseClientService } from './supabase-client.service';
import { readDemo, writeDemo } from './demo-storage';

export interface AppearanceProfile { name: string; theme: 'dark' | 'light'; primary: string; secondary: string; chart: 'donut' | 'bar'; project: string; learning: string; other: string; }
export const CHART_DEFAULTS = { project: '#9b83ff', learning: '#43cae8', other: '#64717c' } as const;
export const DEFAULT_COLORS = { dark: ['#48dabb', '#60d3aa'], light: ['#087f6c', '#376bce'] } as const;

/** Supplies a fresh default profile for one slot. */
export function defaultProfile(slot: number): AppearanceProfile {
  return { name: `Profile ${slot + 1}`, theme: 'dark', primary: DEFAULT_COLORS.dark[0], secondary: DEFAULT_COLORS.dark[1], chart: 'donut', ...CHART_DEFAULTS };
}
/** Supplies the built-in profile without using a custom slot. */
export function standardProfile(): AppearanceProfile { return { ...defaultProfile(0), name: 'Standard' }; }

/** Validates server data before applying it as CSS or displaying it. */
export function safeProfile(value: unknown, slot: number): AppearanceProfile {
  const fallback = defaultProfile(slot);
  if (!value || typeof value !== 'object') return fallback;
  const item = value as Record<string, unknown>;
  const color = (v: unknown, d: string) => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : d;
  return { name: typeof item['name'] === 'string' ? item['name'].trim().slice(0, 40) || fallback.name : fallback.name,
    theme: item['theme'] === 'light' ? 'light' : 'dark', chart: item['chart'] === 'bar' ? 'bar' : 'donut',
    primary: color(item['primary'], fallback.primary), secondary: color(item['secondary'], fallback.secondary),
    project: color(item['project'], fallback.project), learning: color(item['learning'], fallback.learning), other: color(item['other'], fallback.other) };
}

/** Loads and saves account-owned appearance profiles. */
@Injectable({ providedIn: 'root' })
export class AppearanceService {
  private readonly auth = inject(AuthService);
  private readonly supabase = inject(SupabaseClientService);
  readonly profiles = signal<AppearanceProfile[]>([0, 1, 2].map(defaultProfile));
  readonly active = signal(3);
  /** Returns the selected profile, including the built-in standard. */
  current(): AppearanceProfile { return this.active() === 3 ? standardProfile() : this.profiles()[this.active()]; }
  readonly loading = signal(false);
  readonly error = signal('');
  private currentUser: string | null = null;
  private loadVersion = 0;

  constructor() { effect(() => this.userChanged(this.auth.demo() ? '__demo__' : this.auth.user()?.id ?? null)); }

  /** Clears the previous user's preferences before loading the next account. */
  private userChanged(id: string | null): void {
    if (id === this.currentUser) return;
    this.currentUser = id;
    this.loadVersion++;
    this.profiles.set([0, 1, 2].map(defaultProfile));
    this.active.set(3);
    this.error.set('');
    this.loading.set(false);
    this.apply(standardProfile());
    if (id === '__demo__') {
      const state = readDemo('appearance', () => ({ active: 3, profiles: [0, 1, 2].map(defaultProfile) }));
      this.profiles.set(state.profiles); this.active.set(state.active); this.apply(this.current()); return;
    }
    if (id && this.supabase.client) void this.load(id);
    else if (id) this.error.set('Appearance settings could not be loaded.');
  }

  /** Loads preferences without applying stale results after an account switch. */
  private async load(id: string): Promise<void> {
    const version = this.loadVersion;
    this.loading.set(true);
    const result = await this.supabase.client!.from('appearance_preferences').select('active_slot, profiles').eq('user_id', id).maybeSingle();
    if (id !== this.currentUser || version !== this.loadVersion) return;
    this.loading.set(false);
    if (result.error) { this.error.set('Appearance settings could not be loaded.'); return; }
    if (!result.data) return;
    const raw = Array.isArray(result.data.profiles) ? result.data.profiles : [];
    this.profiles.set([0, 1, 2].map(slot => safeProfile(raw[slot], slot)));
    this.active.set(Number.isInteger(result.data.active_slot) && result.data.active_slot >= 0 && result.data.active_slot <= 3 ? result.data.active_slot : 3);
    this.apply(this.current());
  }

  /** Saves all slots atomically and applies the selected slot on success. */
  async save(slot: number, draft: AppearanceProfile): Promise<void> {
    const id = this.currentUser;
    const version = this.loadVersion;
    if (this.auth.demo()) {
      const profiles = this.profiles().map((profile, index) => index === slot ? safeProfile(draft, slot) : profile);
      this.profiles.set(profiles); this.active.set(slot); this.apply(slot === 3 ? standardProfile() : profiles[slot]);
      writeDemo('appearance', { active: slot, profiles }); return;
    }
    if (!id || !this.supabase.client || this.loading()) throw new Error('Appearance settings are not ready.');
    const profiles = this.profiles().map((profile, index) => index === slot ? safeProfile(draft, slot) : profile);
    const { error } = await this.supabase.client.from('appearance_preferences').upsert({ user_id: id, active_slot: slot, profiles });
    if (error) throw error;
    if (id !== this.currentUser || version !== this.loadVersion) return;
    this.profiles.set(profiles);
    this.active.set(slot);
    this.apply(slot === 3 ? standardProfile() : profiles[slot]);
  }

  /** Applies a saved profile to the document. */
  private apply(profile: AppearanceProfile): void {
    const root = document.documentElement;
    root.dataset['theme'] = profile.theme;
    root.style.setProperty('--accent-primary', profile.primary);
    root.style.setProperty('--accent-secondary', profile.secondary);
    root.style.setProperty('--chart-project', profile.project);
    root.style.setProperty('--chart-learning', profile.learning);
    root.style.setProperty('--chart-other', profile.other);
  }
}
