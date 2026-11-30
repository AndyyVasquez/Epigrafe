// Punto de entrada: prepara el esquema de la base de datos y abre el puerto.
// La configuración de Express y las rutas están en app.js y routes/.
const app = require('./app');
const { inicializarEsquema, limpiarCaducados } = require('./models/esquema');
const { obtenerMensajeria } = require('./notificaciones/push');

const PORT = process.env.PORT || 3000;

// Se crean las tablas de sesiones/vinculación antes de aceptar peticiones.
// Si no se pueden crear, el servidor no arranca (fail-closed): sin ellas
// ningún token podría validarse.
inicializarEsquema()
    .then(() => {
        limpiarCaducados();
        setInterval(limpiarCaducados, 60 * 60 * 1000);
        obtenerMensajeria(); // informa en el log si las notificaciones push están activas
        app.listen(PORT, () => {
            console.log(`Servidor corriendo en el puerto ${PORT}`);
        });
    })
    .catch((err) => {
        console.error('No se pudo preparar el esquema de sesiones:', err);
        process.exit(1);
    });
