import { Component, OnInit, OnDestroy, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { RouterLink } from '@angular/router';
import { API_BASE } from '../../auth.service';

const PASOS = ['Preparando en mostrador', '¡Pedido listo para recoger!', 'Entregado'];

@Component({
  selector: 'app-seguimiento-pedido',
  standalone: true,
  imports: [CommonModule, RouterLink],
  template: `
    <div class="max-w-2xl mx-auto px-6 py-12">
      <h1 class="text-3xl font-serif font-bold text-texto-principal mb-1">Seguimiento de tu Pedido</h1>
      <p class="text-gray-500 text-sm mb-8">Se actualiza solo · sincronizado con mostrador y tu reloj Wear OS</p>

      @if (!sesion()) {
        <div class="text-center py-14 bg-white rounded-2xl border border-gray-100 shadow-sm">
          <p class="text-gray-500 mb-4">Inicia sesión para ver el estado de tus pedidos.</p>
          <a routerLink="/login" class="bg-verde-epigrafe text-crema-fondo px-6 py-2.5 rounded-xl font-bold text-sm shadow">Iniciar sesión</a>
        </div>
      } @else if (cargando()) {
        <div class="bg-white rounded-2xl border border-gray-100 h-64 animate-pulse"></div>
      } @else if (actual(); as p) {
        <div class="bg-white shadow-sm rounded-2xl border border-gray-100 overflow-hidden">
          <div class="bg-verde-epigrafe text-crema-fondo px-6 py-5 flex justify-between items-center">
            <div>
              <span class="text-xs uppercase tracking-wider opacity-70 block">Pedido</span>
              <span class="text-2xl font-serif font-bold">#{{ p.id }}</span>
            </div>
            <div class="text-right">
              <span class="text-xs uppercase tracking-wider opacity-70 block">Total pagado</span>
              <span class="text-2xl font-serif font-bold">\${{ p.total | number:'1.2-2' }}</span>
            </div>
          </div>

          <div class="p-6">
            @if (p.estado === 'Cancelado') {
              <p class="text-center font-bold text-red-600 bg-red-50 rounded-xl py-4">Este pedido fue cancelado. Si tienes dudas, escríbenos.</p>
            } @else {
              <!-- Pasos -->
              <ol class="grid grid-cols-3 gap-2 mb-6">
                @for (paso of pasos; track paso; let i = $index) {
                  <li class="text-center">
                    <div class="h-1.5 rounded-full mb-3 transition-colors"
                      [ngClass]="i <= indicePaso() ? 'bg-verde-epigrafe' : 'bg-gray-200'"></div>
                    <span class="text-[11px] sm:text-xs font-semibold leading-tight block"
                      [ngClass]="i === indicePaso() ? 'text-verde-epigrafe' : i < indicePaso() ? 'text-gray-500' : 'text-gray-300'">
                      {{ ['Preparando', 'Listo para recoger', 'Entregado'][i] }}
                    </span>
                  </li>
                }
              </ol>
              <p class="text-center text-lg font-bold mb-6"
                [ngClass]="p.estado === '¡Pedido listo para recoger!' ? 'text-green-700' : 'text-texto-principal'">
                {{ p.estado === '¡Pedido listo para recoger!' ? '¡Tu pedido está listo! Pasa al mostrador.' : p.estado }}
              </p>
            }

            <h2 class="text-xs uppercase tracking-wider font-bold text-gray-400 mb-2">Productos</h2>
            <ul class="text-sm text-texto-principal space-y-1 mb-4">
              @for (linea of lineas(p); track linea.nombre) {
                <li class="flex justify-between"><span>{{ linea.cantidad > 1 ? linea.cantidad + '× ' : '' }}{{ linea.nombre }}</span></li>
              }
            </ul>
            <p class="text-xs text-gray-400 border-t border-gray-100 pt-3">
              {{ p.nombre_cliente }} · {{ p.creado_en | date:'d MMM, HH:mm' }}
              @if (p.pago_ultimos4) { · Tarjeta •••• {{ p.pago_ultimos4 }} }
            </p>
          </div>
        </div>

        @if (anteriores().length > 0) {
          <h2 class="text-sm uppercase tracking-widest font-bold text-verde-epigrafe mt-10 mb-3">Pedidos anteriores</h2>
          <ul class="bg-white rounded-2xl border border-gray-100 shadow-sm divide-y divide-gray-100">
            @for (a of anteriores(); track a.id) {
              <li class="px-5 py-3 flex justify-between items-center text-sm">
                <div>
                  <span class="font-semibold text-texto-principal">#{{ a.id }}</span>
                  <span class="text-gray-400 text-xs ml-2">{{ a.creado_en | date:'d MMM yyyy' }}</span>
                </div>
                <div class="flex items-center gap-3">
                  <span class="text-xs text-gray-500">{{ a.estado }}</span>
                  <span class="font-bold text-verde-epigrafe">\${{ a.total | number:'1.2-2' }}</span>
                </div>
              </li>
            }
          </ul>
        }
      } @else {
        <div class="text-center py-14 bg-white rounded-2xl border border-gray-100 shadow-sm">
          <p class="text-gray-500 mb-4">Aún no tienes pedidos. ¿Se te antoja algo?</p>
          <a routerLink="/menu/bebidas" class="bg-verde-epigrafe text-crema-fondo px-6 py-2.5 rounded-xl font-bold text-sm shadow">Ver el menú</a>
        </div>
      }
    </div>
  `
})
export class SeguimientoPedidoComponent implements OnInit, OnDestroy {
  pedidos = signal<any[]>([]);
  cargando = signal(true);
  sesion = signal(!!localStorage.getItem('token'));
  readonly pasos = PASOS;
  private intervalo: ReturnType<typeof setInterval> | null = null;

  /** Pedido a mostrar: el activo más reciente o, si no hay, el último. */
  actual = computed(() => {
    const l = this.pedidos();
    return l.find((p) => !['Entregado', 'Cancelado'].includes(p.estado)) ?? l[0] ?? null;
  });
  anteriores = computed(() => this.pedidos().filter((p) => p.id !== this.actual()?.id).slice(0, 5));
  indicePaso = computed(() => Math.max(0, PASOS.indexOf(this.actual()?.estado)));

  constructor(private http: HttpClient) {}

  ngOnInit() {
    this.obtenerPedidos();
    this.intervalo = setInterval(() => this.obtenerPedidos(), 8000);
  }

  ngOnDestroy() {
    if (this.intervalo) clearInterval(this.intervalo);
  }

  lineas(p: any): { nombre: string; cantidad: number }[] {
    let lista = p.productos;
    if (typeof lista === 'string') {
      try { lista = JSON.parse(lista); } catch { lista = []; }
    }
    const conteo = new Map<string, number>();
    for (const it of Array.isArray(lista) ? lista : []) {
      const n = it.titulo || it.nombre || 'Producto';
      conteo.set(n, (conteo.get(n) || 0) + 1);
    }
    return [...conteo.entries()].map(([nombre, cantidad]) => ({ nombre, cantidad }));
  }

  obtenerPedidos() {
    // V1: la API solo devuelve pedidos con sesión iniciada (y solo los del propio cliente)
    const conSesion = !!localStorage.getItem('token');
    this.sesion.set(conSesion);
    if (!conSesion) {
      this.pedidos.set([]);
      this.cargando.set(false);
      return;
    }
    this.http.get<any[]>(`${API_BASE}/pedidos`, { params: { mios: '1' } }).subscribe({
      next: (pedidos) => {
        this.pedidos.set(pedidos || []);
        this.cargando.set(false);
      },
      error: () => this.cargando.set(false),
    });
  }
}
