import { TestBed } from '@angular/core/testing';
import { HttpTestingController } from '@angular/common/http/testing';
import { Carrito } from './carrito.service';
import { API_BASE } from '../auth.service';

describe('Carrito', () => {
  let carrito: Carrito;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({});
    carrito = TestBed.inject(Carrito);
  });

  it('empieza vacío', () => {
    expect(carrito.obtenerCarrito()).toEqual([]);
    expect(carrito.cantidad()).toBe(0);
  });

  it('agrega productos guardando solo los campos necesarios (sin imágenes)', () => {
    carrito.agregarAlCarrito({ id: 3, titulo: 'Americano', precio: 45, categoria: 'bebida', imagen: 'data:image/png;base64,AAAA' });
    const guardado = carrito.obtenerCarrito();
    expect(guardado).toHaveLength(1);
    expect(guardado[0].imagen).toBeUndefined();
    expect(guardado[0]).toMatchObject({ id: 3, titulo: 'Americano', precio: 45 });
    expect(carrito.cantidad()).toBe(1);
  });

  it('tolera datos corruptos en localStorage', () => {
    localStorage.setItem('carrito_pickup', '{no es json');
    expect(carrito.obtenerCarrito()).toEqual([]);
    localStorage.setItem('carrito_pickup', '{"id":1}');
    expect(carrito.obtenerCarrito()).toEqual([]);
  });

  it('vaciar deja el contador en cero', () => {
    carrito.agregarAlCarrito({ id: 1, precio: 10 });
    carrito.agregarAlCarrito({ id: 2, precio: 20 });
    expect(carrito.cantidad()).toBe(2);
    carrito.vaciarCarrito();
    expect(carrito.cantidad()).toBe(0);
    expect(localStorage.getItem('carrito_pickup')).toBeNull();
  });

  it('pagarPedido envía solo los últimos 4 dígitos de la tarjeta al checkout', () => {
    const control = TestBed.inject(HttpTestingController);
    carrito.pagarPedido({
      nombre_cliente: 'Ana', correo_cliente: 'ana@ejemplo.com', telefono_cliente: '5512345678',
      productos: [{ id: 1 }],
      metodo_pago: { tipo: 'tarjeta', titular: 'ANA', ultimos4: '4242', marca: 'visa' },
    }).subscribe();
    const req = control.expectOne(`${API_BASE}/pagos/checkout`);
    expect(req.request.method).toBe('POST');
    expect(JSON.stringify(req.request.body)).not.toMatch(/\d{12,}/);
    expect(req.request.body.metodo_pago.ultimos4).toBe('4242');
    control.verify();
  });
});
