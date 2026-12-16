import { Router } from '@angular/router';
import { SupabaseClient } from '@supabase/supabase-js';
import { AuthService } from './auth.service';
import { SupabaseClientService } from './supabase-client.service';
import { readDemo, writeDemo } from './demo-storage';

/** Checks that a normal signed-in session cannot use the password-change UI path. */
describe('AuthService password recovery', () => {
  it('requires an email recovery event before changing a password', async () => {
    const updateUser = vi.fn().mockResolvedValue({ data: { user: null }, error: null });
    const client = { auth: { updateUser } } as unknown as SupabaseClient;
    const service = new AuthService({ client } as SupabaseClientService, {} as Router);

    await expect(service.updatePassword('new-password')).rejects.toThrow('Open the password link');
    expect(updateUser).not.toHaveBeenCalled();
    service.passwordRecovery.set(true);
    await service.updatePassword('new-password');
    expect(updateUser).toHaveBeenCalledOnce();
    expect(service.passwordRecovery()).toBe(false);
  });
});

describe('demo access', () => {
  it('opens without Supabase and exits without signing out an account', async () => {
    sessionStorage.removeItem('focusos.demo');
    const navigateByUrl = vi.fn().mockResolvedValue(true);
    const service = new AuthService({ client: null } as SupabaseClientService, { navigateByUrl } as unknown as Router);
    await service.initialize();
    service.startDemo();
    writeDemo('activities', { changed: true });
    expect(service.demo()).toBe(true);
    expect(service.user()).toBeNull();
    await service.signOut();
    expect(service.demo()).toBe(false);
    expect(sessionStorage.getItem('focusos.demo')).toBeNull();
    expect(readDemo('activities', () => ({ changed: false })).changed).toBe(false);
    expect(navigateByUrl).toHaveBeenCalledWith('/login');
  });
});
