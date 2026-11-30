/**
 * Valida el returnUrl de la página de login para evitar redirecciones abiertas:
 * solo se aceptan rutas internas del sitio ("/mi-pedido"), nunca otro dominio
 * ("https://malo.com", "//malo.com") ni rutas con barra invertida.
 */
export function destinoSeguro(destino: string | null | undefined): string | null {
  if (!destino || !destino.startsWith('/') || destino.startsWith('//') || destino.includes('\\')) {
    return null;
  }
  return destino;
}
