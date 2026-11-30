import { Component, OnInit, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { ActivatedRoute, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { API_BASE } from '../../auth.service';
import { ToastService } from '../../services/toast.service';

interface RelojVinculado {
  jti: string;
  descripcion: string | null;
  creada_en: string;
  expira_en: string;
  nombre: string;
  correo: string;
}

/**
 * Vinculación del reloj Wear OS por QR.
 *
 * El reloj muestra un QR con /vincular-reloj?codigo=XXXXXX. Al escanearlo con el teléfono
 * se abre esta página: si no hay sesión, manda al login y regresa aquí; después la persona
 * confirma y el reloj recibe un token con el alcance de su cuenta (un cliente solo verá
 * sus propios pedidos). La confirmación nunca es automática: hay que tocar el botón.
 */
@Component({
  selector: 'app-vincular-reloj',
  standalone: true,
  imports: [DatePipe],
  template: `
    <div class="container mx-auto px-4 py-12 max-w-lg">
      <div class="bg-white shadow-xl rounded-2xl p-6 border-t-8 border-verde-epigrafe">
        <h2 class="text-2xl font-bold text-verde-epigrafe text-center mb-2">⌚ Vincular reloj</h2>

        @if (vinculado()) {
          <div class="bg-green-50 border border-green-200 rounded-xl p-4 text-center mb-6">
            <p class="text-green-700 font-bold">¡Listo! Tu reloj quedó vinculado.</p>
            <p class="text-sm text-gray-600 mt-1">
              En unos segundos mostrará {{ esPersonal ? 'los pedidos del mostrador' : 'tus pedidos' }}.
            </p>
          </div>
        } @else {
          <p class="text-gray-500 text-center text-sm mb-6">
            Vas a vincular un reloj con la cuenta de
            <span class="font-semibold text-gray-700">{{ nombre }}</span>.
          </p>

          <label class="block text-xs uppercase font-bold tracking-wider text-gray-500 mb-1" for="codigo">
            Código que aparece en el reloj
          </label>
          <input
            id="codigo"
            type="text"
            inputmode="numeric"
            maxlength="6"
            autocomplete="off"
            placeholder="000000"
            class="w-full border rounded-xl px-4 py-3 text-center text-2xl tracking-[0.4em] font-bold text-gray-800"
            [value]="codigo()"
            (input)="onCodigo($event)"
            (keyup.enter)="vincular()"
          />

          <div class="bg-amber-50 border border-amber-200 rounded-xl p-3 mt-4 text-xs text-amber-800">
            Confirma solo si el reloj está contigo y el código coincide con el de su pantalla.
            Quien tenga ese reloj podrá ver {{ esPersonal ? 'y actualizar los pedidos del mostrador' : 'los pedidos de tu cuenta' }}.
          </div>

          <button
            type="button"
            class="w-full mt-5 bg-verde-epigrafe text-white font-bold py-3 rounded-xl disabled:opacity-50"
            [disabled]="enviando() || codigo().length !== 6"
            (click)="vincular()"
          >
            {{ enviando() ? 'Vinculando...' : 'Vincular este reloj' }}
          </button>
        }

        <h3 class="text-lg font-bold text-verde-epigrafe mt-8 mb-2">Mis relojes vinculados</h3>
        @if (relojes().length === 0) {
          <p class="text-sm text-gray-400">No tienes relojes vinculados.</p>
        } @else {
          <ul class="divide-y border rounded-xl">
            @for (r of relojes(); track r.jti) {
              <li class="flex items-center justify-between px-4 py-3 text-sm">
                <div>
                  <span class="block text-gray-700">Vinculado el {{ r.creada_en | date: 'dd/MM/yyyy HH:mm' }}</span>
                  <span class="block text-xs text-gray-400">Vence el {{ r.expira_en | date: 'dd/MM/yyyy' }}</span>
                </div>
                <button
                  type="button"
                  class="text-red-700 font-semibold hover:underline"
                  (click)="desvincular(r)"
                >
                  Desvincular
                </button>
              </li>
            }
          </ul>
        }
      </div>
    </div>
  `,
})
export class VincularRelojComponent implements OnInit {
  codigo = signal('');
  enviando = signal(false);
  vinculado = signal(false);
  relojes = signal<RelojVinculado[]>([]);

  nombre = '';
  esPersonal = false;

  constructor(
    private http: HttpClient,
    private route: ActivatedRoute,
    private router: Router,
    private toast: ToastService
  ) {}

  ngOnInit() {
    const codigo = (this.route.snapshot.queryParamMap.get('codigo') || '').replace(/\D/g, '').slice(0, 6);
    this.codigo.set(codigo);

    // Sin sesión: al login y de regreso aquí con el mismo código
    if (!localStorage.getItem('token')) {
      const regreso = codigo ? `/vincular-reloj?codigo=${codigo}` : '/vincular-reloj';
      this.toast.info('Inicia sesión para vincular tu reloj.');
      this.router.navigate(['/login'], { queryParams: { returnUrl: regreso } });
      return;
    }

    const usuario = JSON.parse(localStorage.getItem('usuario') || '{}');
    this.nombre = usuario.nombre || usuario.correo || 'tu cuenta';
    this.esPersonal = usuario.rol === 'Administrador' || usuario.rol === 'Editor';
    this.cargarRelojes();
  }

  onCodigo(event: Event) {
    const valor = (event.target as HTMLInputElement).value.replace(/\D/g, '').slice(0, 6);
    (event.target as HTMLInputElement).value = valor;
    this.codigo.set(valor);
  }

  async vincular() {
    const codigo = this.codigo();
    if (codigo.length !== 6 || this.enviando()) return;
    this.enviando.set(true);
    try {
      await firstValueFrom(this.http.post(`${API_BASE}/reloj/vinculacion/confirmar`, { codigo }));
      this.vinculado.set(true);
      // El token se crea cuando el reloj lo recoge (consulta cada 5 s)
      setTimeout(() => this.cargarRelojes(), 8000);
    } catch (err: any) {
      if (err?.status === 401) {
        // La sesión caducó: el interceptor ya la limpió; se vuelve a pedir el login
        this.router.navigate(['/login'], { queryParams: { returnUrl: `/vincular-reloj?codigo=${codigo}` } });
        return;
      }
      this.toast.error(err?.error?.error || 'No se pudo vincular el reloj.');
    } finally {
      this.enviando.set(false);
    }
  }

  async cargarRelojes() {
    try {
      this.relojes.set(await firstValueFrom(this.http.get<RelojVinculado[]>(`${API_BASE}/reloj/dispositivos`, { params: { mios: '1' } })));
    } catch {
      /* sin conexión: la lista queda vacía, no bloquea la vinculación */
    }
  }

  async desvincular(reloj: RelojVinculado) {
    try {
      await firstValueFrom(this.http.delete(`${API_BASE}/reloj/dispositivos/${reloj.jti}`));
      this.relojes.update((lista) => lista.filter((r) => r.jti !== reloj.jti));
      this.toast.info('Reloj desvinculado. Ya no puede ver tus pedidos.');
    } catch (err: any) {
      this.toast.error(err?.error?.error || 'No se pudo desvincular el reloj.');
    }
  }
}
