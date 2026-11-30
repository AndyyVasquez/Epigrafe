// Pedidos pickup: consulta, alta por personal, checkout con pago y cambio de estado.
const express = require('express');
const pool = require('../models/db');
const rateLimit = require('express-rate-limit');
const { checkout } = require('../controllers/pagosController');
const { notificarCambioEstado } = require('../notificaciones/push');
const { ROLES_WEB, ROLES_PERSONAL, esRelojDePersonal, verificarTokenyRol } = require('../seguridad/auth');

const router = express.Router();

// V1 — Listar pedidos requiere sesión. Un cliente (rol Usuario) y el reloj que él vinculó
// solo ven SUS pedidos; el personal (Administrador/Editor) y sus relojes ven los 30 más recientes.
router.get('/api/pedidos', verificarTokenyRol([...ROLES_WEB, 'Reloj']), async (req, res) => {
    try {
        // Se agregan (sin romper al reloj, que ignora campos extra) los datos del pago aprobado.
        const consulta = `
            SELECT p.id, p.usuario_id, p.nombre_cliente, p.correo_cliente, p.telefono_cliente,
                   p.productos, p.total, p.estado, p.creado_en,
                   pg.referencia AS pago_referencia, pg.ultimos4 AS pago_ultimos4, pg.proveedor AS pago_proveedor
            FROM pedidos_pickup p
            LEFT JOIN LATERAL (
                SELECT referencia, ultimos4, proveedor FROM pagos
                WHERE pedido_id = p.id AND estado = 'aprobado' ORDER BY id DESC LIMIT 1
            ) pg ON TRUE`;
        const esPersonal = ROLES_PERSONAL.includes(req.usuario.rol) || esRelojDePersonal(req.usuario);
        // ?mios=1 -> solo los pedidos de la propia cuenta, aunque sea personal
        // (lo usan el banner de seguimiento y "Mi pedido": un admin no debe ver ahí el pedido de otra persona).
        const soloMios = req.query.mios === '1' || req.query.mios === 'true';
        const esCliente = !esPersonal || soloMios;
        const resultado = esCliente
            ? await pool.query(`${consulta} WHERE p.usuario_id = $1 ORDER BY p.id DESC LIMIT 15`, [req.usuario.id])
            : await pool.query(`${consulta} ORDER BY p.id DESC LIMIT 30`);
        res.status(200).json(resultado.rows);
    } catch (err) {
        console.error("Error al obtener los pedidos:", err);
        res.status(500).json({ error: 'No se pudieron obtener los pedidos.' });
    }
});
// pedidos pickup con hora de México Centro
// Los clientes ahora compran con POST /api/pagos/checkout (pago + pedido). Esta ruta,
// que crea el pedido SIN cobro, queda solo para el personal (p. ej. pedidos de mostrador).
router.post('/api/pedidos', verificarTokenyRol(['Administrador', 'Editor']), async (req, res) => {
    const { usuario_id, nombre_cliente, correo_cliente, telefono_cliente, productos, total } = req.body;

    if (!usuario_id || !correo_cliente || !Array.isArray(productos) || productos.length === 0) {
        return res.status(400).json({ error: 'Faltan datos del pedido (cliente y productos).' });
    }

    // Transacción en UNA sola conexión (con pool.query cada sentencia podía ir a otra conexión).
    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        for (const item of productos) {
            if (item && item.id) {
                const checkStock = await client.query('SELECT stock FROM productos_catalogo WHERE id = $1 FOR UPDATE', [item.id]);
                if (checkStock.rows.length > 0) {
                    if (checkStock.rows[0].stock <= 0) {
                        await client.query('ROLLBACK');
                        return res.status(400).json({ error: `Lo sentimos, el producto "${item.titulo || item.nombre}" se ha agotado.` });
                    }
                    await client.query('UPDATE productos_catalogo SET stock = stock - 1 WHERE id = $1', [item.id]);
                }
            }
        }

        // Obtener la fecha y hora exacta en la zona horaria de México Centro
        const fechaLocal = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Mexico_City' }));

        const nuevoPedido = await client.query(
            `INSERT INTO pedidos_pickup (usuario_id, nombre_cliente, correo_cliente, telefono_cliente, productos, total, estado, creado_en)
             VALUES ($1, $2, $3, $4, $5, $6, 'Preparando en mostrador', $7) RETURNING *`,
            [usuario_id, nombre_cliente, correo_cliente, telefono_cliente, JSON.stringify(productos), Number(total) || 0, fechaLocal]
        );

        await client.query('COMMIT');
        res.status(201).json({
            mensaje: '¡Pedido confirmado! Te esperamos en mostrador.',
            pedido: nuevoPedido.rows[0]
        });
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        console.error('Error en pickup:', err);
        res.status(500).json({ error: 'No se pudo procesar el pedido.' });
    } finally {
        client.release();
    }
});

// Checkout de pickup con pago (hoy simulado, ver backend/pagos/).
// Cobra primero y solo si el pago se aprueba crea el pedido y descuenta inventario.
const limiteCheckout = rateLimit({
    windowMs: 10 * 60 * 1000, max: 30, standardHeaders: true, legacyHeaders: false,
    message: { error: 'Demasiados intentos de pago. Intenta más tarde.' },
});
router.post('/api/pagos/checkout', limiteCheckout, verificarTokenyRol(ROLES_WEB), checkout);

// Estados válidos de un pedido pickup (los mismos que usan el panel y el reloj).
const ESTADOS_PEDIDO = ['Preparando en mostrador', '¡Pedido listo para recoger!', 'Entregado', 'Cancelado'];

// Cambiar el estatus de un pedido (Panel de Administración)
// H2 (auditoría) — Solo personal autorizado puede cambiar el estado de un pedido.
// V2 — También un reloj vinculado por personal autorizado.
router.patch('/api/pedidos/:id/estado', verificarTokenyRol(['Administrador', 'Editor', 'Reloj']), async (req, res) => {
    const { id } = req.params;
    const { estado } = req.body || {};
    if (!Number.isInteger(Number(id)) || Number(id) <= 0) {
        return res.status(400).json({ error: 'Identificador inválido.' });
    }
    if (!ESTADOS_PEDIDO.includes(estado)) {
        return res.status(400).json({ error: 'Estado de pedido no válido.' });
    }

    // Un reloj vinculado por un cliente es solo de consulta
    if (req.usuario.rol === 'Reloj' && !esRelojDePersonal(req.usuario)) {
        return res.status(403).json({ error: 'Este reloj solo puede consultar tus pedidos.' });
    }

    try {
        const resultado = await pool.query(
            'UPDATE pedidos_pickup SET estado = $1 WHERE id = $2 RETURNING *',
            [estado, id]
        );

        if (resultado.rows.length === 0) {
            return res.status(404).json({ error: 'Pedido no encontrado.' });
        }

        res.json({
            mensaje: 'Estatus del pedido actualizado con éxito.',
            pedido: resultado.rows[0]
        });
        // Aviso al reloj del cliente (en segundo plano: no retrasa la respuesta)
        notificarCambioEstado(resultado.rows[0]);
    } catch (err) {
        console.error('Error al actualizar estatus:', err);
        res.status(500).json({ error: 'No se pudo actualizar el estatus.' });
    }
});

module.exports = router;
