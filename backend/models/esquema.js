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
