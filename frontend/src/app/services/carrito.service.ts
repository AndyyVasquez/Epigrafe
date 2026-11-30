import { Injectable, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Observable } from 'rxjs';
import { API_BASE } from '../auth.service';

/**
 * Datos del método de pago que se envían al backend.
 * El número completo de la tarjeta y el CVV NUNCA se envían: solo los últimos 4
 * dígitos, la marca y el titular (igual que haría el token de una pasarela real).
 */
export interface MetodoPago {
  tipo: 'tarjeta';
  titular: string;
  ultimos4: string;
  marca: 'visa' | 'mastercard' | 'amex' | 'otra';
}

export interface SolicitudCheckout {
  nombre_cliente: string;
  correo_cliente: string;
  telefono_cliente: string;
  productos: { id: number }[];
  metodo_pago: MetodoPago;
}

export interface RespuestaCheckout {
  mensaje: string;
  pedido: { id: number; total: number | string; estado: string; creado_en: string };
  pago: {
    id: number;
    referencia: string;
    proveedor: string;
    marca: string;
    ultimos4: string;
    monto: number | string;
    moneda: string;
    estado: string;
  };
}

@Injectable({
  providedIn: 'root'
})
export class Carrito {
  /** Número de productos en el carrito (para el contador del navbar). */
  readonly cantidad = signal(0);

  constructor(private http: HttpClient) {
    this.cantidad.set(this.obtenerCarrito().length);
    // Mantiene el contador sincronizado si el carrito cambia en otra pestaña.
    window.addEventListener('storage', (e) => {
      if (e.key === 'carrito_pickup') this.cantidad.set(this.obtenerCarrito().length);
    });
  }

  obtenerCarrito(): any[] {
    try {
      const datos = JSON.parse(localStorage.getItem('carrito_pickup') || '[]');
      return Array.isArray(datos) ? datos : [];
    } catch {
      return [];
    }
  }

  agregarAlCarrito(producto: any) {
    // Solo se guarda lo necesario: evita llenar localStorage con imágenes en base64.
    const { id, titulo, nombre, precio, categoria } = producto;
    this.guardarCarrito([...this.obtenerCarrito(), { id, titulo, nombre, precio, categoria }]);
  }

  guardarCarrito(productos: any[]) {
    localStorage.setItem('carrito_pickup', JSON.stringify(productos));
    this.cantidad.set(productos.length);
  }

  vaciarCarrito() {
    localStorage.removeItem('carrito_pickup');
    this.cantidad.set(0);
  }

  /**
   * Paga el carrito y crea el pedido de pickup en un solo paso.
   * El token de sesión lo agrega el authInterceptor.
   */
  pagarPedido(datos: SolicitudCheckout): Observable<RespuestaCheckout> {
    return this.http.post<RespuestaCheckout>(`${API_BASE}/pagos/checkout`, datos);
  }
}
