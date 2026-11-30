const express = require('express');
const rateLimit = require('express-rate-limit');
const ctrl = require('../controllers/eventosController');
const { eventoValidator, inscripcionValidator, idValidator } = require('../validators/eventosValidator');

// Límite anti-spam para las inscripciones públicas: 10 cada 15 min por IP.
const limiteInscripcion = rateLimit({
    windowMs: 15 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false,
    message: { error: 'Demasiadas inscripciones seguidas. Intenta más tarde.' },
});

/**
 * El middleware de autenticación vive en server.js, así que se recibe como parámetro.
 * Devuelve dos routers: /api/eventos y /api/club-lectura.
 */
module.exports = function crearRutasEventos(verificarTokenyRol) {
    const personal = verificarTokenyRol(['Administrador', 'Editor']);

    const eventos = express.Router();
    eventos.get('/', ctrl.listarPublicos);
    eventos.get('/admin', personal, ctrl.listarAdmin);
    eventos.post('/', personal, eventoValidator, ctrl.crear);
    eventos.put('/:id', personal, idValidator, eventoValidator, ctrl.actualizar);
    eventos.delete('/:id', verificarTokenyRol(['Administrador']), idValidator, ctrl.eliminar);
    eventos.get('/:id/inscripciones', personal, idValidator, ctrl.listarInscripciones);
    eventos.post('/:id/inscripciones', limiteInscripcion, idValidator, inscripcionValidator, ctrl.inscribir);

    const club = express.Router();
    club.post('/inscribir', limiteInscripcion, inscripcionValidator, ctrl.inscribirProximoClub);

    return { eventos, club };
};
