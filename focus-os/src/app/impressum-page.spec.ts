import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { AuthService } from './auth.service';
import { ImpressumPage } from './impressum-page';
import { routes } from './app.routes';

describe('public impressum', () => {
  it('opens without an account and shows the provider and contact', async () => {
    TestBed.configureTestingModule({ providers: [provideRouter(routes),
      { provide: AuthService, useValue: { user: signal(null), demo: signal(false) } }] });
    const harness = await RouterTestingHarness.create();
    await harness.navigateByUrl('/impressum', ImpressumPage);
    expect(harness.routeNativeElement?.textContent).toContain('Alessandro Bonomo');
    expect(harness.routeNativeElement?.querySelector('a[href^="mailto:"]')).not.toBeNull();
    expect(harness.routeNativeElement?.querySelector('a[href="/login"]')).not.toBeNull();
  });
});
