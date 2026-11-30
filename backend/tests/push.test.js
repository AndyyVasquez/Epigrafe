// Pruebas unitarias del módulo de notificaciones push (sin red ni base de datos).
// Ejecutar: npm test
const { test } = require('node:test');
const assert = require('node:assert/strict');

process.env.FIREBASE_SERVICE_ACCOUNT = ''; // sin credenciales: las notificaciones quedan apagadas
const push = require('../notificaciones/push');

test('el nombre se abrevia antes de salir hacia Firebase', () => {
  assert.equal(push.nombreAbreviado('Ana Fernández López'), 'Ana F.');
  assert.equal(push.nombreAbreviado('  Luis  '), 'Luis');
  assert.equal(push.nombreAbreviado(''), 'Cliente');
  assert.equal(push.nombreAbreviado(null), 'Cliente');
});

test('sin FIREBASE_SERVICE_ACCOUNT las notificaciones se desactivan sin lanzar errores', () => {
  assert.equal(push.obtenerMensajeria(), null);
});

test('notificar nunca lanza ni bloquea a quien llama (cambio de estado / cobro)', () => {
  assert.doesNotThrow(() => push.notificarCambioEstado({ id: 1, usuario_id: 2, estado: 'Entregado' }));
  assert.doesNotThrow(() => push.notificarPedidoNuevo({ id: 1, usuario_id: 2, estado: 'Preparando en mostrador', total: '10.00' }));
  assert.doesNotThrow(() => push.notificarCambioEstado(null));
  assert.doesNotThrow(() => push.notificarPedidoNuevo(undefined));
});
