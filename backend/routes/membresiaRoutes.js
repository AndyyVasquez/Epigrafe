const express = require('express');
const rateLimit = require('express-rate-limit');
const ctrl = require('../controllers/membresiaController');

// Evita que se adivinen folios probando muchos seguidos (aunque la ruta ya exige ser personal).
const limiteVerificar = rateLimit({
    windowMs: 10 * 60 * 1000, max: 60, standardHeaders: true, legacyHeaders: false,
    message: { error: 'Demasiadas consultas de folios. Espera unos minutos.' },
});

/** Programa de beneficios "Epígrafes". El middleware de sesión se recibe desde server.js. */
module.exports = function crearRutasMembresia(verificarTokenyRol) {
    const router = express.Router();
    const cuenta = verificarTokenyRol(['Usuario', 'Administrador', 'Editor']);
    const personal = verificarTokenyRol(['Administrador', 'Editor']);

    router.get('/', cuenta, ctrl.miMembresia);
    router.post('/', cuenta, ctrl.unirse);
    router.get('/admin/resumen', verificarTokenyRol(['Administrador']), ctrl.resumen);
    router.get('/verificar/:folio', personal, limiteVerificar, ctrl.verificar);
    router.post('/:folio/canjear-bienvenida', personal, limiteVerificar, ctrl.canjearBienvenida);
    return router;
};
