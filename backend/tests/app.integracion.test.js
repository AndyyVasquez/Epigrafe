// Pruebas de integración locales: levantan la app Express real en un puerto temporal
// y prueban middleware, autenticación y validaciones que responden sin tocar la base
// de datos. No necesitan red ni DATABASE_URL.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');

process.env.JWT_SECRET = process.env.JWT_SECRET || 'secreto-solo-para-pruebas-' + Date.now();
process.env.CORS_ORIGINS = 'https://epigrafe-six.vercel.app';
process.env.FIREBASE_SERVICE_ACCOUNT = '';
const jwt = require('jsonwebtoken');
const app = require('../app');

let servidor;
let base;
before(async () => {
    servidor = app.listen(0);
    await new Promise((ok) => servidor.once('listening', ok));
    base = `http://127.0.0.1:${servidor.address().port}`;
});
after(async () => {
    await new Promise((ok) => servidor.close(ok));
    // El pool de PostgreSQL queda intentando conectar; se cierra para que el proceso termine
    await require('../models/db').end().catch(() => {});
});

const pedir = (ruta, opciones = {}) => fetch(base + ruta, opciones);
const json = (metodo, cuerpo, extra = {}) => ({
    method: metodo,
    headers: { 'Content-Type': 'application/json', ...extra },
    body: typeof cuerpo === 'string' ? cuerpo : JSON.stringify(cuerpo),
});

test('GET /api/salud responde sin base de datos', async () => {
    const r = await pedir('/api/salud');
    assert.equal(r.status, 200);
    assert.equal((await r.json()).estado, 'ok');
});

test('cabeceras de seguridad y sin caché', async () => {
    const r = await pedir('/api/salud');
    assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(r.headers.get('x-frame-options'), 'SAMEORIGIN');
    assert.equal(r.headers.get('cache-control'), 'no-store');
    assert.equal(r.headers.get('x-powered-by'), null);
    assert.equal(r.headers.get('etag'), null);
});

test('rutas protegidas sin token -> 401', async () => {
    for (const [metodo, ruta] of [
        ['GET', '/api/pedidos'], ['GET', '/api/admin/usuarios'], ['GET', '/api/reloj/perfil'],
        ['GET', '/api/reloj/dispositivos'], ['POST', '/api/catalogo'], ['DELETE', '/api/catalogo/1'],
        ['PATCH', '/api/pedidos/1/estado'], ['PUT', '/api/reloj/push-token'], ['POST', '/api/pagos/checkout'],
        ['PUT', '/api/usuarios/cambiar-password'], ['POST', '/api/auth/logout'],
    ]) {
        const r = await pedir(ruta, metodo === 'GET' ? {} : json(metodo, {}));
        assert.equal(r.status, 401, `${metodo} ${ruta} devolvió ${r.status}`);
    }
});

test('token con firma falsa -> 401', async () => {
    const falso = jwt.sign({ id: 1, rol: 'Administrador', jti: crypto.randomUUID() }, 'otro-secreto');
    const r = await pedir('/api/admin/usuarios', { headers: { Authorization: `Bearer ${falso}` } });
    assert.equal(r.status, 401);
});

test('token válido pero sin jti (no revocable) -> 401', async () => {
    const sinJti = jwt.sign({ id: 1, rol: 'Administrador' }, process.env.JWT_SECRET);
    const r = await pedir('/api/admin/usuarios', { headers: { Authorization: `Bearer ${sinJti}` } });
    assert.equal(r.status, 401);
});

test('token caducado -> 401', async () => {
    const viejo = jwt.sign({ id: 1, rol: 'Usuario', exp: Math.floor(Date.now() / 1000) - 60 }, process.env.JWT_SECRET, { jwtid: crypto.randomUUID() });
    const r = await pedir('/api/pedidos', { headers: { Authorization: `Bearer ${viejo}` } });
    assert.equal(r.status, 401);
});

test('JSON mal formado -> 400 sin trazas internas', async () => {
    const r = await pedir('/api/auth/login', json('POST', '{"correo": '));
    assert.equal(r.status, 400);
    const cuerpo = await r.json();
    assert.match(cuerpo.error, /JSON válido/);
    assert.equal(JSON.stringify(cuerpo).includes('at '), false);
});

test('cuerpo demasiado grande -> 413', async () => {
    const r = await pedir('/api/auth/login', json('POST', { correo: 'x'.repeat(200_000) }));
    assert.equal(r.status, 413);
});

test('CORS: origen permitido sí, origen ajeno no', async () => {
    const ok = await pedir('/api/salud', { headers: { Origin: 'https://epigrafe-six.vercel.app' } });
    assert.equal(ok.headers.get('access-control-allow-origin'), 'https://epigrafe-six.vercel.app');
    const ajeno = await pedir('/api/salud', { headers: { Origin: 'https://sitio-ajeno.example' } });
    assert.equal(ajeno.status, 403);
    assert.equal(ajeno.headers.get('access-control-allow-origin'), null);
});

test('ruta inexistente de la API -> 404 en JSON', async () => {
    const r = await pedir('/api/no-existe');
    assert.equal(r.status, 404);
    assert.equal((await r.json()).error, 'Recurso no encontrado.');
});
