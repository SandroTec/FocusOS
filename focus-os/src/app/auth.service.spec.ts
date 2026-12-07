import { Router } from '@angular/router';
import { SupabaseClient } from '@supabase/supabase-js';
import { AuthService } from './auth.service';
import { SupabaseClientService } from './supabase-client.service';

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
