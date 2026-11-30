// Registro, inicio y cierre de sesión, y cambio de contraseña.
const express = require('express');
const pool = require('../models/db');
const bcrypt = require('bcryptjs');
const rateLimit = require('express-rate-limit');
const {
    ROLES_WEB, DURACION_SESION_WEB_H, emitirToken, PASSWORD_REGEX, MENSAJE_PASSWORD, verificarTokenyRol,
} = require('../seguridad/auth');

const router = express.Router();

// Protección contra fuerza bruta: solo cuentan los intentos fallidos.
const limiteLogin = rateLimit({
    windowMs: 15 * 60 * 1000, max: 10, skipSuccessfulRequests: true,
    standardHeaders: true, legacyHeaders: false,
    message: { error: 'Demasiados intentos de inicio de sesión. Espera 15 minutos e inténtalo de nuevo.' },
});
const limiteRegistro = rateLimit({
    windowMs: 60 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false,
    message: { error: 'Demasiados registros desde esta red. Intenta más tarde.' },
});
const limiteCambioPassword = rateLimit({
    windowMs: 15 * 60 * 1000, max: 10, standardHeaders: true, legacyHeaders: false,
    message: { error: 'Demasiados intentos. Intenta más tarde.' },
});

router.post('/api/auth/registro', limiteRegistro, async (req, res) => {
    const { nombre, apellidos, correo, password, telefono, genero, gusto_literario } = req.body || {};

    // Validaciones de formato en el servidor
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    const phoneRegex = /^\d{10}$/;
    const texto = (v, max) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null);

    if (!texto(nombre, 100)) {
        return res.status(400).json({ error: 'El nombre es obligatorio.' });
    }
    if (typeof correo !== 'string' || correo.length > 150 || !emailRegex.test(correo)) {
        return res.status(400).json({ error: 'El formato del correo electrónico no es válido.' });
    }
    if (typeof password !== 'string' || password.length > 72 || !PASSWORD_REGEX.test(password)) {
        return res.status(400).json({ error: MENSAJE_PASSWORD });
    }
    if (telefono && !phoneRegex.test(String(telefono))) {
        return res.status(400).json({ error: 'El teléfono debe contener exactamente 10 dígitos numéricos.' });
    }

    const client = await pool.connect();
    try {
        // Cifrado/Hash de contraseña con Salt de 10 rondas
        const passwordHash = await bcrypt.hash(password, 10);

        // Usuario + rol en una sola transacción: no quedan cuentas sin rol.
        await client.query('BEGIN');
        const nuevoUsuario = await client.query(
            `INSERT INTO usuarios (nombre, apellidos, correo, password, telefono, genero, gusto_literario)
             VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
            [texto(nombre, 100), texto(apellidos, 100), correo.trim().toLowerCase(), passwordHash,
             telefono || null, texto(genero, 30), texto(gusto_literario, 100)]
        );
        // Asignar rol por defecto: Usuario
        await client.query('INSERT INTO usuario_rol (usuario_id, rol_id) VALUES ($1, 3)', [nuevoUsuario.rows[0].id]);
        await client.query('COMMIT');

        res.status(201).json({ mensaje: 'Usuario registrado exitosamente con rol de Usuario' });
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        if (err.code === '23505') {
            return res.status(400).json({ error: 'El correo electrónico ya está registrado.' });
        }
        console.error('Error en registro:', err);
        res.status(500).json({ error: 'Error interno del servidor al registrar.' });
    } finally {
        client.release();
    }
});


router.post('/api/auth/login', limiteLogin, async (req, res) => {
    const { correo, password } = req.body || {};
    if (typeof correo !== 'string' || typeof password !== 'string' || !correo || !password || password.length > 200) {
        return res.status(400).json({ error: 'Escribe tu correo y contraseña.' });
    }

    try {
        // Verificar si el usuario existe
       const usuarioRes = await pool.query('SELECT * FROM usuarios WHERE LOWER(correo) = LOWER($1)', [correo.trim()]);
        if (usuarioRes.rows.length === 0) {
            // H5 (auditoría) — Mismo mensaje que cuando la contraseña es incorrecta,
            // para no revelar si un correo está registrado (evita enumeración de usuarios).
            return res.status(401).json({ error: 'Credenciales inválidas.' });
        }

        const usuario = usuarioRes.rows[0];

        // Verificación de estado de la cuenta: una cuenta deshabilitada
        // permanece guardada en el sistema (no se borra), pero no puede
        // iniciar sesión aunque la contraseña sea correcta.
        // Validación de credenciales comparando hashes. Se comprueba ANTES del estado
        // de la cuenta para no revelar a un tercero que el correo existe y está deshabilitado.
        const validPassword = await bcrypt.compare(password, usuario.password);
        if (!validPassword) {
            return res.status(401).json({ error: 'Credenciales inválidas.' });
        }
        if (!usuario.habilitado) {
            return res.status(403).json({ error: 'Esta cuenta está deshabilitada. Contacta a un administrador.' });
        }

        // Registrar el último inicio de sesión exitoso
        await pool.query('UPDATE usuarios SET ultimo_login = NOW() WHERE id = $1', [usuario.id]);

        // Obtener el rol del usuario
        const rolRes = await pool.query(
            `SELECT r.nombre FROM roles r 
             JOIN usuario_rol ur ON r.id = ur.rol_id 
             WHERE ur.usuario_id = $1`, [usuario.id]
        );
        const rol = rolRes.rows[0]?.nombre;
        if (!rol) {
            return res.status(403).json({ error: 'Tu cuenta no tiene un rol asignado. Contacta a un administrador.' });
        }

        // Generar Token de Sesión (JWT) y registrarlo (V6: revocable al cerrar sesión)
        const token = await emitirToken({
            usuarioId: usuario.id,
            correo: usuario.correo,
            rol,
            tipo: 'web',
            duracionSeg: DURACION_SESION_WEB_H * 3600,
        });

        res.json({
            mensaje: 'Inicio de sesión correcto',
            token: token,
            usuario: {
                nombre: usuario.nombre,
                correo: usuario.correo,
                rol: rol,
                requiereCambioPassword: usuario.requiere_cambio_password,
            }
        });

    } catch (err) {
        console.error("DETALLE DEL ERROR:", err);
        res.status(500).json({ error: 'Error en el servidor al iniciar sesión.' });
    }
});

// V6 — Cerrar sesión: revoca el token actual (web o reloj). A partir de aquí,
// aunque alguien lo haya copiado y no haya expirado, el servidor lo rechaza.
router.post('/api/auth/logout', verificarTokenyRol([...ROLES_WEB, 'Reloj']), async (req, res) => {
    try {
        await pool.query(
            'UPDATE sesiones SET revocada_en = NOW() WHERE jti = $1 AND revocada_en IS NULL',
            [req.usuario.jti]
        );
        res.json({ mensaje: 'Sesión cerrada.' });
    } catch (err) {
        console.error('Error al cerrar sesión:', err);
        res.status(500).json({ error: 'No se pudo cerrar la sesión.' });
    }
});

// H2 (auditoría) — Requiere sesión válida (cualquier rol) para cambiar contraseña.
// La cuenta se toma del token (no de un correo en el cuerpo) y, al cambiarla,
// se cierran las demás sesiones abiertas de esa cuenta.
router.put('/api/usuarios/cambiar-password', limiteCambioPassword, verificarTokenyRol(), async (req, res) => {
    const { passwordActual, nuevoPassword } = req.body || {};
    if (typeof passwordActual !== 'string' || !passwordActual) {
        return res.status(400).json({ error: 'Escribe tu contraseña actual.' });
    }
    if (typeof nuevoPassword !== 'string' || nuevoPassword.length > 72 || !PASSWORD_REGEX.test(nuevoPassword)) {
        return res.status(400).json({ error: MENSAJE_PASSWORD });
    }
    if (nuevoPassword === passwordActual) {
        return res.status(400).json({ error: 'La nueva contraseña debe ser distinta de la actual.' });
    }
    try {
        const usuario = await pool.query('SELECT password FROM usuarios WHERE id = $1', [req.usuario.id]);
        if (usuario.rows.length === 0) return res.status(404).json({ error: 'Usuario no encontrado' });

        const match = await bcrypt.compare(passwordActual, usuario.rows[0].password);
        if (!match) return res.status(400).json({ error: 'La contraseña actual es incorrecta' });

        const hashNuevo = await bcrypt.hash(nuevoPassword, 10);
        await pool.query(
            'UPDATE usuarios SET password = $1, requiere_cambio_password = FALSE WHERE id = $2',
            [hashNuevo, req.usuario.id]
        );
        await pool.query(
            'UPDATE sesiones SET revocada_en = NOW() WHERE usuario_id = $1 AND jti <> $2 AND revocada_en IS NULL',
            [req.usuario.id, req.usuario.jti]
        );
        res.json({ mensaje: '¡Contraseña actualizada con éxito!' });
    } catch (err) {
        console.error('Error al cambiar contraseña:', err);
        res.status(500).json({ error: 'Error del servidor al cambiar contraseña' });
    }
});

module.exports = router;
