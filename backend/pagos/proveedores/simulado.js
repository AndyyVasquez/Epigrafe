// Proveedor de pagos SIMULADO.
//
// No se comunica con ninguna pasarela ni realiza cargos reales: solo decide si
// "aprueba" o "rechaza" el cobro y devuelve una referencia, con la misma forma
// de respuesta que deberá tener cualquier proveedor real que se integre después
// (Stripe, Mercado Pago, Conekta, OpenPay...).
//
// Contrato de un proveedor:
//   cobrar({ monto, moneda, metodo, descripcion, cliente })
//     -> Promise<{ aprobado: boolean, referencia: string, mensaje: string }>
//
// Tarjetas de prueba (se evalúan por los últimos 4 dígitos, que es lo único que
// el frontend envía; el número completo y el CVV nunca salen del navegador):
//   ...0002  -> rechazada (fondos insuficientes)
//   ...0069  -> rechazada (tarjeta vencida)
//   cualquier otra -> aprobada
const crypto = require('crypto');

const RECHAZOS = {
    '0002': 'La tarjeta fue rechazada por fondos insuficientes.',
    '0069': 'La tarjeta está vencida.',
};

async function cobrar({ monto, metodo }) {
    // Pequeña espera para imitar la latencia de una pasarela real.
    await new Promise((r) => setTimeout(r, 600));

    const referencia = `SIM-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
    const motivoRechazo = RECHAZOS[metodo?.ultimos4];

    if (motivoRechazo) {
        return { aprobado: false, referencia, mensaje: motivoRechazo };
    }
    if (!(monto > 0)) {
        return { aprobado: false, referencia, mensaje: 'El monto a cobrar no es válido.' };
    }
    return { aprobado: true, referencia, mensaje: 'Pago aprobado (simulado).' };
}

module.exports = { nombre: 'simulado', cobrar };
