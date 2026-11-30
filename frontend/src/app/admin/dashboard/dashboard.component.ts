import { Component, OnDestroy, OnInit, computed, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import { ToastService } from '../../services/toast.service';
import { API_BASE } from '../../auth.service';
import { MembresiaService, MembresiaVerificada } from '../../services/membresia.service';
import { AdminNavbarComponent } from '../admin-navbar/admin-navbar';

interface UsuarioAdmin {
  id: number;
  nombre: string;
  apellidos: string;
  correo: string;
  habilitado: boolean;
  creado_en: string;
  ultimo_login: string | null;
  requiere_cambio_password: boolean;
  rol: string;
}

// Interfaz para los pedidos de Pickup
interface PedidoPickup {
  id: number;
  nombre_cliente: string;
  correo_cliente: string;
  telefono_cliente: string;
  productos: { titulo?: string; nombre?: string }[] | string;
  total: number | string;
  estado: string;
  creado_en: string;
  pago_referencia?: string | null;
  pago_ultimos4?: string | null;
}

interface RelojVinculado {
  jti: string;
  descripcion: string | null;
  creada_en: string;
  expira_en: string;
  nombre: string;
  correo: string;
}

interface MensajeContacto {
  id: number;
  nombre: string;
  correo: string;
  asunto: string;
  mensaje: string;
  leido: boolean;
  creado_en: string;
}

type Pestana = 'pedidos' | 'usuarios' | 'mensajes' | 'membresias' | 'relojes';

export const ESTADOS_PEDIDO = ['Preparando en mostrador', '¡Pedido listo para recoger!', 'Entregado', 'Cancelado'];

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, AdminNavbarComponent],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.css',
})
export class Dashboard implements OnInit, OnDestroy {
  pestana = signal<Pestana>('pedidos');
  readonly estados = ESTADOS_PEDIDO;

  usuarios = signal<UsuarioAdmin[]>([]);
  cargando = signal(true);
  error = signal('');
  procesandoId = signal<number | null>(null);
  busquedaUsuario = signal('');

  pedidos = signal<PedidoPickup[]>([]);
  cargandoPedidos = signal(true);
  filtroPedidos = signal<'activos' | 'todos'>('activos');
  actualizandoPedido = signal<number | null>(null);

  // V2 — Relojes Wear OS vinculados a una cuenta del personal
  relojes = signal<RelojVinculado[]>([]);

  // Mensajes del formulario "Escríbenos"
  mensajes = signal<MensajeContacto[]>([]);
  cargandoMensajes = signal(true);
  filtroMensajes = signal<'no_leidos' | 'todos'>('no_leidos');
  mensajeAbierto = signal<number | null>(null);
  // Programa de beneficios: validación de ID en caja
  folioBuscado = signal('');
  miembroEncontrado = signal<MembresiaVerificada | null>(null);
  buscandoFolio = signal(false);
  canjeando = signal(false);
  resumenMembresias = signal<{ total: number; nuevos_mes: number; bienvenidas_canjeadas: number } | null>(null);

  noLeidos = computed(() => this.mensajes().filter((m) => !m.leido).length);
  mensajesVisibles = computed(() =>
    this.filtroMensajes() === 'no_leidos' ? this.mensajes().filter((m) => !m.leido) : this.mensajes()
  );
  codigoReloj = signal('');
  vinculandoReloj = signal(false);

  private intervalo: ReturnType<typeof setInterval> | null = null;

  // ── Indicadores ──
  pedidosActivos = computed(() => this.pedidos().filter((p) => !['Entregado', 'Cancelado'].includes(p.estado)));
  listosParaRecoger = computed(() => this.pedidos().filter((p) => p.estado === '¡Pedido listo para recoger!').length);
  ventasHoy = computed(() => {
    const hoy = new Date().toDateString();
    return this.pedidos()
      .filter((p) => p.estado !== 'Cancelado' && new Date(p.creado_en).toDateString() === hoy)
      .reduce((acc, p) => acc + Number(p.total || 0), 0);
  });
  usuariosHabilitados = computed(() => this.usuarios().filter((u) => u.habilitado).length);

  pedidosVisibles = computed(() => (this.filtroPedidos() === 'activos' ? this.pedidosActivos() : this.pedidos()));
  usuariosVisibles = computed(() => {
    const q = this.busquedaUsuario().trim().toLowerCase();
    if (!q) return this.usuarios();
    return this.usuarios().filter((u) =>
      `${u.nombre} ${u.apellidos || ''} ${u.correo}`.toLowerCase().includes(q)
    );
  });

  constructor(private http: HttpClient, private toast: ToastService, private membresias: MembresiaService) {}

  ngOnInit() {
    this.cargarUsuarios();
    this.cargarPedidos();
    this.cargarRelojes();
    this.cargarMensajes();
    this.cargarResumenMembresias();

    // Actualiza los pedidos cada 10 s (y se detiene al salir del panel).
    this.intervalo = setInterval(() => this.cargarPedidos(), 10000);
  }

  ngOnDestroy() {
    if (this.intervalo) clearInterval(this.intervalo);
  }

  async cargarUsuarios() {
    this.cargando.set(true);
    this.error.set('');
    try {
      this.usuarios.set(await firstValueFrom(this.http.get<UsuarioAdmin[]>(`${API_BASE}/admin/usuarios`)));
    } catch (err: any) {
      this.error.set(err?.error?.error || 'No se pudo cargar la lista de usuarios.');
    } finally {
      this.cargando.set(false);
    }
  }

  async cargarPedidos() {
    try {
      this.pedidos.set(await firstValueFrom(this.http.get<PedidoPickup[]>(`${API_BASE}/pedidos`)));
    } catch (err: any) {
      console.error('Error al cargar pedidos:', err);
    } finally {
      this.cargandoPedidos.set(false);
    }
  }

  resumenProductos(p: PedidoPickup): string {
    let lista = p.productos;
    if (typeof lista === 'string') {
      try { lista = JSON.parse(lista); } catch { return ''; }
    }
    if (!Array.isArray(lista)) return '';
    const conteo = new Map<string, number>();
    for (const item of lista) {
      const n = item.titulo || item.nombre || 'Producto';
      conteo.set(n, (conteo.get(n) || 0) + 1);
    }
    return [...conteo.entries()].map(([n, c]) => (c > 1 ? `${c}× ${n}` : n)).join(', ');
  }

  claseEstado(estado: string): string {
    switch (estado) {
      case '¡Pedido listo para recoger!': return 'bg-green-100 text-green-800';
      case 'Entregado': return 'bg-gray-100 text-gray-600';
      case 'Cancelado': return 'bg-red-100 text-red-700';
      default: return 'bg-amber-100 text-amber-800';
    }
  }

  // Cambiar estatus de pedido (se sincroniza con el reloj Wear OS)
  async actualizarEstadoPedido(pedido: PedidoPickup, event: Event) {
    const select = event.target as HTMLSelectElement;
    const nuevoEstado = select.value;
    if (nuevoEstado === pedido.estado) return;
    if (nuevoEstado === 'Cancelado') {
      // Mientras se decide, el menú vuelve a mostrar el estado real.
      select.value = pedido.estado;
      const ok = await this.toast.confirmar(`¿Cancelar el pedido #${pedido.id} de ${pedido.nombre_cliente}?`, {
        textoConfirmar: 'Sí, cancelar pedido',
      });
      if (!ok) return;
    }
    this.actualizandoPedido.set(pedido.id);
    try {
      await firstValueFrom(this.http.patch(`${API_BASE}/pedidos/${pedido.id}/estado`, { estado: nuevoEstado }));
      this.pedidos.update((lista) => lista.map((p) => (p.id === pedido.id ? { ...p, estado: nuevoEstado } : p)));
      this.toast.exito(`Pedido #${pedido.id}: ${nuevoEstado}`);
    } catch (err: any) {
      select.value = pedido.estado;
      this.toast.error(err?.error?.error || 'No se pudo actualizar el estado del pedido.');
    } finally {
      this.actualizandoPedido.set(null);
    }
  }

  async toggleHabilitado(usuario: UsuarioAdmin) {
    const nuevoEstado = !usuario.habilitado;
    if (
      !nuevoEstado &&
      !(await this.toast.confirmar(`¿Deshabilitar la cuenta de ${usuario.nombre}? Se cerrarán sus sesiones abiertas.`, {
        textoConfirmar: 'Deshabilitar',
      }))
    ) return;
    this.procesandoId.set(usuario.id);
    try {
      await firstValueFrom(this.http.patch(`${API_BASE}/admin/usuarios/${usuario.id}/estado`, { habilitado: nuevoEstado }));
      this.usuarios.update((lista) => lista.map((u) => (u.id === usuario.id ? { ...u, habilitado: nuevoEstado } : u)));
      this.toast.exito(nuevoEstado ? `Cuenta de ${usuario.nombre} habilitada.` : `Cuenta de ${usuario.nombre} deshabilitada.`);
    } catch (err: any) {
      this.toast.error(err?.error?.error || 'No se pudo actualizar el estado de la cuenta.');
    } finally {
      this.procesandoId.set(null);
    }
  }

  async toggleRequiereCambioPassword(usuario: UsuarioAdmin) {
    const nuevoValor = !usuario.requiere_cambio_password;
    this.procesandoId.set(usuario.id);
    try {
      await firstValueFrom(
        this.http.patch(`${API_BASE}/admin/usuarios/${usuario.id}/requiere-cambio-password`, { requiereCambioPassword: nuevoValor })
      );
      this.usuarios.update((lista) => lista.map((u) => (u.id === usuario.id ? { ...u, requiere_cambio_password: nuevoValor } : u)));
      this.toast.exito(nuevoValor ? `${usuario.nombre} deberá cambiar su contraseña.` : 'Requisito de cambio retirado.');
    } catch (err: any) {
      this.toast.error(err?.error?.error || 'No se pudo actualizar el usuario.');
    } finally {
      this.procesandoId.set(null);
    }
  }

  // V2 — Vinculación de relojes: el reloj muestra un código de 6 dígitos y aquí se confirma.
  async cargarRelojes() {
    try {
      this.relojes.set(await firstValueFrom(this.http.get<RelojVinculado[]>(`${API_BASE}/reloj/dispositivos`)));
    } catch (err: any) {
      console.error('Error al cargar relojes:', err);
    }
  }

  onCodigoReloj(event: Event) {
    const valor = (event.target as HTMLInputElement).value.replace(/\D/g, '').slice(0, 6);
    (event.target as HTMLInputElement).value = valor;
    this.codigoReloj.set(valor);
  }

  async vincularReloj() {
    const codigo = this.codigoReloj();
    if (!/^\d{6}$/.test(codigo)) {
      this.toast.error('Escribe el código de 6 dígitos que aparece en el reloj.');
      return;
    }
    this.vinculandoReloj.set(true);
    try {
      await firstValueFrom(this.http.post(`${API_BASE}/reloj/vinculacion/confirmar`, { codigo }));
      this.toast.exito('Reloj vinculado. En unos segundos mostrará los pedidos.');
      this.codigoReloj.set('');
      // El token se crea cuando el reloj lo recoge; se recarga la lista un poco después.
      setTimeout(() => this.cargarRelojes(), 8000);
    } catch (err: any) {
      this.toast.error(err?.error?.error || 'No se pudo vincular el reloj.');
    } finally {
      this.vinculandoReloj.set(false);
    }
  }

  async desvincularReloj(reloj: RelojVinculado) {
    if (!(await this.toast.confirmar('¿Desvincular este reloj? Dejará de mostrar pedidos.', { textoConfirmar: 'Desvincular' }))) return;
    try {
      await firstValueFrom(this.http.delete(`${API_BASE}/reloj/dispositivos/${reloj.jti}`));
      this.relojes.update((lista) => lista.filter((r) => r.jti !== reloj.jti));
      this.toast.info('Reloj desvinculado. Ya no puede ver ni modificar pedidos.');
    } catch (err: any) {
      this.toast.error(err?.error?.error || 'No se pudo desvincular el reloj.');
    }
  }

  // ── Membresías Epígrafes ──
  cargarResumenMembresias() {
    this.membresias.resumen().subscribe({
      next: (r) => this.resumenMembresias.set(r),
      error: () => this.resumenMembresias.set(null),
    });
  }

  onFolio(event: Event) {
    // Acepta "epg abc123", "EPGABC123" o "abc123" y lo normaliza a EPG-ABC123.
    let v = (event.target as HTMLInputElement).value.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (v.startsWith('EPG')) v = v.slice(3);
    v = v.slice(0, 6);
    const folio = v ? `EPG-${v}` : '';
    (event.target as HTMLInputElement).value = folio;
    this.folioBuscado.set(folio);
  }

  buscarFolio() {
    const folio = this.folioBuscado();
    if (!/^EPG-[A-Z0-9]{6}$/.test(folio)) {
      this.toast.error('Escribe el folio completo: EPG- y 6 caracteres.');
      return;
    }
    this.buscandoFolio.set(true);
    this.miembroEncontrado.set(null);
    this.membresias.verificar(folio).subscribe({
      next: (m) => {
        this.miembroEncontrado.set(m);
        this.buscandoFolio.set(false);
      },
      error: (err) => {
        this.buscandoFolio.set(false);
        this.toast.error(err?.error?.error || 'No se pudo validar el folio.');
      },
    });
  }

  async canjearBienvenida() {
    const m = this.miembroEncontrado();
    if (!m || m.bienvenida_canjeada_en) return;
    const ok = await this.toast.confirmar(`¿Entregar la bebida de bienvenida a ${m.nombre}? Solo se puede canjear una vez.`, {
      textoConfirmar: 'Canjear',
      peligro: false,
    });
    if (!ok) return;
    this.canjeando.set(true);
    this.membresias.canjearBienvenida(m.folio).subscribe({
      next: (r) => {
        this.miembroEncontrado.set({ ...m, bienvenida_canjeada_en: r.bienvenida_canjeada_en, canjeada_por_nombre: 'ti' });
        this.canjeando.set(false);
        this.toast.exito(`Bebida de bienvenida canjeada para ${m.nombre}. ☕`);
        this.cargarResumenMembresias();
      },
      error: (err) => {
        this.canjeando.set(false);
        this.toast.error(err?.error?.error || 'No se pudo canjear la bebida.');
      },
    });
  }

  // ── Mensajes de contacto ──
  async cargarMensajes() {
    try {
      this.mensajes.set(await firstValueFrom(this.http.get<MensajeContacto[]>(`${API_BASE}/admin/mensajes`)));
    } catch (err: any) {
      this.toast.error(err?.error?.error || 'No se pudieron cargar los mensajes.');
    } finally {
      this.cargandoMensajes.set(false);
    }
  }

  /** Abre/cierra un mensaje; al abrirlo por primera vez se marca como leído. */
  alternarMensaje(m: MensajeContacto) {
    const abrir = this.mensajeAbierto() !== m.id;
    this.mensajeAbierto.set(abrir ? m.id : null);
    if (abrir && !m.leido) this.marcarLeido(m, true, false);
  }

  async marcarLeido(m: MensajeContacto, leido: boolean, avisar = true) {
    // Se actualiza al instante y se revierte si el servidor falla.
    this.mensajes.update((l) => l.map((x) => (x.id === m.id ? { ...x, leido } : x)));
    try {
      await firstValueFrom(this.http.patch(`${API_BASE}/admin/mensajes/${m.id}`, { leido }));
      if (avisar) this.toast.info(leido ? 'Marcado como leído.' : 'Marcado como no leído.');
    } catch (err: any) {
      this.mensajes.update((l) => l.map((x) => (x.id === m.id ? { ...x, leido: !leido } : x)));
      this.toast.error(err?.error?.error || 'No se pudo actualizar el mensaje.');
    }
  }

  async eliminarMensaje(m: MensajeContacto) {
    const ok = await this.toast.confirmar(`¿Eliminar el mensaje de ${m.nombre}? Esta acción no se puede deshacer.`, {
      textoConfirmar: 'Eliminar',
    });
    if (!ok) return;
    try {
      await firstValueFrom(this.http.delete(`${API_BASE}/admin/mensajes/${m.id}`));
      this.mensajes.update((l) => l.filter((x) => x.id !== m.id));
      this.toast.info('Mensaje eliminado.');
    } catch (err: any) {
      this.toast.error(err?.error?.error || 'No se pudo eliminar el mensaje.');
    }
  }

  /** Enlace para responder desde el cliente de correo, con el asunto ya escrito. */
  enlaceRespuesta(m: MensajeContacto): string {
    const asunto = encodeURIComponent(`Re: ${m.asunto}`);
    const cuerpo = encodeURIComponent(`Hola ${m.nombre},\n\nGracias por escribirnos a Epígrafe.\n\n\n---\nTu mensaje:\n${m.mensaje}`);
    return `mailto:${encodeURIComponent(m.correo)}?subject=${asunto}&body=${cuerpo}`;
  }

  formatearFecha(fecha: string | null): string {
    if (!fecha) return 'Nunca';
    return new Date(fecha).toLocaleString('es-MX', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  }

  hora(fecha: string): string {
    return new Date(fecha).toLocaleString('es-MX', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
  }
}
