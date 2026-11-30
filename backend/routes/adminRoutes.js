// Panel de administración: cuentas de usuario y mensajes de contacto.
const express = require('express');
const pool = require('../models/db');
const { verificarTokenyRol } = require('../seguridad/auth');

const router = express.Router();

// Rutas Protegidas 
router.get('/api/admin/dashboard', verificarTokenyRol(['Administrador']), (req, res) => {
    res.json({ contenido: 'Bienvenido al panel de administración de Epígrafe.' });
});

router.get('/api/editor/catalogo', verificarTokenyRol(['Administrador', 'Editor']), (req, res) => {
    res.json({ contenido: 'Módulo de edición de catálogo disponible.' });
});


// Gestión de cuentas de usuario (solo Administrador)
// Equivalente web de habilitar/deshabilitar cuentas de un sistema operativo:
// una cuenta deshabilitada NUNCA se borra, solo se le impide iniciar sesión.

// Lista todos los usuarios con su estado, grupo (rol) y metadatos de cuenta.
router.get('/api/admin/usuarios', verificarTokenyRol(['Administrador']), async (req, res) => {
    try {
        const resultado = await pool.query(
            `SELECT u.id, u.nombre, u.apellidos, u.correo, u.habilitado,
                    u.creado_en, u.ultimo_login, u.requiere_cambio_password,
                    r.nombre AS rol
             FROM usuarios u
             LEFT JOIN usuario_rol ur ON ur.usuario_id = u.id
             LEFT JOIN roles r ON r.id = ur.rol_id
             ORDER BY u.creado_en DESC`
        );
        res.json(resultado.rows);
    } catch (err) {
        console.error('Error al listar usuarios:', err);
        res.status(500).json({ error: 'No se pudo obtener la lista de usuarios.' });
    }
});

// Habilita o deshabilita una cuenta. Nunca elimina al usuario ni sus datos.
router.patch('/api/admin/usuarios/:id/estado', verificarTokenyRol(['Administrador']), async (req, res) => {
    const { id } = req.params;
    const { habilitado } = req.body;

    if (typeof habilitado !== 'boolean') {
        return res.status(400).json({ error: 'El campo "habilitado" debe ser true o false.' });
    }

    // Un administrador no puede deshabilitarse a sí mismo, para evitar
    // quedarse fuera del sistema sin nadie que pueda revertirlo.
    if (Number(id) === req.usuario.id && habilitado === false) {
        return res.status(400).json({ error: 'No puedes deshabilitar tu propia cuenta.' });
    }

    try {
        const resultado = await pool.query(
            'UPDATE usuarios SET habilitado = $1 WHERE id = $2 RETURNING id, nombre, habilitado',
            [habilitado, id]
        );

        if (resultado.rows.length === 0) {
            return res.status(404).json({ error: 'Usuario no encontrado.' });
        }

        // V6 — Al deshabilitar, se revocan sus sesiones abiertas (web y relojes vinculados),
        // para que al volver a habilitarla no "reviva" ningún token anterior.
        if (!habilitado) {
            await pool.query(
                'UPDATE sesiones SET revocada_en = NOW() WHERE usuario_id = $1 AND revocada_en IS NULL',
                [id]
            );
        }

        res.json({
            mensaje: habilitado ? 'Cuenta habilitada correctamente.' : 'Cuenta deshabilitada correctamente.',
            usuario: resultado.rows[0],
        });
    } catch (err) {
        console.error('Error al cambiar estado del usuario:', err);
        res.status(500).json({ error: 'No se pudo actualizar el estado de la cuenta.' });
    }
});

// ── Mensajes del formulario "Escríbenos" (solo Administrador) ──────────────
// Lista los mensajes más recientes. ?estado=no_leidos para ver solo los pendientes.
router.get('/api/admin/mensajes', verificarTokenyRol(['Administrador']), async (req, res) => {
    try {
        const soloNoLeidos = req.query.estado === 'no_leidos';
        const { rows } = await pool.query(
            `SELECT id, nombre, correo, asunto, mensaje, leido, creado_en
             FROM mensajes_contacto
             ${soloNoLeidos ? 'WHERE leido = FALSE' : ''}
             ORDER BY creado_en DESC, id DESC
             LIMIT 200`
        );
        res.json(rows);
    } catch (err) {
        console.error('Error al listar mensajes:', err);
        res.status(500).json({ error: 'No se pudieron obtener los mensajes.' });
    }
});

// Marca un mensaje como leído / no leído.
router.patch('/api/admin/mensajes/:id', verificarTokenyRol(['Administrador']), async (req, res) => {
    const id = Number(req.params.id);
    const { leido } = req.body || {};
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Identificador inválido.' });
    if (typeof leido !== 'boolean') return res.status(400).json({ error: 'El campo "leido" debe ser true o false.' });
    try {
        const r = await pool.query('UPDATE mensajes_contacto SET leido = $1 WHERE id = $2 RETURNING id', [leido, id]);
        if (r.rows.length === 0) return res.status(404).json({ error: 'Mensaje no encontrado.' });
        res.json({ mensaje: leido ? 'Mensaje marcado como leído.' : 'Mensaje marcado como no leído.' });
    } catch (err) {
        console.error('Error al actualizar mensaje:', err);
        res.status(500).json({ error: 'No se pudo actualizar el mensaje.' });
    }
});

router.delete('/api/admin/mensajes/:id', verificarTokenyRol(['Administrador']), async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Identificador inválido.' });
    try {
        const r = await pool.query('DELETE FROM mensajes_contacto WHERE id = $1', [id]);
        if (r.rowCount === 0) return res.status(404).json({ error: 'Mensaje no encontrado.' });
        res.json({ mensaje: 'Mensaje eliminado.' });
    } catch (err) {
        console.error('Error al eliminar mensaje:', err);
        res.status(500).json({ error: 'No se pudo eliminar el mensaje.' });
    }
});

// Marca/desmarca que un usuario deba cambiar su contraseña en el próximo inicio de sesión.
// (El panel de administración ya la llamaba, pero la ruta no existía.)
router.patch('/api/admin/usuarios/:id/requiere-cambio-password', verificarTokenyRol(['Administrador']), async (req, res) => {
    const id = Number(req.params.id);
    const { requiereCambioPassword } = req.body || {};
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Identificador inválido.' });
    if (typeof requiereCambioPassword !== 'boolean') {
        return res.status(400).json({ error: 'El campo "requiereCambioPassword" debe ser true o false.' });
    }
    try {
        const r = await pool.query(
            'UPDATE usuarios SET requiere_cambio_password = $1 WHERE id = $2 RETURNING id',
            [requiereCambioPassword, id]
        );
        if (r.rows.length === 0) return res.status(404).json({ error: 'Usuario no encontrado.' });
        res.json({ mensaje: 'Usuario actualizado.' });
    } catch (err) {
        console.error('Error al actualizar requiere_cambio_password:', err);
        res.status(500).json({ error: 'No se pudo actualizar el usuario.' });
    }
});

module.exports = router;
