import { Component, OnDestroy, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../../auth.service';
import { ToastService } from '../../services/toast.service';

interface RelojVinculado {
  jti: string;
  descripcion: string | null;
  creada_en: string;
  expira_en: string;
}

/**
 * Tarjeta "Mi reloj Wear OS" para cualquier cuenta (cliente o personal).
 * El reloj muestra un código de 6 dígitos; aquí se confirma y queda ligado a ESTA cuenta:
 * un cliente verá sus propios pedidos y el personal, los del mostrador.
 */
@Component({
  selector: 'app-mi-reloj',
  standalone: true,
  imports: [DatePipe],
  template: `
    <section id="reloj" class="bg-white p-8 rounded-2xl shadow-sm border border-gray-100 scroll-mt-24">
      <div class="flex items-start gap-3 mb-2">
        <span class="h-10 w-10 shrink-0 rounded-xl bg-crema-fondo text-verde-epigrafe flex items-center justify-center">
          <svg class="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8">
            <rect x="6" y="6" width="12" height="12" rx="3" />
            <path stroke-linecap="round" d="M9 6l.7-3h4.6l.7 3M9 18l.7 3h4.6l.7-3M12 9.5V12l1.5 1.5" />
          </svg>
        </span>
        <div>
          <h2 class="text-2xl font-serif font-bold text-verde-epigrafe">Mi reloj Wear OS</h2>
          <p class="text-gray-600 text-sm">
            {{ esPersonal ? 'Recibe y actualiza los pedidos del mostrador desde tu muñeca.' : 'Sigue el estado de tus pedidos desde tu muñeca.' }}
          </p>
        </div>
      </div>

      <ol class="text-sm text-gray-600 space-y-1 my-5 list-decimal list-inside">
        <li>Abre Epígrafe en tu reloj y toca <strong>Vincular</strong>.</li>
        <li>Escribe aquí el código de 6 dígitos que aparece en su pantalla.</li>
      </ol>

      <div class="flex flex-col sm:flex-row gap-3">
        <input type="text" inputmode="numeric" autocomplete="one-time-code" maxlength="6" placeholder="000000"
          aria-label="Código del reloj"
          [value]="codigo()" (input)="onCodigo($event)" (keyup.enter)="vincular()"
          class="flex-1 tracking-[0.5em] text-center text-2xl font-mono border border-gray-300 rounded-xl px-3 py-2.5 focus:ring-2 focus:ring-verde-epigrafe focus:outline-none" />
        <button type="button" (click)="vincular()" [disabled]="enviando() || codigo().length !== 6"
          class="sm:w-44 bg-verde-epigrafe text-crema-fondo py-3 rounded-xl font-bold text-sm shadow-md disabled:opacity-50">
          {{ enviando() ? 'Vinculando...' : 'Vincular reloj' }}
        </button>
      </div>
      <p class="text-xs text-gray-400 mt-2">
        Confirma solo si el reloj es tuyo y el código coincide con el de su pantalla. El código vence en 10 minutos.
      </p>

      <h3 class="text-sm uppercase tracking-wider font-bold text-gray-500 mt-8 mb-3">Mis relojes vinculados</h3>
      @if (cargando()) {
        <p class="text-sm text-gray-400">Cargando...</p>
      } @else {
        <ul class="divide-y divide-gray-100 border border-gray-100 rounded-xl">
          @for (r of relojes(); track r.jti; let i = $index) {
            <li class="flex items-center justify-between gap-3 px-4 py-3 text-sm">
              <div>
                <span class="block font-medium text-texto-principal">Reloj {{ i + 1 }}</span>
                <span class="block text-xs text-gray-400">
                  Vinculado el {{ r.creada_en | date: 'd MMM yyyy, HH:mm' }} · vence el {{ r.expira_en | date: 'd MMM yyyy' }}
                </span>
              </div>
              <button type="button" (click)="desvincular(r)"
                class="px-3 py-1.5 rounded-lg text-xs font-bold bg-red-50 text-red-600 hover:bg-red-100 shrink-0">
                Desvincular
              </button>
            </li>
          } @empty {
            <li class="px-4 py-6 text-center text-sm text-gray-400">Aún no tienes relojes vinculados.</li>
          }
        </ul>
      }
    </section>
  `,
})
export class MiRelojComponent implements OnInit, OnDestroy {
  codigo = signal('');
  enviando = signal(false);
  cargando = signal(true);
  relojes = signal<RelojVinculado[]>([]);
  esPersonal = false;

  private recarga: ReturnType<typeof setTimeout> | null = null;

  constructor(private http: HttpClient, private toast: ToastService) {
    try {
      const u = JSON.parse(localStorage.getItem('usuario') || '{}');
      this.esPersonal = u?.rol === 'Administrador' || u?.rol === 'Editor';
    } catch {
      this.esPersonal = false;
    }
  }

  ngOnInit() {
    this.cargarRelojes();
  }

  ngOnDestroy() {
    if (this.recarga) clearTimeout(this.recarga);
  }

  onCodigo(event: Event) {
    const valor = (event.target as HTMLInputElement).value.replace(/\D/g, '').slice(0, 6);
    (event.target as HTMLInputElement).value = valor;
    this.codigo.set(valor);
  }

  async vincular() {
    const codigo = this.codigo();
    if (!/^\d{6}$/.test(codigo) || this.enviando()) return;
    this.enviando.set(true);
    try {
      await firstValueFrom(this.http.post(`${API_BASE}/reloj/vinculacion/confirmar`, { codigo }));
      this.toast.exito('¡Reloj vinculado! En unos segundos mostrará ' + (this.esPersonal ? 'los pedidos.' : 'tus pedidos.'));
      this.codigo.set('');
      // El token se entrega cuando el reloj lo recoge (consulta cada pocos segundos).
      this.recarga = setTimeout(() => this.cargarRelojes(), 8000);
    } catch (err: any) {
      this.toast.error(err?.error?.error || 'No se pudo vincular el reloj.');
    } finally {
      this.enviando.set(false);
    }
  }

  async cargarRelojes() {
    try {
      // ?mios=1: solo los relojes de esta cuenta (también si es Administrador).
      this.relojes.set(
        await firstValueFrom(this.http.get<RelojVinculado[]>(`${API_BASE}/reloj/dispositivos`, { params: { mios: '1' } }))
      );
    } catch {
      /* sin conexión: se muestra la lista vacía */
    } finally {
      this.cargando.set(false);
    }
  }

  async desvincular(reloj: RelojVinculado) {
    const ok = await this.toast.confirmar('¿Desvincular este reloj? Dejará de mostrar pedidos.', { textoConfirmar: 'Desvincular' });
    if (!ok) return;
    try {
      await firstValueFrom(this.http.delete(`${API_BASE}/reloj/dispositivos/${reloj.jti}`));
      this.relojes.update((lista) => lista.filter((r) => r.jti !== reloj.jti));
      this.toast.info('Reloj desvinculado.');
    } catch (err: any) {
      this.toast.error(err?.error?.error || 'No se pudo desvincular el reloj.');
    }
  }
}
