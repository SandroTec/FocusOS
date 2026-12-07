import { Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AuthService } from './auth.service';
import { AppearanceSettings } from './appearance-settings';

/** Lets a signed-in user request confirmed account changes. */
@Component({ standalone: true, imports: [FormsModule, AppearanceSettings], templateUrl: './account-page.html', styleUrl: './account-page.scss' })
export class AccountPage {
  protected readonly auth = inject(AuthService);
  protected newEmail = '';
  protected readonly busy = signal<'email' | 'password' | null>(null);
  protected readonly message = signal('');
  protected readonly failure = signal('');
  protected get currentEmail(): string { return this.auth.user()?.email ?? ''; }
  protected get pendingEmail(): string { return this.auth.user()?.new_email ?? ''; }

  /** Requests email links to confirm a new address. */
  protected async changeEmail(): Promise<void> {
    const email = this.newEmail.trim();
    this.clearFeedback();
    if (email.toLowerCase() === this.currentEmail.toLowerCase()) { this.failure.set('Enter a different email address.'); return; }
    this.busy.set('email');
    try { await this.auth.requestEmailChange(email); this.message.set('Confirm the change using the emails sent to your current and new addresses.'); this.newEmail = ''; }
    catch (error) { this.failure.set(this.errorMessage(error)); }
    finally { this.busy.set(null); }
  }

  /** Sends a recovery link to the current account email. */
  protected async sendPasswordEmail(): Promise<void> {
    this.clearFeedback();
    this.busy.set('password');
    try { await this.auth.requestPasswordReset(this.currentEmail); this.message.set('Check your email for a link to set a new password.'); }
    catch (error) { this.failure.set(this.errorMessage(error)); }
    finally { this.busy.set(null); }
  }

  /** Clears feedback before starting a new account request. */
  private clearFeedback(): void { this.message.set(''); this.failure.set(''); }

  /** Makes an authentication error readable in the page. */
  private errorMessage(error: unknown): string { return error instanceof Error ? error.message : 'Account change failed. Please try again.'; }
}
