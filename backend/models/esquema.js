const pool = require('./db');

// Tablas de seguridad que crea el propio servidor al arrancar (idempotente).
//
// V6 — sesiones: cada token emitido (web o reloj) tiene una fila identificada por
//      su "jti". Cerrar sesión o desvincular un reloj marca la fila como revocada,
//      y el middleware rechaza el token aunque su firma y su expiración sigan siendo válidas.
// V2 — vinculaciones_reloj: códigos temporales para enlazar un reloj con una cuenta
//      de personal desde la web (abierta en el teléfono).
const SQL_ESQUEMA = `
CREATE TABLE IF NOT EXISTS sesiones (
    jti          UUID PRIMARY KEY,
    usuario_id   INTEGER NOT NULL REFERENCES usuarios(id) ON DELETE CASCADE,
    tipo         VARCHAR(10) NOT NULL DEFAULT 'web',   -- 'web' | 'reloj'
    descripcion  VARCHAR(100),
    creada_en    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expira_en    TIMESTAMPTZ NOT NULL,
    revocada_en  TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_sesiones_usuario ON sesiones (usuario_id);

CREATE TABLE IF NOT EXISTS vinculaciones_reloj (
    id             SERIAL PRIMARY KEY,
    codigo         CHAR(6) NOT NULL,
    secreto_hash   CHAR(64) NOT NULL,                  -- SHA-256 del secreto que guarda el reloj
    usuario_id     INTEGER REFERENCES usuarios(id) ON DELETE CASCADE,
    creada_en      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    expira_en      TIMESTAMPTZ NOT NULL,
    confirmada_en  TIMESTAMPTZ,
    entregada_en   TIMESTAMPTZ,
    intentos       INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_vinculaciones_codigo ON vinculaciones_reloj (codigo);

-- Pagos de pedidos pickup. Hoy los registra el proveedor "simulado"; cuando se
-- integre una pasarela real se guardará aquí su referencia/ID de transacción.
-- Nunca se guarda el número completo de la tarjeta ni el CVV.
CREATE TABLE IF NOT EXISTS pagos (
    id          SERIAL PRIMARY KEY,
    pedido_id   INTEGER REFERENCES pedidos_pickup(id) ON DELETE CASCADE, -- NULL si fue rechazado
    usuario_id  INTEGER REFERENCES usuarios(id) ON DELETE SET NULL,
    proveedor   VARCHAR(30)   NOT NULL,              -- 'simulado' | futuro: 'stripe', 'mercadopago'...
    referencia  VARCHAR(100)  NOT NULL,              -- ID de la transacción en el proveedor
    metodo      VARCHAR(30)   NOT NULL,              -- 'tarjeta'
    marca       VARCHAR(20),
    ultimos4    CHAR(4),
    monto       NUMERIC(10,2) NOT NULL,
    moneda      CHAR(3)       NOT NULL DEFAULT 'MXN',
    estado      VARCHAR(20)   NOT NULL,              -- 'aprobado' | 'rechazado'
    mensaje     VARCHAR(255),
    creado_en   TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_pagos_pedido ON pagos (pedido_id);

-- Eventos culturales (club de lectura, talleres, presentaciones...).
-- Se gestionan desde el panel de administración: /admin/eventos.
CREATE TABLE IF NOT EXISTS eventos (
    id              SERIAL PRIMARY KEY,
    titulo          VARCHAR(150)  NOT NULL,
    descripcion     TEXT          NOT NULL DEFAULT '',
    tipo            VARCHAR(30)   NOT NULL DEFAULT 'otro'
                    CHECK (tipo IN ('club_lectura', 'taller', 'presentacion', 'lectura', 'musica', 'cine', 'otro')),
    fecha           DATE          NOT NULL,
    hora_inicio     TIME          NOT NULL,
    hora_fin        TIME,
    lugar           VARCHAR(150)  NOT NULL DEFAULT 'Epígrafe Cafebrería',
    libro           VARCHAR(150),                      -- obra que se comenta (club de lectura)
    autor_libro     VARCHAR(150),
    cupo            INTEGER       CHECK (cupo IS NULL OR cupo > 0),  -- NULL = sin límite
    precio          NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (precio >= 0),
    imagen          TEXT,
    publicado       BOOLEAN       NOT NULL DEFAULT TRUE,
    creado_en       TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    actualizado_en  TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_eventos_fecha ON eventos (fecha);

-- Programa de beneficios "Epígrafes" (gratuito). Una membresía por cuenta; el folio
-- es el ID digital que se presenta en caja. La bebida de bienvenida se canjea una sola vez.
CREATE TABLE IF NOT EXISTS membresias (
    id                      SERIAL PRIMARY KEY,
    usuario_id              INTEGER     NOT NULL UNIQUE REFERENCES usuarios(id) ON DELETE CASCADE,
    folio                   VARCHAR(12) NOT NULL UNIQUE,
    nivel                   VARCHAR(20) NOT NULL DEFAULT 'Lector',
    acepto_terminos_en      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    creada_en               TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    bienvenida_canjeada_en  TIMESTAMPTZ,
    bienvenida_canjeada_por INTEGER     REFERENCES usuarios(id) ON DELETE SET NULL
);

-- Mensajes del formulario "Escríbenos": se agrega el estado de lectura para el panel
-- de administración (solo si la tabla ya existe; se creó antes que este esquema).
DO $$
BEGIN
    IF to_regclass('public.mensajes_contacto') IS NOT NULL THEN
        ALTER TABLE mensajes_contacto ADD COLUMN IF NOT EXISTS leido BOOLEAN NOT NULL DEFAULT FALSE;
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS inscripciones_eventos (
    id          SERIAL PRIMARY KEY,
    evento_id   INTEGER      NOT NULL REFERENCES eventos(id) ON DELETE CASCADE,
    nombre      VARCHAR(100) NOT NULL,
    correo      VARCHAR(150) NOT NULL,
    creado_en   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    UNIQUE (evento_id, correo)
);

-- Notificaciones push al reloj (Firebase Cloud Messaging). Un token FCM por sesión de
-- reloj: si la sesión se revoca (desvincular) o caduca, el reloj deja de recibir avisos,
-- y al borrarse la sesión se borra también su token (ON DELETE CASCADE).
CREATE TABLE IF NOT EXISTS push_reloj (
    jti             UUID PRIMARY KEY REFERENCES sesiones(jti) ON DELETE CASCADE,
    token           TEXT NOT NULL,
    actualizado_en  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
`;

async function inicializarEsquema() {
    await pool.query(SQL_ESQUEMA);
}

// Borra filas que ya no sirven para nada (expiradas hace más de un día).
async function limpiarCaducados() {
    try {
        await pool.query(`DELETE FROM sesiones WHERE expira_en < NOW() - INTERVAL '1 day'`);
        await pool.query(`DELETE FROM vinculaciones_reloj WHERE expira_en < NOW() - INTERVAL '1 day'`);
    } catch (err) {
        console.error('Error al limpiar sesiones caducadas:', err.message);
    }
}

module.exports = { inicializarEsquema, limpiarCaducados };
