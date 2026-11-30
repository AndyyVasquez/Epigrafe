import { destinoSeguro } from './redireccion';

describe('destinoSeguro (returnUrl del login)', () => {
  it('acepta rutas internas', () => {
    expect(destinoSeguro('/mi-pedido')).toBe('/mi-pedido');
    expect(destinoSeguro('/vincular-reloj?codigo=618975')).toBe('/vincular-reloj?codigo=618975');
  });

  it('rechaza redirecciones a otros dominios', () => {
    expect(destinoSeguro('https://malo.example')).toBeNull();
    expect(destinoSeguro('//malo.example')).toBeNull();
    expect(destinoSeguro('/\\malo.example')).toBeNull();
    expect(destinoSeguro('javascript:alert(1)')).toBeNull();
  });

  it('sin valor no redirige', () => {
    expect(destinoSeguro(null)).toBeNull();
    expect(destinoSeguro('')).toBeNull();
  });
});
