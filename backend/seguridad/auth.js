// Seguridad compartida por todas las rutas: secreto JWT, roles, emisión de tokens
// revocables y el middleware que valida sesión y rol.
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const pool = require('../models/db');

// H1 (auditoría) — El secreto de firma de los JWT ya NO va escrito en el código.
// Se lee de la variable de entorno JWT_SECRET. Si falta, el servidor no arranca
// (fail-closed): es preferible caer a arrancar firmando tokens con un valor conocido.
const JWT_SECRET = process.env.JWT_SECRET;
if (!JWT_SECRET) {
    console.error('FALTA la variable de entorno JWT_SECRET. Defínela antes de iniciar el servidor.');
    process.exit(1);
}

// Roles de cuentas de personas. El rol "Reloj" es solo para tokens de dispositivo (V2)
// y únicamente se acepta en las rutas que lo nombran de forma explícita.
const ROLES_WEB = ['Usuario', 'Administrador', 'Editor'];
const ROLES_PERSONAL = ['Administrador', 'Editor'];

/**
 * Un reloj vinculado por personal (Administrador/Editor) trabaja en modo "personal":
 * ve los pedidos recientes y puede cambiar su estado. Si lo vinculó un cliente, trabaja
 * en modo "cliente": solo ve los pedidos de esa cuenta y no puede modificarlos.
 */
const esRelojDePersonal = (usuario) =>
    usuario.rol === 'Reloj' && ROLES_PERSONAL.includes(usuario.rolTitular);
const DURACION_SESION_WEB_H = 2;
const DURACION_SESION_RELOJ_DIAS = 30;

/**
 * V6 — Emite un JWT con un identificador único (jti) y registra la sesión en la BD.
 * Mientras la fila exista y no esté revocada, el token es aceptado.
 */
async function emitirToken({ usuarioId, correo, rol, tipo, duracionSeg, descripcion = null }) {
    const jti = crypto.randomUUID();
    await pool.query(
        `INSERT INTO sesiones (jti, usuario_id, tipo, descripcion, expira_en)
         VALUES ($1, $2, $3, $4, NOW() + make_interval(secs => $5))`,
        [jti, usuarioId, tipo, descripcion, duracionSeg]
    );
    return jwt.sign({ id: usuarioId, correo, rol, tipo }, JWT_SECRET, {
        expiresIn: duracionSeg,
        jwtid: jti,
    });
}

const hashSha256 = (texto) => crypto.createHash('sha256').update(texto).digest('hex');

// Política de contraseñas (misma en registro y cambio de contraseña).
const PASSWORD_REGEX = /^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[!@#$%^&*])[a-zA-Z\d!@#$%^&*]{9,}$/;
const MENSAJE_PASSWORD = 'La contraseña debe tener al menos 9 caracteres, incluir una mayúscula, una minúscula, un número y un carácter especial (!@#$%^&*).';

/**
 * Valida el JWT y, además (V6), que su sesión siga activa en la BD: no revocada
 * (cierre de sesión / reloj desvinculado) y con la cuenta habilitada.
 * Sin lista de roles se acepta cualquier rol de persona, pero nunca un token de reloj.
 */
const verificarTokenyRol = (rolesPermitidos) => {
    return async (req, res, next) => {
        const token = req.headers['authorization'];

        // 401 = falta autenticarse (403 se reserva para "autenticado, pero sin permiso").
        // La web usa el 401 para mostrar "inicia sesión" en lugar de un error genérico.
        if (!token) {
            return res.status(401).json({ error: 'Acceso denegado. No se proporcionó un token.' });
        }

        let verificado;
        try {
            // Quitar el prefijo si existe
            const tokenLimpio = token.startsWith('Bearer ') ? token.slice(7, token.length) : token;
            verificado = jwt.verify(tokenLimpio, JWT_SECRET);
        } catch (err) {
            return res.status(401).json({ error: 'Token inválido o sesión expirada.' });
        }

        // Tokens emitidos antes de este cambio no traen jti: no se pueden revocar, se rechazan.
        if (!verificado.jti) {
            return res.status(401).json({ error: 'Token inválido o sesión expirada.' });
        }

        let rolTitular;
        try {
            // También se lee el rol ACTUAL del dueño de la cuenta: un reloj vinculado hereda
            // los permisos de quien lo vinculó, y si esa persona cambia de rol, el reloj también.
            const sesion = await pool.query(
                `SELECT s.revocada_en, s.expira_en, u.habilitado, r.nombre AS rol_actual
                 FROM sesiones s
                 JOIN usuarios u ON u.id = s.usuario_id
                 LEFT JOIN usuario_rol ur ON ur.usuario_id = u.id
                 LEFT JOIN roles r ON r.id = ur.rol_id
                 WHERE s.jti = $1`,
                [verificado.jti]
            );
            const fila = sesion.rows[0];
            if (!fila || fila.revocada_en || new Date(fila.expira_en) <= new Date() || !fila.habilitado) {
                return res.status(401).json({ error: 'Token inválido o sesión expirada.' });
            }
            rolTitular = fila.rol_actual;
        } catch (err) {
            console.error('Error al validar la sesión:', err);
            return res.status(500).json({ error: 'No se pudo validar la sesión.' });
        }

        req.usuario = { ...verificado, rolTitular };
        const rol = verificado.role || verificado.rol;
        const permitidos = rolesPermitidos || ROLES_WEB;
        if (!permitidos.includes(rol)) {
            return res.status(403).json({ error: 'Acceso denegado. No tienes los permisos requeridos.' });
        }

        next();
    };
};

module.exports = {
    JWT_SECRET, ROLES_WEB, ROLES_PERSONAL, esRelojDePersonal,
    DURACION_SESION_WEB_H, DURACION_SESION_RELOJ_DIAS,
    emitirToken, hashSha256, PASSWORD_REGEX, MENSAJE_PASSWORD, verificarTokenyRol,
};
