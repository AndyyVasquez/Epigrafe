// Reloj Wear OS: vinculación por código/QR, perfil, notificaciones y dispositivos.
const express = require('express');
const pool = require('../models/db');
const crypto = require('crypto');
const rateLimit = require('express-rate-limit');
const {
    ROLES_WEB, ROLES_PERSONAL, esRelojDePersonal, DURACION_SESION_RELOJ_DIAS, emitirToken, hashSha256, verificarTokenyRol,
} = require('../seguridad/auth');

const router = express.Router();

// ─────────────────────────────────────────────────────────────────────────────
// V2 — Vinculación del reloj (flujo "código en pantalla", como en una smart TV)
//
//  1. El reloj llama POST /api/reloj/vinculacion  -> recibe { id, codigo, secreto }.
//     Muestra el código de 6 dígitos y guarda id + secreto en memoria.
//  2. El reloj muestra también un QR con https://<web>/vincular-reloj?codigo=XXXXXX.
//     La persona lo escanea con su teléfono, inicia sesión en la web (cualquier cuenta)
//     y confirma -> POST /api/reloj/vinculacion/confirmar. El personal también puede
//     escribir el código a mano en el panel de administración.
//  3. El reloj consulta POST /api/reloj/vinculacion/token { id, secreto } cada pocos
//     segundos; cuando ya está confirmado recibe UNA sola vez su token (rol "Reloj").
//
// El reloj hereda el alcance de quien lo vinculó (ver esRelojDePersonal): un cliente
// solo verá sus propios pedidos. El código solo sirve 10 minutos y exige sesión web.
// El secreto evita que otro dispositivo que vea el código en pantalla se lleve el token.
// ─────────────────────────────────────────────────────────────────────────────
const VIGENCIA_CODIGO_MIN = 10;

const limiteSolicitudReloj = rateLimit({
    windowMs: 10 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false,
    message: { error: 'Demasiadas solicitudes de vinculación. Intenta más tarde.' },
});
const limiteConfirmarReloj = rateLimit({
    windowMs: 10 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false,
    message: { error: 'Demasiados intentos de código. Intenta más tarde.' },
});
const limiteTokenReloj = rateLimit({
    windowMs: 10 * 60 * 1000, max: 200, standardHeaders: true, legacyHeaders: false,
    message: { error: 'Demasiadas consultas. Intenta más tarde.' },
});

router.post('/api/reloj/vinculacion', limiteSolicitudReloj, async (req, res) => {
    try {
        const secreto = crypto.randomBytes(32).toString('hex');
        // Código de 6 dígitos que no coincida con otro pendiente en este momento
        for (let intento = 0; intento < 5; intento++) {
            const codigo = crypto.randomInt(0, 1_000_000).toString().padStart(6, '0');
            const choque = await pool.query(
                `SELECT 1 FROM vinculaciones_reloj
                 WHERE codigo = $1 AND expira_en > NOW() AND entregada_en IS NULL`,
                [codigo]
            );
            if (choque.rows.length > 0) continue;

            const nueva = await pool.query(
                `INSERT INTO vinculaciones_reloj (codigo, secreto_hash, expira_en)
                 VALUES ($1, $2, NOW() + make_interval(mins => $3))
                 RETURNING id, expira_en`,
                [codigo, hashSha256(secreto), VIGENCIA_CODIGO_MIN]
            );
            return res.status(201).json({
                id: nueva.rows[0].id,
                codigo,
                secreto,
                expiraEn: nueva.rows[0].expira_en,
            });
        }
        res.status(503).json({ error: 'No se pudo generar un código. Intenta de nuevo.' });
    } catch (err) {
        console.error('Error al iniciar vinculación:', err);
        res.status(500).json({ error: 'No se pudo iniciar la vinculación.' });
    }
});

router.post('/api/reloj/vinculacion/confirmar', limiteConfirmarReloj,
    verificarTokenyRol(ROLES_WEB), async (req, res) => {
    const codigo = String(req.body?.codigo || '').trim();
    if (!/^\d{6}$/.test(codigo)) {
        return res.status(400).json({ error: 'El código debe tener 6 dígitos.' });
    }
    try {
        const resultado = await pool.query(
            `UPDATE vinculaciones_reloj
             SET usuario_id = $1, confirmada_en = NOW()
             WHERE id = (
                 SELECT id FROM vinculaciones_reloj
                 WHERE codigo = $2 AND expira_en > NOW() AND confirmada_en IS NULL
                 ORDER BY id DESC LIMIT 1
             )
             RETURNING id`,
            [req.usuario.id, codigo]
        );
        if (resultado.rows.length === 0) {
            return res.status(404).json({ error: 'Código inválido o expirado.' });
        }
        const modo = ROLES_PERSONAL.includes(req.usuario.rol) ? 'personal' : 'cliente';
        res.json({
            mensaje: modo === 'personal'
                ? 'Reloj vinculado. En unos segundos mostrará los pedidos.'
                : 'Reloj vinculado. En unos segundos mostrará tus pedidos.',
            modo,
        });
    } catch (err) {
        console.error('Error al confirmar vinculación:', err);
        res.status(500).json({ error: 'No se pudo confirmar la vinculación.' });
    }
});

router.post('/api/reloj/vinculacion/token', limiteTokenReloj, async (req, res) => {
    const id = Number(req.body?.id);
    const secreto = String(req.body?.secreto || '');
    if (!Number.isInteger(id) || !/^[0-9a-f]{64}$/.test(secreto)) {
        return res.status(400).json({ error: 'Solicitud inválida.' });
    }
    try {
        const consulta = await pool.query(
            `SELECT secreto_hash, usuario_id, confirmada_en, entregada_en, expira_en > NOW() AS vigente
             FROM vinculaciones_reloj WHERE id = $1`,
            [id]
        );
        const v = consulta.rows[0];
        const secretoOk = v && crypto.timingSafeEqual(
            Buffer.from(v.secreto_hash, 'hex'), Buffer.from(hashSha256(secreto), 'hex')
        );
        if (!secretoOk) {
            return res.status(404).json({ error: 'Vinculación no encontrada.' });
        }
        if (v.entregada_en) {
            return res.status(410).json({ error: 'Este código ya se usó. Genera uno nuevo.' });
        }
        if (!v.confirmada_en) {
            if (!v.vigente) return res.status(410).json({ error: 'El código expiró. Genera uno nuevo.' });
            return res.status(202).json({ estado: 'pendiente' });
        }

        // Marcar como entregado de forma atómica: el token se entrega una sola vez
        const marcado = await pool.query(
            `UPDATE vinculaciones_reloj SET entregada_en = NOW()
             WHERE id = $1 AND entregada_en IS NULL RETURNING usuario_id`,
            [id]
        );
        if (marcado.rows.length === 0) {
            return res.status(410).json({ error: 'Este código ya se usó. Genera uno nuevo.' });
        }
        const usuario = await pool.query('SELECT correo FROM usuarios WHERE id = $1', [v.usuario_id]);

        const token = await emitirToken({
            usuarioId: v.usuario_id,
            correo: usuario.rows[0]?.correo,
            rol: 'Reloj',
            tipo: 'reloj',
            duracionSeg: DURACION_SESION_RELOJ_DIAS * 24 * 3600,
            descripcion: `Reloj vinculado (código ${id})`,
        });
        res.json({ token });
    } catch (err) {
        console.error('Error al entregar token de reloj:', err);
        res.status(500).json({ error: 'No se pudo completar la vinculación.' });
    }
});

// Notificaciones push: el reloj registra (o renueva) su token de Firebase Cloud Messaging.
// Queda ligado a la sesión del reloj; al desvincularlo deja de recibir avisos.
router.put('/api/reloj/push-token', verificarTokenyRol(['Reloj']), async (req, res) => {
    const token = req.body?.token;
    if (typeof token !== 'string' || token.length < 20 || token.length > 4096 || !/^[\w:.-]+$/.test(token)) {
        return res.status(400).json({ error: 'Token de notificaciones inválido.' });
    }
    try {
        await pool.query(
            `INSERT INTO push_reloj (jti, token) VALUES ($1, $2)
             ON CONFLICT (jti) DO UPDATE SET token = EXCLUDED.token, actualizado_en = NOW()`,
            [req.usuario.jti, token]
        );
        res.json({ mensaje: 'Notificaciones activadas en este reloj.' });
    } catch (err) {
        console.error('Error al registrar token push:', err);
        res.status(500).json({ error: 'No se pudo registrar el reloj para notificaciones.' });
    }
});

// Perfil del reloj: a nombre de quién está vinculado y en qué modo trabaja.
router.get('/api/reloj/perfil', verificarTokenyRol(['Reloj']), async (req, res) => {
    try {
        const r = await pool.query('SELECT nombre FROM usuarios WHERE id = $1', [req.usuario.id]);
        res.json({
            nombre: r.rows[0]?.nombre?.trim() || '',
            modo: esRelojDePersonal(req.usuario) ? 'personal' : 'cliente',
        });
    } catch (err) {
        console.error('Error al obtener el perfil del reloj:', err);
        res.status(500).json({ error: 'No se pudo obtener el perfil del reloj.' });
    }
});

// Relojes vinculados y activos. El Administrador ve todos; cualquier otra cuenta, solo los suyos.
// ?mios=1 -> solo los de la propia cuenta, también para el Administrador (lo usa "Mi perfil").
router.get('/api/reloj/dispositivos', verificarTokenyRol(ROLES_WEB), async (req, res) => {
    try {
        const soloMios = req.query.mios === '1' || req.query.mios === 'true';
        const esAdmin = req.usuario.rol === 'Administrador' && !soloMios;
        const resultado = await pool.query(
            `SELECT s.jti, s.descripcion, s.creada_en, s.expira_en, u.nombre, u.correo
             FROM sesiones s JOIN usuarios u ON u.id = s.usuario_id
             WHERE s.tipo = 'reloj' AND s.revocada_en IS NULL AND s.expira_en > NOW()
               AND ($1::boolean OR s.usuario_id = $2)
             ORDER BY s.creada_en DESC`,
            [esAdmin, req.usuario.id]
        );
        res.json(resultado.rows);
    } catch (err) {
        console.error('Error al listar relojes:', err);
        res.status(500).json({ error: 'No se pudo obtener la lista de relojes.' });
    }
});

// Desvincular (revocar) un reloj desde la web, p. ej. si se pierde.
router.delete('/api/reloj/dispositivos/:jti', verificarTokenyRol(ROLES_WEB), async (req, res) => {
    const { jti } = req.params;
    if (!/^[0-9a-f-]{36}$/i.test(jti)) {
        return res.status(400).json({ error: 'Identificador inválido.' });
    }
    try {
        const esAdmin = req.usuario.rol === 'Administrador';
        const resultado = await pool.query(
            `UPDATE sesiones SET revocada_en = NOW()
             WHERE jti = $1 AND tipo = 'reloj' AND revocada_en IS NULL
               AND ($2::boolean OR usuario_id = $3)
             RETURNING jti`,
            [jti, esAdmin, req.usuario.id]
        );
        if (resultado.rows.length === 0) {
            return res.status(404).json({ error: 'Reloj no encontrado.' });
        }
        res.json({ mensaje: 'Reloj desvinculado. Ya no puede consultar ni modificar pedidos.' });
    } catch (err) {
        console.error('Error al desvincular reloj:', err);
        res.status(500).json({ error: 'No se pudo desvincular el reloj.' });
    }
});

module.exports = router;
