// Carga variables de entorno desde un archivo .env en desarrollo local.
// En producción (Render) las variables se definen en el panel y dotenv no hace falta.
try { require('dotenv').config(); } catch (_) { /* dotenv es opcional en producción */ }
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const { verificarTokenyRol } = require('./seguridad/auth');
const contactoRoutes = require('./routes/contactoRoutes');
const crearRutasEventos = require('./routes/eventosRoutes');
const crearRutasMembresia = require('./routes/membresiaRoutes');
const authRoutes = require('./routes/authRoutes');
const adminRoutes = require('./routes/adminRoutes');
const pedidosRoutes = require('./routes/pedidosRoutes');
const relojRoutes = require('./routes/relojRoutes');
const catalogoRoutes = require('./routes/catalogoRoutes');

// Construye la aplicación Express (sin abrir el puerto): server.js la arranca y las
// pruebas de integración la levantan en un puerto temporal.
const app = express();

// Render pone un proxy delante: sin esto todas las peticiones parecen venir de la
// misma IP y los límites de peticiones (rate limit) serían globales en vez de por cliente.
app.set('trust proxy', 1);

// Express genera un ETag automático para cada respuesta JSON. Eso está bien
// para contenido estático, pero es peligroso en una API con datos sensibles
// y cambiantes: el navegador puede terminar recibiendo un 304 "sin cambios"
// con cuerpo vacío en vez de los datos reales, o mostrar datos desactualizados
// después de habilitar/deshabilitar un usuario. Lo desactivamos globalmente.
app.disable('etag');
// Oculta la cabecera X-Powered-By: Express (no anunciar la tecnología del servidor).
app.disable('x-powered-by');

// H3 (auditoría) — Cabeceras de seguridad HTTP (HSTS, X-Content-Type-Options,
// X-Frame-Options, etc.). helmet ya estaba importado pero nunca se activaba.
app.use(helmet());

// H4 (auditoría) — CORS restringido a los orígenes permitidos en vez de "*".
// Se definen en la variable CORS_ORIGINS (separados por comas). Las peticiones
// sin cabecera Origin (app Wear con OkHttp, curl, apps móviles) se permiten,
// porque CORS solo protege a los navegadores.
const origenesPermitidos = (process.env.CORS_ORIGINS || '')
    .split(',')
    .map(o => o.trim())
    .filter(Boolean);
app.use(cors({
    origin: (origin, callback) => {
        if (!origin || origenesPermitidos.length === 0 || origenesPermitidos.includes(origin)) {
            return callback(null, true);
        }
        return callback(new Error('Origen no permitido por CORS'));
    }
}));
// Límite del cuerpo de las peticiones: pequeño por defecto (evita abusos de memoria)
// y más amplio solo en las rutas que suben imágenes en base64 (catálogo y eventos).
const jsonConImagenes = express.json({ limit: '6mb' });
const jsonNormal = express.json({ limit: '100kb' });
app.use((req, res, next) =>
    (/^\/api\/(catalogo|eventos)/.test(req.path) ? jsonConImagenes : jsonNormal)(req, res, next)
);
app.use(express.urlencoded({ limit: '100kb', extended: true }));

// Ninguna respuesta de esta API debe guardarse en caché del navegador.
app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store');
    next();
});

app.use('/api/contacto', contactoRoutes);

// Salud del servicio: la web la llama al abrir para "despertar" el servidor de Render
// (plan gratuito) mientras la persona navega. No toca la base de datos.
app.get('/api/salud', (req, res) => {
    res.json({ estado: 'ok', hora: new Date().toISOString() });
});

app.use(authRoutes);
// Eventos culturales y club de lectura (ver routes/eventosRoutes.js)
const rutasEventos = crearRutasEventos(verificarTokenyRol);
app.use('/api/eventos', rutasEventos.eventos);
app.use('/api/club-lectura', rutasEventos.club);

// Programa de beneficios "Epígrafes" (ver routes/membresiaRoutes.js)
app.use('/api/membresia', crearRutasMembresia(verificarTokenyRol));

app.use(adminRoutes);
app.use(pedidosRoutes);
app.use(relojRoutes);
app.use(catalogoRoutes);

// El formulario "Escríbenos" se atiende en routes/contactoRoutes.js (con validación y
// límite de envíos). Aquí había una ruta duplicada sin validar que nunca llegaba a ejecutarse.

// Rutas inexistentes de la API -> 404 en JSON (en vez de la página HTML de Express).
app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Recurso no encontrado.' });
});

// Manejador de errores global: nunca se envían trazas ni detalles internos al cliente.
app.use((err, req, res, next) => {
    if (err.type === 'entity.too.large') {
        return res.status(413).json({ error: 'La petición es demasiado grande.' });
    }
    if (err.type === 'entity.parse.failed') {
        return res.status(400).json({ error: 'El cuerpo de la petición no es JSON válido.' });
    }
    if (err.message === 'Origen no permitido por CORS') {
        return res.status(403).json({ error: 'Origen no permitido.' });
    }
    if (err.code === '23514' || err.code === '22P02' || err.code === '22007' || err.code === '22008') {
        return res.status(400).json({ error: 'Algún dato no tiene un formato válido.' });
    }
    console.error('Error no controlado:', err);
    res.status(500).json({ error: 'Error interno del servidor.' });
});

module.exports = app;
