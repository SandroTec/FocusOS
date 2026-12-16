import { Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { AuthChangeEvent, User } from '@supabase/supabase-js';
import { SupabaseClientService } from './supabase-client.service';
import { clearDemoData } from './demo-storage';

/** Owns Supabase authentication state and email-based account actions. */
@Injectable({ providedIn: 'root' })
export class AuthService {
  readonly user = signal<User | null>(null);
  readonly demo = signal(false);
  readonly ready = signal(false);
  readonly passwordRecovery = signal(false);
  private resolveReady: () => void = () => undefined;
  private readonly readyPromise = new Promise<void>(resolve => { this.resolveReady = resolve; });
  get configured(): boolean { return this.supabase.configured; }

  constructor(private readonly supabase: SupabaseClientService, private readonly router: Router) {}

  /** Restores any saved session and watches future authentication changes. */
  async initialize(): Promise<void> {
    const client = this.supabase.client;
    if (!client) { this.restoreDemo(); this.markReady(); return; }
    client.auth.onAuthStateChange((event, session) => this.handleAuthChange(event, session?.user ?? null));
    try {
      const { data } = await client.auth.getSession();
      this.user.set(data.session?.user ?? null);
    } catch {
      this.user.set(null);
    } finally {
      this.restoreDemo();
      this.markReady();
    }
  }

  /** Waits until the stored auth session has been restored. */
  waitUntilReady(): Promise<void> { return this.readyPromise; }

  /** Marks session restoration complete for guards and the root view. */
  private markReady(): void { this.ready.set(true); this.resolveReady(); }

  /** Restores the demo in this browser tab when there is no real account. */
  private restoreDemo(): void {
    try { this.demo.set(!this.user() && sessionStorage.getItem('focusos.demo') === 'true'); } catch { /* Storage is optional. */ }
  }

  /** Updates reactive authentication state for one Supabase event. */
  private handleAuthChange(event: AuthChangeEvent, user: User | null): void {
    if (event === 'PASSWORD_RECOVERY') this.passwordRecovery.set(true);
    if (event === 'SIGNED_OUT') this.passwordRecovery.set(false);
    this.user.set(user);
    if (user) this.clearDemo();
  }

  /** Opens a read-only local example without creating a Supabase user. */
  startDemo(): void {
    if (this.user()) return;
    try { sessionStorage.setItem('focusos.demo', 'true'); } catch { /* The current tab still works. */ }
    this.demo.set(true);
  }

  /** Clears the demo marker when leaving or signing in. */
  private clearDemo(): void {
    if (this.demo()) clearDemoData();
    this.demo.set(false);
    try { sessionStorage.removeItem('focusos.demo'); } catch { /* Storage is optional. */ }
  }

  /** Registers a user and sends an email confirmation link. */
  async signUp(email: string, password: string): Promise<void> {
    const client = this.requireClient();
    const { error } = await client.auth.signUp({
      email,
      password,
      options: { emailRedirectTo: this.redirectUrl('auth/callback') },
    });
    if (error) throw error;
  }

  /** Resends the confirmation link for an email registration. */
  async resendConfirmation(email: string): Promise<void> {
    const { error } = await this.requireClient().auth.resend({
      type: 'signup', email,
      options: { emailRedirectTo: this.redirectUrl('auth/callback') },
    });
    if (error) throw error;
  }

  /** Signs in an existing email and password account. */
  async signIn(email: string, password: string): Promise<void> {
    const { data, error } = await this.requireClient().auth.signInWithPassword({ email, password });
    if (error) throw error;
    this.user.set(data.user);
  }

  /** Sends a password recovery email with a same-site return URL. */
  async requestPasswordReset(email: string): Promise<void> {
    const { error } = await this.requireClient().auth.resetPasswordForEmail(email, {
      redirectTo: this.redirectUrl('reset-password'),
    });
    if (error) throw error;
  }

  /** Starts a confirmed change to the signed-in user's email address. */
  async requestEmailChange(email: string): Promise<void> {
    const { data, error } = await this.requireClient().auth.updateUser(
      { email }, { emailRedirectTo: this.redirectUrl('auth/callback') }
    );
    if (error) throw error;
    if (data.user) this.user.set(data.user);
  }

  /** Changes the password for a verified recovery session. */
  async updatePassword(password: string): Promise<void> {
    if (!this.passwordRecovery()) throw new Error('Open the password link from your email first.');
    const { error } = await this.requireClient().auth.updateUser({ password });
    if (error) throw error;
    this.passwordRecovery.set(false);
  }

  /** Signs out and clears the active Supabase session. */
  async signOut(): Promise<void> {
    if (this.demo()) { this.clearDemo(); await this.router.navigateByUrl('/login'); return; }
    const { error } = await this.requireClient().auth.signOut();
    if (error) throw error;
    this.user.set(null);
    await this.router.navigateByUrl('/login');
  }

  /** Returns the configured client or reports the missing setup. */
  private requireClient() {
    const client = this.supabase.client;
    if (!client) throw new Error('Supabase URL and publishable key are not configured.');
    return client;
  }

  /** Builds a redirect URL relative to the deployed Angular base path. */
  private redirectUrl(path: string): string { return new URL(path, document.baseURI).toString(); }
}
