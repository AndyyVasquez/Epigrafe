const crypto = require('crypto');
const pool = require('../models/db');

// Sin 0/O, 1/I/L para que el folio se pueda dictar y teclear en caja sin confusiones.
const ALFABETO = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const generarFolio = () =>
    'EPG-' + Array.from(crypto.randomBytes(6), (b) => ALFABETO[b % ALFABETO.length]).join('');

const FOLIO_REGEX = /^EPG-[A-Z0-9]{6}$/;
const normalizarFolio = (f) => String(f || '').trim().toUpperCase().replace(/\s+/g, '');

const COLUMNAS = `m.folio, m.nivel, m.creada_en, m.bienvenida_canjeada_en`;

async function obtenerDeUsuario(usuarioId) {
    const { rows } = await pool.query(
        `SELECT ${COLUMNAS}, u.nombre, u.apellidos
         FROM membresias m JOIN usuarios u ON u.id = m.usuario_id
         WHERE m.usuario_id = $1`,
        [usuarioId]
    );
    return rows[0] || null;
}

// GET /api/membresia  -> la membresía de la cuenta con sesión (o { miembro: false })
async function miMembresia(req, res, next) {
    try {
        const m = await obtenerDeUsuario(req.usuario.id);
        res.json(m ? { miembro: true, membresia: m } : { miembro: false });
    } catch (err) {
        next(err);
    }
}

// POST /api/membresia { acepta_terminos: true }  -> unirse (gratis). Idempotente.
async function unirse(req, res, next) {
    if (req.body?.acepta_terminos !== true) {
        return res.status(400).json({ error: 'Para unirte necesitas aceptar los términos del programa.' });
    }
    try {
        const existente = await obtenerDeUsuario(req.usuario.id);
        if (existente) return res.json({ miembro: true, membresia: existente, mensaje: 'Ya eres parte de Epígrafes.' });

        // Reintenta si (muy raramente) el folio aleatorio ya existe.
        for (let intento = 0; intento < 5; intento++) {
            try {
                await pool.query(
                    `INSERT INTO membresias (usuario_id, folio) VALUES ($1, $2)
                     ON CONFLICT (usuario_id) DO NOTHING`,
                    [req.usuario.id, generarFolio()]
                );
                const m = await obtenerDeUsuario(req.usuario.id);
                return res.status(201).json({ miembro: true, membresia: m, mensaje: '¡Bienvenido a Epígrafes! Tu ID digital está listo.' });
            } catch (err) {
                if (err.code === '23505' && String(err.constraint || '').includes('folio')) continue;
                throw err;
            }
        }
        res.status(503).json({ error: 'No se pudo generar tu ID. Intenta de nuevo.' });
    } catch (err) {
        next(err);
    }
}

// GET /api/membresia/verificar/:folio  (personal) -> datos para validar el ID en caja
async function verificar(req, res, next) {
    const folio = normalizarFolio(req.params.folio);
    if (!FOLIO_REGEX.test(folio)) return res.status(400).json({ error: 'El folio debe tener el formato EPG-XXXXXX.' });
    try {
        const { rows } = await pool.query(
            `SELECT ${COLUMNAS}, u.nombre, u.apellidos, u.habilitado,
                    c.nombre AS canjeada_por_nombre
             FROM membresias m
             JOIN usuarios u ON u.id = m.usuario_id
             LEFT JOIN usuarios c ON c.id = m.bienvenida_canjeada_por
             WHERE m.folio = $1`,
            [folio]
        );
        if (rows.length === 0) return res.status(404).json({ error: 'No existe una membresía con ese folio.' });
        res.json(rows[0]);
    } catch (err) {
        next(err);
    }
}

// POST /api/membresia/:folio/canjear-bienvenida  (personal) -> una sola vez por membresía
async function canjearBienvenida(req, res, next) {
    const folio = normalizarFolio(req.params.folio);
    if (!FOLIO_REGEX.test(folio)) return res.status(400).json({ error: 'El folio debe tener el formato EPG-XXXXXX.' });
    try {
        // Atómico: si dos cajas lo intentan a la vez, solo una lo consigue.
        const r = await pool.query(
            `UPDATE membresias m SET bienvenida_canjeada_en = NOW(), bienvenida_canjeada_por = $2
             FROM usuarios u
             WHERE m.folio = $1 AND u.id = m.usuario_id AND u.habilitado = TRUE
               AND m.bienvenida_canjeada_en IS NULL
             RETURNING m.bienvenida_canjeada_en`,
            [folio, req.usuario.id]
        );
        if (r.rows.length === 0) {
            const existe = await pool.query(
                `SELECT m.bienvenida_canjeada_en, u.habilitado FROM membresias m
                 JOIN usuarios u ON u.id = m.usuario_id WHERE m.folio = $1`,
                [folio]
            );
            if (existe.rows.length === 0) return res.status(404).json({ error: 'No existe una membresía con ese folio.' });
            if (!existe.rows[0].habilitado) return res.status(409).json({ error: 'La cuenta de este miembro está deshabilitada.' });
            return res.status(409).json({ error: 'La bebida de bienvenida de este miembro ya fue canjeada.' });
        }
        res.json({ mensaje: 'Bebida de bienvenida canjeada.', bienvenida_canjeada_en: r.rows[0].bienvenida_canjeada_en });
    } catch (err) {
        next(err);
    }
}

// GET /api/membresia/admin/resumen  (Administrador) -> cifras del programa
async function resumen(req, res, next) {
    try {
        const { rows } = await pool.query(
            `SELECT COUNT(*)::int AS total,
                    COUNT(*) FILTER (WHERE creada_en >= date_trunc('month', NOW()))::int AS nuevos_mes,
                    COUNT(bienvenida_canjeada_en)::int AS bienvenidas_canjeadas
             FROM membresias`
        );
        res.json(rows[0]);
    } catch (err) {
        next(err);
    }
}

module.exports = { miMembresia, unirse, verificar, canjearBienvenida, resumen };
