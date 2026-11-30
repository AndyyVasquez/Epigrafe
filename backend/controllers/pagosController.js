const pool = require('../models/db');
const { obtenerProveedor } = require('../pagos');
const { notificarPedidoNuevo } = require('../notificaciones/push');

const MONEDA = 'MXN';
const PORCENTAJE_DESCUENTO_PROMO = 15;
const METODOS_PERMITIDOS = ['tarjeta'];
const MARCAS_PERMITIDAS = ['visa', 'mastercard', 'amex', 'otra'];

// Misma regla que muestra el carrito en el frontend: el cupón de descuento
// universitario (o cualquier promo con "15%") no suma al subtotal, sino que
// aplica un 15 % de descuento sobre el resto de productos.
const esCuponDescuento = (producto) => {
    const nombre = String(producto.titulo || producto.nombre || '').toLowerCase();
    return nombre.includes('descuento universitario') || nombre.includes('15%');
};

const redondear = (n) => Math.round(n * 100) / 100;

function validarMetodoPago(metodo) {
    if (!metodo || !METODOS_PERMITIDOS.includes(metodo.tipo)) {
        return 'Selecciona un método de pago válido.';
    }
    if (!/^\d{4}$/.test(String(metodo.ultimos4 || ''))) {
        return 'Los datos de la tarjeta no son válidos.';
    }
    if (!metodo.titular || String(metodo.titular).trim().length < 3) {
        return 'Escribe el nombre del titular de la tarjeta.';
    }
    return null;
}

/**
 * POST /api/pagos/checkout
 * Cobra el carrito con el proveedor configurado y, solo si el pago se aprueba,
 * descuenta inventario y registra el pedido de pickup.
 *
 * El total y los precios se recalculan en el servidor a partir del catálogo:
 * no se confía en lo que envíe el navegador.
 */
async function checkout(req, res) {
    const { nombre_cliente, correo_cliente, telefono_cliente, productos, metodo_pago } = req.body || {};
    const usuarioId = req.usuario.id; // del token, nunca del body

    if (!Array.isArray(productos) || productos.length === 0) {
        return res.status(400).json({ error: 'Tu carrito de pickup está vacío.' });
    }
    if (productos.length > 50) {
        return res.status(400).json({ error: 'El carrito tiene demasiados productos.' });
    }
    if (!nombre_cliente || !String(nombre_cliente).trim() || !correo_cliente) {
        return res.status(400).json({ error: 'Completa tu nombre y correo para el pedido.' });
    }
    const errorMetodo = validarMetodoPago(metodo_pago);
    if (errorMetodo) {
        return res.status(400).json({ error: errorMetodo });
    }

    // Cantidad pedida por producto (el carrito guarda una entrada por unidad).
    const cantidades = new Map();
    for (const item of productos) {
        const id = Number(item?.id);
        if (!Number.isInteger(id) || id <= 0) {
            return res.status(400).json({ error: 'El carrito contiene un producto no válido.' });
        }
        cantidades.set(id, (cantidades.get(id) || 0) + 1);
    }

    let proveedor;
    try {
        proveedor = obtenerProveedor();
    } catch (err) {
        console.error(err.message);
        return res.status(500).json({ error: 'El servicio de pagos no está disponible.' });
    }

    const metodo = {
        tipo: metodo_pago.tipo,
        titular: String(metodo_pago.titular).trim().slice(0, 100),
        ultimos4: String(metodo_pago.ultimos4),
        marca: MARCAS_PERMITIDAS.includes(metodo_pago.marca) ? metodo_pago.marca : 'otra',
    };

    const client = await pool.connect();
    try {
        await client.query('BEGIN');

        // Bloquea las filas para que dos compras simultáneas no vendan el mismo stock.
        const ids = [...cantidades.keys()];
        const { rows } = await client.query(
            'SELECT * FROM productos_catalogo WHERE id = ANY($1::int[]) FOR UPDATE',
            [ids]
        );
        const catalogo = new Map(rows.map((r) => [r.id, r]));

        let subtotal = 0;
        let descuentoPct = 0;
        const productosPedido = [];

        for (const [id, cantidad] of cantidades) {
            const prod = catalogo.get(id);
            if (!prod) {
                await client.query('ROLLBACK');
                return res.status(400).json({ error: 'Uno de los productos ya no está disponible.' });
            }
            const nombre = prod.titulo || prod.nombre;
            if (prod.stock !== null && prod.stock !== undefined && Number(prod.stock) < cantidad) {
                await client.query('ROLLBACK');
                return res.status(400).json({
                    error: Number(prod.stock) <= 0
                        ? `Lo sentimos, "${nombre}" se ha agotado.`
                        : `Solo quedan ${prod.stock} unidad(es) de "${nombre}".`,
                });
            }

            if (esCuponDescuento(prod)) {
                descuentoPct = PORCENTAJE_DESCUENTO_PROMO;
            } else {
                subtotal += Number(prod.precio || 0) * cantidad;
            }

            for (let i = 0; i < cantidad; i++) {
                productosPedido.push({
                    id: prod.id,
                    titulo: prod.titulo || null,
                    nombre: prod.nombre || null,
                    categoria: prod.categoria || null,
                    precio: prod.precio !== null ? Number(prod.precio) : null,
                });
            }
        }

        const total = redondear(Math.max(0, subtotal - (subtotal * descuentoPct) / 100));
        if (total <= 0) {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'El total del pedido debe ser mayor a cero.' });
        }

        // Cobro con el proveedor configurado (hoy: simulado).
        const resultado = await proveedor.cobrar({
            monto: total,
            moneda: MONEDA,
            metodo,
            descripcion: `Pedido pickup Epígrafe (${productosPedido.length} producto/s)`,
            cliente: { id: usuarioId, nombre: nombre_cliente, correo: correo_cliente },
        });

        if (!resultado.aprobado) {
            await client.query('ROLLBACK');
            // Se deja constancia del intento rechazado (sin pedido asociado).
            await pool.query(
                `INSERT INTO pagos (pedido_id, usuario_id, proveedor, referencia, metodo, marca, ultimos4, monto, moneda, estado, mensaje)
                 VALUES (NULL, $1, $2, $3, $4, $5, $6, $7, $8, 'rechazado', $9)`,
                [usuarioId, proveedor.nombre, resultado.referencia, metodo.tipo, metodo.marca, metodo.ultimos4, total, MONEDA, resultado.mensaje]
            ).catch((e) => console.error('No se pudo registrar el pago rechazado:', e.message));
            return res.status(402).json({ error: resultado.mensaje || 'El pago fue rechazado.' });
        }

        for (const [id, cantidad] of cantidades) {
            const prod = catalogo.get(id);
            if (prod.stock !== null && prod.stock !== undefined) {
                await client.query('UPDATE productos_catalogo SET stock = stock - $1 WHERE id = $2', [cantidad, id]);
            }
        }

        // Fecha y hora en la zona horaria de México Centro (igual que POST /api/pedidos).
        const fechaLocal = new Date(new Date().toLocaleString('en-US', { timeZone: 'America/Mexico_City' }));

        const pedido = await client.query(
            `INSERT INTO pedidos_pickup (usuario_id, nombre_cliente, correo_cliente, telefono_cliente, productos, total, estado, creado_en)
             VALUES ($1, $2, $3, $4, $5, $6, 'Preparando en mostrador', $7) RETURNING *`,
            [
                usuarioId,
                String(nombre_cliente).trim().slice(0, 150),
                String(correo_cliente).trim().slice(0, 150),
                String(telefono_cliente || 'No proporcionado').trim().slice(0, 30),
                JSON.stringify(productosPedido),
                total,
                fechaLocal,
            ]
        );

        const pago = await client.query(
            `INSERT INTO pagos (pedido_id, usuario_id, proveedor, referencia, metodo, marca, ultimos4, monto, moneda, estado, mensaje)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'aprobado', $10)
             RETURNING id, referencia, proveedor, metodo, marca, ultimos4, monto, moneda, estado, creado_en`,
            [pedido.rows[0].id, usuarioId, proveedor.nombre, resultado.referencia, metodo.tipo, metodo.marca, metodo.ultimos4, total, MONEDA, resultado.mensaje]
        );

        await client.query('COMMIT');

        // Solo después del COMMIT: no se avisa de un pedido que pudiera revertirse.
        // Va en segundo plano y nunca hace fallar el cobro.
        notificarPedidoNuevo(pedido.rows[0]);

        return res.status(201).json({
            mensaje: '¡Pago realizado! Te esperamos en mostrador.',
            pedido: pedido.rows[0],
            pago: pago.rows[0],
        });
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        console.error('Error en checkout:', err);
        return res.status(500).json({ error: 'No se pudo procesar el pago. Intenta de nuevo.' });
    } finally {
        client.release();
    }
}

module.exports = { checkout };
