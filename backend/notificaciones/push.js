const pool = require('../models/db');

// ─────────────────────────────────────────────────────────────────────────────
// Notificaciones push al reloj Wear OS con Firebase Cloud Messaging (FCM).
//
// El servidor no habla con el reloj directamente: entrega el mensaje a FCM y Google
// lo hace llegar al reloj aunque la app esté cerrada y la pantalla muestre la hora.
//
// Configuración: variable de entorno FIREBASE_SERVICE_ACCOUNT con el JSON de la cuenta
// de servicio de Firebase (tal cual o codificado en base64). Si no está definida, las
// notificaciones quedan desactivadas y el resto de la API funciona igual.
//
// Privacidad: los mensajes pasan por los servidores de Google, así que solo llevan lo
// mínimo para el aviso (número de pedido, estado, total y el nombre abreviado).
// ─────────────────────────────────────────────────────────────────────────────

const ROLES_PERSONAL = ['Administrador', 'Editor'];

// Errores de FCM que significan que el token ya no sirve (app desinstalada, datos borrados...)
const ERRORES_TOKEN_INVALIDO = new Set([
    'messaging/registration-token-not-registered',
    'messaging/invalid-registration-token',
    'messaging/invalid-argument',
]);

let mensajeria = null; // instancia de Messaging de firebase-admin
let inicializado = false;

function leerCuentaDeServicio() {
    const valor = (process.env.FIREBASE_SERVICE_ACCOUNT || '').trim();
    if (!valor) return null;
    const json = valor.startsWith('{') ? valor : Buffer.from(valor, 'base64').toString('utf8');
    return JSON.parse(json);
}

function obtenerMensajeria() {
    if (inicializado) return mensajeria;
    inicializado = true;
    try {
        const cuenta = leerCuentaDeServicio();
        if (!cuenta) {
            console.log('Notificaciones push desactivadas: falta FIREBASE_SERVICE_ACCOUNT.');
            return null;
        }
        const { initializeApp, cert } = require('firebase-admin/app');
        const { getMessaging } = require('firebase-admin/messaging');
        const app = initializeApp({ credential: cert(cuenta) }, 'epigrafe-push');
        mensajeria = getMessaging(app);
        console.log(`Notificaciones push activas (proyecto ${cuenta.project_id}).`);
    } catch (err) {
        // Nunca se imprime el contenido de la credencial, solo el motivo
        console.error('No se pudieron activar las notificaciones push:', err.message);
        mensajeria = null;
    }
    return mensajeria;
}

/** Tokens de los relojes activos (no revocados ni caducados) de una cuenta. */
async function tokensDeUsuario(usuarioId) {
    const r = await pool.query(
        `SELECT p.jti, p.token
         FROM push_reloj p JOIN sesiones s ON s.jti = p.jti
         WHERE s.usuario_id = $1 AND s.tipo = 'reloj'
           AND s.revocada_en IS NULL AND s.expira_en > NOW()`,
        [usuarioId]
    );
    return r.rows;
}

/** Tokens de los relojes activos vinculados por personal (rol ACTUAL Administrador/Editor). */
async function tokensDePersonal() {
    const r = await pool.query(
        `SELECT DISTINCT p.jti, p.token
         FROM push_reloj p
         JOIN sesiones s ON s.jti = p.jti
         JOIN usuario_rol ur ON ur.usuario_id = s.usuario_id
         JOIN roles r ON r.id = ur.rol_id
         WHERE s.tipo = 'reloj' AND s.revocada_en IS NULL AND s.expira_en > NOW()
           AND r.nombre = ANY($1)`,
        [ROLES_PERSONAL]
    );
    return r.rows;
}

/**
 * Envía un mensaje de solo datos y prioridad alta: así despierta al reloj aunque esté
 * en reposo, y es la app del reloj quien arma la notificación (canal, vibración, icono).
 */
async function enviar(destinos, datos) {
    const fcm = obtenerMensajeria();
    if (!fcm || destinos.length === 0) return;

    const respuesta = await fcm.sendEachForMulticast({
        tokens: destinos.map((d) => d.token),
        // FCM exige que todos los valores de "data" sean texto
        data: Object.fromEntries(Object.entries(datos).map(([k, v]) => [k, String(v)])),
        android: { priority: 'high', ttl: 60 * 60 * 1000 }, // si el reloj está apagado, el aviso vale 1 h
    });

    // Limpiar los tokens que FCM ya no reconoce
    const invalidos = [];
    respuesta.responses.forEach((r, i) => {
        if (!r.success && ERRORES_TOKEN_INVALIDO.has(r.error?.code)) invalidos.push(destinos[i].jti);
    });
    if (invalidos.length > 0) {
        await pool.query('DELETE FROM push_reloj WHERE jti = ANY($1::uuid[])', [invalidos]);
    }
    console.log(`Push "${datos.tipo}": ${respuesta.successCount} enviadas, ${respuesta.failureCount} fallidas.`);
}

/** "Ana Fernández" -> "Ana F." (no se manda el nombre completo a través de FCM). */
function nombreAbreviado(nombre) {
    const partes = String(nombre || '').trim().split(/\s+/).filter(Boolean);
    if (partes.length === 0) return 'Cliente';
    if (partes.length === 1) return partes[0];
    return `${partes[0]} ${partes[1][0]}.`;
}

/**
 * Las funciones públicas nunca lanzan errores ni hacen esperar a quien las llama:
 * una notificación que falla no debe romper el cambio de estado ni el cobro.
 */
function enSegundoPlano(nombre, tarea) {
    Promise.resolve()
        .then(tarea)
        .catch((err) => console.error(`Error al enviar notificación (${nombre}):`, err.message));
}

/** Al cliente: el estado de su pedido cambió. */
function notificarCambioEstado(pedido) {
    if (!pedido?.usuario_id) return;
    enSegundoPlano('cambio de estado', async () => {
        await enviar(await tokensDeUsuario(pedido.usuario_id), {
            tipo: 'estado_pedido',
            pedidoId: pedido.id,
            estado: pedido.estado,
            titulo: `Tu pedido #${pedido.id}`,
            cuerpo: pedido.estado,
        });
    });
}

/** Al cliente (confirmación) y a los relojes del personal (pedido nuevo en mostrador). */
function notificarPedidoNuevo(pedido) {
    if (!pedido) return;
    enSegundoPlano('pedido nuevo', async () => {
        if (pedido.usuario_id) {
            await enviar(await tokensDeUsuario(pedido.usuario_id), {
                tipo: 'pedido_confirmado',
                pedidoId: pedido.id,
                estado: pedido.estado,
                titulo: `Pedido #${pedido.id} confirmado`,
                cuerpo: `${pedido.estado} · $${pedido.total}`,
            });
        }
        await enviar(await tokensDePersonal(), {
            tipo: 'pedido_nuevo',
            pedidoId: pedido.id,
            estado: pedido.estado,
            titulo: `Nuevo pedido #${pedido.id}`,
            cuerpo: `${nombreAbreviado(pedido.nombre_cliente)} · $${pedido.total}`,
        });
    });
}

module.exports = { notificarCambioEstado, notificarPedidoNuevo, obtenerMensajeria, nombreAbreviado };
