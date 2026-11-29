import { Component, OnInit, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { Carrito, MetodoPago, RespuestaCheckout } from '../../services/carrito.service';
import { AuthService } from '../../auth.service';
import { ToastService } from '../../services/toast.service';

type Paso = 'carrito' | 'pago' | 'exito';

@Component({
  selector: 'app-resumen-pickup',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterLink],
  templateUrl: './resumenpickup.component.html',
  styleUrls: ['./resumenpickup.component.css']
})
export class ResumenPickup implements OnInit {
  paso = signal<Paso>('carrito');
  productos = signal<any[]>([]);
  cargando = signal(false);
  errorPago = signal('');
  resultado = signal<RespuestaCheckout | null>(null);

  // Datos del cliente (se prellenan si el usuario ya inició sesión)
  nombreCliente = '';
  correoCliente = '';
  telefonoCliente = '';

  // Datos de la tarjeta (solo viven en el navegador; ver MetodoPago)
  titularTarjeta = '';
  numeroTarjeta = '';
  expiracionTarjeta = '';
  cvvTarjeta = '';

  subtotal = computed(() =>
    this.productos()
      .filter((p) => !this.esCupon(p))
      .reduce((acc, p) => acc + Number(p.precio || 0), 0)
  );
  porcentajeDescuento = computed(() => (this.productos().some((p) => this.esCupon(p)) ? 15 : 0));
  descuento = computed(() => (this.subtotal() * this.porcentajeDescuento()) / 100);
  total = computed(() => Math.max(0, this.subtotal() - this.descuento()));

  constructor(
    private carrito: Carrito,
    private authService: AuthService,
    private router: Router,
    private toast: ToastService
  ) {}

  ngOnInit(): void {
    this.productos.set(this.carrito.obtenerCarrito());
    this.precargarDatosUsuario();
  }

  esCupon(item: any): boolean {
    const nombre = (item.titulo || item.nombre || '').toLowerCase();
    return nombre.includes('descuento universitario') || nombre.includes('15%');
  }

  eliminarItem(index: number) {
    const lista = [...this.productos()];
    lista.splice(index, 1);
    this.productos.set(lista);
    this.carrito.guardarCarrito(lista);
    if (lista.length === 0) this.paso.set('carrito');
  }

  precargarDatosUsuario() {
    this.authService.user$.subscribe((user) => {
      if (user) {
        this.nombreCliente = `${user.nombre} ${user.apellidos || ''}`.trim();
        this.correoCliente = user.correo || '';
        if (!this.titularTarjeta) this.titularTarjeta = this.nombreCliente;
      }
    });
  }

  // ── Paso 1 → 2 ────────────────────────────────────────────────────────────
  continuarAlPago() {
    if (!localStorage.getItem('token')) {
      this.toast.info('Inicia sesión para poder pagar tu pedido de pickup.');
      this.router.navigate(['/login']);
      return;
    }
    if (this.productos().length === 0) {
      this.toast.info('Tu carrito de pickup está vacío.');
      return;
    }
    if (!this.nombreCliente.trim() || !this.correoCliente.trim()) {
      this.toast.info('Por favor completa tu nombre y correo para el pedido.');
      return;
    }
    if (this.total() <= 0) {
      this.toast.info('Agrega al menos un producto con precio a tu pedido.');
      return;
    }
    this.errorPago.set('');
    this.paso.set('pago');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  volverAlCarrito() {
    this.errorPago.set('');
    this.paso.set('carrito');
  }

  // ── Formato de los campos de tarjeta ──────────────────────────────────────
  get digitosTarjeta(): string {
    return this.numeroTarjeta.replace(/\D/g, '');
  }

  get marcaTarjeta(): MetodoPago['marca'] {
    const n = this.digitosTarjeta;
    if (/^4/.test(n)) return 'visa';
    if (/^(5[1-5]|2[2-7])/.test(n)) return 'mastercard';
    if (/^3[47]/.test(n)) return 'amex';
    return 'otra';
  }

  get etiquetaMarca(): string {
    return { visa: 'Visa', mastercard: 'Mastercard', amex: 'American Express', otra: 'Tarjeta' }[this.marcaTarjeta];
  }

  formatearNumero(valor: string) {
    const digitos = valor.replace(/\D/g, '').slice(0, 19);
    this.numeroTarjeta = digitos.replace(/(.{4})/g, '$1 ').trim();
  }

  formatearExpiracion(valor: string) {
    const d = valor.replace(/\D/g, '').slice(0, 4);
    this.expiracionTarjeta = d.length > 2 ? `${d.slice(0, 2)}/${d.slice(2)}` : d;
  }

  formatearCvv(valor: string) {
    this.cvvTarjeta = valor.replace(/\D/g, '').slice(0, 4);
  }

  private validarTarjeta(): string | null {
    if (this.titularTarjeta.trim().length < 3) return 'Escribe el nombre del titular como aparece en la tarjeta.';
    const n = this.digitosTarjeta;
    if (n.length < 13 || n.length > 19 || !this.pasaLuhn(n)) return 'El número de tarjeta no es válido.';

    const m = this.expiracionTarjeta.match(/^(\d{2})\/(\d{2})$/);
    if (!m) return 'La fecha de vencimiento debe tener el formato MM/AA.';
    const mes = Number(m[1]);
    const anio = 2000 + Number(m[2]);
    if (mes < 1 || mes > 12) return 'El mes de vencimiento no es válido.';
    const hoy = new Date();
    if (anio < hoy.getFullYear() || (anio === hoy.getFullYear() && mes < hoy.getMonth() + 1)) {
      return 'La tarjeta está vencida.';
    }

    const largoCvv = this.marcaTarjeta === 'amex' ? 4 : 3;
    if (this.cvvTarjeta.length !== largoCvv) return `El CVV debe tener ${largoCvv} dígitos.`;
    return null;
  }

  private pasaLuhn(numero: string): boolean {
    let suma = 0;
    let doble = false;
    for (let i = numero.length - 1; i >= 0; i--) {
      let d = Number(numero[i]);
      if (doble) {
        d *= 2;
        if (d > 9) d -= 9;
      }
      suma += d;
      doble = !doble;
    }
    return suma % 10 === 0;
  }

  // ── Paso 2: pagar ─────────────────────────────────────────────────────────
  pagar() {
    if (this.cargando()) return;
    const error = this.validarTarjeta();
    if (error) {
      this.errorPago.set(error);
      return;
    }
    this.errorPago.set('');
    this.cargando.set(true);

    this.carrito
      .pagarPedido({
        nombre_cliente: this.nombreCliente.trim(),
        correo_cliente: this.correoCliente.trim(),
        telefono_cliente: this.telefonoCliente.trim() || 'No proporcionado',
        productos: this.productos().map((p) => ({ id: p.id })),
        metodo_pago: {
          tipo: 'tarjeta',
          titular: this.titularTarjeta.trim(),
          ultimos4: this.digitosTarjeta.slice(-4),
          marca: this.marcaTarjeta
        }
      })
      .subscribe({
        next: (res) => {
          this.carrito.vaciarCarrito();
          this.productos.set([]);
          this.limpiarTarjeta();
          this.resultado.set(res);
          this.cargando.set(false);
          this.paso.set('exito');
          this.toast.exito('¡Pago realizado! Te esperamos en mostrador.');
          window.scrollTo({ top: 0, behavior: 'smooth' });
        },
        error: (err) => {
          console.error(err);
          this.cargando.set(false);
          if (err?.status === 401) {
            this.toast.info('Tu sesión expiró. Inicia sesión de nuevo para pagar.');
            this.router.navigate(['/login']);
            return;
          }
          this.errorPago.set(err?.error?.error || 'No se pudo procesar el pago. Intenta de nuevo.');
        }
      });
  }

  private limpiarTarjeta() {
    this.numeroTarjeta = '';
    this.expiracionTarjeta = '';
    this.cvvTarjeta = '';
  }
}
