// Pruebas de integración contra la API desplegada (o la que indique API_URL).
// Solo hacen peticiones de lectura o rechazadas: no crean, modifican ni borran datos.
// Ejecutar: npm run test:api      (API_URL=http://localhost:3000 npm run test:api para local)
const { test } = require('node:test');
const assert = require('node:assert/strict');

const API = (process.env.API_URL || 'https://epigrafe.onrender.com').replace(/\/$/, '');
const TIEMPO = 60_000; // Render gratuito puede tardar en despertar

async function pedir(ruta, opciones = {}) {
  return fetch(API + ruta, { signal: AbortSignal.timeout(TIEMPO), ...opciones });
}

test('GET /api/catalogo es público y devuelve una lista', { timeout: TIEMPO }, async () => {
  const r = await pedir('/api/catalogo');
  assert.equal(r.status, 200);
  const cuerpo = await r.json();
  assert.ok(Array.isArray(cuerpo) || Array.isArray(cuerpo?.productos), 'se esperaba una lista de productos');
});

test('cabeceras de seguridad (helmet) presentes', { timeout: TIEMPO }, async () => {
  const r = await pedir('/api/catalogo');
  assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
  assert.ok(r.headers.get('strict-transport-security') || API.startsWith('http://'), 'falta HSTS');
  assert.equal(r.headers.get('x-powered-by'), null, 'no debe revelar Express');
});

test('GET /api/pedidos sin token -> 401', { timeout: TIEMPO }, async () => {
  assert.equal((await pedir('/api/pedidos')).status, 401);
});

test('token falsificado -> 401/403', { timeout: TIEMPO }, async () => {
  const r = await pedir('/api/pedidos', { headers: { Authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.e30.firma-falsa' } });
  assert.ok([401, 403].includes(r.status), `recibido ${r.status}`);
});

test('PATCH de estado sin token -> 401 (no se modifica nada)', { timeout: TIEMPO }, async () => {
  const r = await pedir('/api/pedidos/1/estado', {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ estado: 'Entregado' }),
  });
  assert.equal(r.status, 401);
});

test('PUT /api/reloj/push-token sin token -> 401', { timeout: TIEMPO }, async () => {
  const r = await pedir('/api/reloj/push-token', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token: 'x'.repeat(40) }),
  });
  assert.equal(r.status, 401);
});

test('GET /api/reloj/perfil sin token -> 401', { timeout: TIEMPO }, async () => {
  assert.equal((await pedir('/api/reloj/perfil')).status, 401);
});

test('CORS no autoriza un origen ajeno', { timeout: TIEMPO }, async () => {
  const r = await pedir('/api/catalogo', { headers: { Origin: 'https://sitio-ajeno.example' } });
  assert.notEqual(r.headers.get('access-control-allow-origin'), 'https://sitio-ajeno.example');
  assert.notEqual(r.headers.get('access-control-allow-origin'), '*');
});
