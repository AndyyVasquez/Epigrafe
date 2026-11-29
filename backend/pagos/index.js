// Punto único de acceso al proveedor de pagos.
//
// Para integrar una pasarela real en el futuro:
//   1. Crear pagos/proveedores/<nombre>.js que exporte { nombre, cobrar } con el
//      mismo contrato que proveedores/simulado.js.
//   2. Registrarlo en PROVEEDORES.
//   3. Definir la variable de entorno PAGOS_PROVEEDOR=<nombre>.
// El resto del flujo (controlador, tablas, frontend) no necesita cambiar, salvo
// que el frontend tendrá que obtener el token de la pasarela en lugar del simulado.
const simulado = require('./proveedores/simulado');

const PROVEEDORES = {
    simulado,
};

function obtenerProveedor() {
    const nombre = (process.env.PAGOS_PROVEEDOR || 'simulado').trim().toLowerCase();
    const proveedor = PROVEEDORES[nombre];
    if (!proveedor) {
        throw new Error(`Proveedor de pagos desconocido: "${nombre}"`);
    }
    return proveedor;
}

module.exports = { obtenerProveedor };
