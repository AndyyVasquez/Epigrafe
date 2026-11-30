import { Component } from '@angular/core';
import { MiRelojComponent } from '../../components/mi-reloj/mi-reloj';

/** Página "Mi reloj" (/mi-reloj): vincular y administrar el reloj Wear OS de la cuenta. */
@Component({
  selector: 'app-mi-reloj-page',
  standalone: true,
  imports: [MiRelojComponent],
  template: `
    <div class="max-w-xl mx-auto px-6 py-16">
      <app-mi-reloj />
    </div>
  `,
})
export class MiRelojPage {}
