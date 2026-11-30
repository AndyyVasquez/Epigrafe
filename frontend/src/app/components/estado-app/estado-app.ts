import { Component, DestroyRef, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { SwUpdate, VersionReadyEvent } from '@angular/service-worker';
import { filter } from 'rxjs';

/** Evento no estándar de Chrome/Edge/Android para instalar la PWA desde un botón propio. */
interface EventoInstalacion extends Event {
  prompt(): Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

const CLAVE_INSTALAR_OCULTO = 'epigrafe_instalar_oculto';

/**
 * Avisos de la PWA, visibles en todo el sitio:
 *  - Sin conexión: la interfaz sigue abriendo (service worker), pero no se puede pedir ni pagar.
 *  - Nueva versión: el service worker descargó una versión nueva; un toque la aplica.
 *  - Instalar: ofrece instalar Epígrafe como app (Android / escritorio).
 */
@Component({
  selector: 'app-estado-app',
  standalone: true,
  template: `
    @if (sinConexion()) {
      <div role="status" aria-live="polite"
           class="fixed top-0 inset-x-0 z-[60] bg-stone-800 text-white text-sm text-center px-4 py-2">
        Sin conexión. Puedes ver el sitio, pero pedir y pagar requiere internet.
      </div>
    }

    @if (versionNueva()) {
      <div role="status" aria-live="polite"
           class="fixed bottom-4 left-4 right-4 sm:left-auto sm:w-96 z-[60] rounded-xl bg-verde-epigrafe text-white shadow-lg p-4 flex items-center gap-3">
        <p class="flex-1 text-sm">Hay una versión nueva de Epígrafe.</p>
        <button type="button" (click)="actualizar()"
                class="rounded-lg bg-white text-verde-epigrafe font-semibold text-sm px-3 py-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-white">
          Actualizar
        </button>
      </div>
    } @else if (puedeInstalar()) {
      <div class="fixed bottom-4 left-4 right-4 sm:left-auto sm:w-96 z-[60] rounded-xl bg-white border border-stone-200 shadow-lg p-4 flex items-center gap-3">
        <img src="icons/icon-192.png" alt="" width="40" height="40" class="rounded-lg">
        <p class="flex-1 text-sm text-stone-700">Instala Epígrafe para pedir y seguir tu pedido más rápido.</p>
        <button type="button" (click)="instalar()"
                class="rounded-lg bg-verde-epigrafe text-white font-semibold text-sm px-3 py-2 focus:outline-none focus-visible:ring-2 focus-visible:ring-verde-epigrafe focus-visible:ring-offset-2">
          Instalar
        </button>
        <button type="button" (click)="ocultarInstalar()" aria-label="No mostrar de nuevo"
                class="text-stone-500 hover:text-stone-800 text-xl leading-none px-1 focus:outline-none focus-visible:ring-2 focus-visible:ring-stone-400 rounded">
          ×
        </button>
      </div>
    }
  `,
})
export class EstadoAppComponent {
  readonly sinConexion = signal(typeof navigator !== 'undefined' && navigator.onLine === false);
  readonly versionNueva = signal(false);
  readonly puedeInstalar = signal(false);

  private eventoInstalacion: EventoInstalacion | null = null;
  private readonly sw = inject(SwUpdate, { optional: true });

  constructor() {
    const destruir = inject(DestroyRef);

    const alCambiarRed = () => this.sinConexion.set(!navigator.onLine);
    const alOfrecerInstalacion = (e: Event) => {
      e.preventDefault(); // se muestra nuestro aviso en lugar del mini-banner del navegador
      this.eventoInstalacion = e as EventoInstalacion;
      if (!this.instalarOculto()) this.puedeInstalar.set(true);
    };
    const alInstalar = () => this.puedeInstalar.set(false);

    window.addEventListener('online', alCambiarRed);
    window.addEventListener('offline', alCambiarRed);
    window.addEventListener('beforeinstallprompt', alOfrecerInstalacion);
    window.addEventListener('appinstalled', alInstalar);
    destruir.onDestroy(() => {
      window.removeEventListener('online', alCambiarRed);
      window.removeEventListener('offline', alCambiarRed);
      window.removeEventListener('beforeinstallprompt', alOfrecerInstalacion);
      window.removeEventListener('appinstalled', alInstalar);
    });

    if (this.sw?.isEnabled) {
      this.sw.versionUpdates
        .pipe(
          filter((e): e is VersionReadyEvent => e.type === 'VERSION_READY'),
          takeUntilDestroyed(destruir)
        )
        .subscribe(() => this.versionNueva.set(true));
    }
  }

  async actualizar() {
    await this.sw?.activateUpdate().catch(() => undefined);
    document.location.reload();
  }

  async instalar() {
    const evento = this.eventoInstalacion;
    if (!evento) return;
    this.puedeInstalar.set(false);
    await evento.prompt();
    await evento.userChoice.catch(() => undefined);
    this.eventoInstalacion = null;
  }

  ocultarInstalar() {
    this.puedeInstalar.set(false);
    try { localStorage.setItem(CLAVE_INSTALAR_OCULTO, '1'); } catch { /* almacenamiento bloqueado */ }
  }

  private instalarOculto(): boolean {
    try { return localStorage.getItem(CLAVE_INSTALAR_OCULTO) === '1'; } catch { return false; }
  }
}
