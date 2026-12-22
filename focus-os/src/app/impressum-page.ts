import { Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from './auth.service';

/** Displays the public provider and contact information. */
@Component({ standalone: true, imports: [RouterLink], templateUrl: './impressum-page.html', styleUrl: './impressum-page.scss' })
export class ImpressumPage {
  protected readonly auth = inject(AuthService);
}
