const pool = require('../models/db');

// "Hoy" en la zona horaria de la cafebrería, no la del servidor (Render corre en UTC).
const HOY_MX = `(NOW() AT TIME ZONE 'America/Mexico_City')::date`;

// Columnas públicas + número de inscritos (subconsulta para no duplicar filas).
const SELECT_EVENTO = `
    SELECT e.id, e.titulo, e.descripcion, e.tipo,
           to_char(e.fecha, 'YYYY-MM-DD') AS fecha,
           to_char(e.hora_inicio, 'HH24:MI') AS hora_inicio,
           to_char(e.hora_fin, 'HH24:MI') AS hora_fin,
           e.lugar, e.libro, e.autor_libro, e.cupo, e.precio, e.imagen, e.publicado,
           (SELECT COUNT(*)::int FROM inscripciones_eventos i WHERE i.evento_id = e.id) AS inscritos
    FROM eventos e`;

const CAMPOS = ['titulo', 'descripcion', 'tipo', 'fecha', 'hora_inicio', 'hora_fin', 'lugar',
    'libro', 'autor_libro', 'cupo', 'precio', 'imagen', 'publicado'];

// Normaliza el cuerpo ya validado: cadenas vacías -> NULL en los campos opcionales.
function valoresDesdeBody(body) {
    const vacioANull = (v) => (v === '' || v === undefined ? null : v);
    return [
        body.titulo.trim(),
        (body.descripcion || '').trim(),
        body.tipo || 'otro',
        body.fecha,
        body.hora_inicio,
        vacioANull(body.hora_fin),
        (body.lugar || '').trim() || 'Epígrafe Cafebrería',
        vacioANull(body.libro?.trim?.()),
        vacioANull(body.autor_libro?.trim?.()),
        vacioANull(body.cupo) === null ? null : Number(body.cupo),
        Number(body.precio || 0),
        vacioANull(body.imagen),
        body.publicado === undefined ? true : Boolean(body.publicado),
    ];
}

// GET /api/eventos  (público)
// ?tipo=club_lectura  ?mes=2026-12  ?limite=5
// Sin "mes" devuelve los próximos eventos (desde hoy). Solo eventos publicados.
async function listarPublicos(req, res, next) {
    const { tipo, mes } = req.query;
    const limite = Math.min(Math.max(parseInt(req.query.limite, 10) || 100, 1), 100);
    const condiciones = ['e.publicado = TRUE'];
    const valores = [];

    if (tipo) {
        valores.push(String(tipo));
        condiciones.push(`e.tipo = $${valores.length}`);
    }
    if (mes && /^\d{4}-(0[1-9]|1[0-2])$/.test(String(mes))) {
        valores.push(`${mes}-01`);
        condiciones.push(`date_trunc('month', e.fecha) = $${valores.length}::date`);
    } else {
        condiciones.push(`e.fecha >= ${HOY_MX}`);
    }
    valores.push(limite);

    try {
        const { rows } = await pool.query(
            `${SELECT_EVENTO} WHERE ${condiciones.join(' AND ')}
             ORDER BY e.fecha, e.hora_inicio LIMIT $${valores.length}`,
            valores
        );
        res.json(rows);
    } catch (err) {
        next(err);
    }
}

// GET /api/eventos/admin  (Administrador / Editor): todos, incluidos borradores y pasados.
async function listarAdmin(req, res, next) {
    try {
        const { rows } = await pool.query(`${SELECT_EVENTO} ORDER BY e.fecha DESC, e.hora_inicio DESC`);
        res.json(rows);
    } catch (err) {
        next(err);
    }
}

async function crear(req, res, next) {
    try {
        const { rows } = await pool.query(
            `INSERT INTO eventos (${CAMPOS.join(', ')})
             VALUES (${CAMPOS.map((_, i) => `$${i + 1}`).join(', ')}) RETURNING id`,
            valoresDesdeBody(req.body)
        );
        res.status(201).json({ mensaje: 'Evento creado correctamente.', id: rows[0].id });
    } catch (err) {
        next(err);
    }
}

async function actualizar(req, res, next) {
    const id = Number(req.params.id);
    try {
        const valores = valoresDesdeBody(req.body);
        valores.push(id);
        const { rowCount } = await pool.query(
            `UPDATE eventos SET ${CAMPOS.map((c, i) => `${c} = $${i + 1}`).join(', ')}, actualizado_en = NOW()
             WHERE id = $${valores.length}`,
            valores
        );
        if (rowCount === 0) return res.status(404).json({ error: 'Evento no encontrado.' });
        res.json({ mensaje: 'Evento actualizado correctamente.' });
    } catch (err) {
        next(err);
    }
}

async function eliminar(req, res, next) {
    try {
        const { rowCount } = await pool.query('DELETE FROM eventos WHERE id = $1', [Number(req.params.id)]);
        if (rowCount === 0) return res.status(404).json({ error: 'Evento no encontrado.' });
        res.json({ mensaje: 'Evento eliminado.' });
    } catch (err) {
        next(err);
    }
}

// GET /api/eventos/:id/inscripciones  (Administrador / Editor)
async function listarInscripciones(req, res, next) {
    try {
        const { rows } = await pool.query(
            `SELECT id, nombre, correo, creado_en FROM inscripciones_eventos
             WHERE evento_id = $1 ORDER BY creado_en`,
            [Number(req.params.id)]
        );
        res.json(rows);
    } catch (err) {
        next(err);
    }
}

// Inscribe a una persona en un evento respetando el cupo (fila bloqueada para
// que dos inscripciones simultáneas no rebasen el límite).
async function inscribirEnEvento(eventoId, nombre, correo, res) {
    const client = await pool.connect();
    try {
        await client.query('BEGIN');
        const ev = await client.query(
            `SELECT id, titulo, cupo, fecha >= ${HOY_MX} AS vigente
             FROM eventos WHERE id = $1 AND publicado = TRUE FOR UPDATE`,
            [eventoId]
        );
        const evento = ev.rows[0];
        if (!evento) {
            await client.query('ROLLBACK');
            return res.status(404).json({ error: 'El evento no existe o ya no está disponible.' });
        }
        if (!evento.vigente) {
            await client.query('ROLLBACK');
            return res.status(400).json({ error: 'Este evento ya se realizó.' });
        }
        if (evento.cupo !== null) {
            const c = await client.query('SELECT COUNT(*)::int AS n FROM inscripciones_eventos WHERE evento_id = $1', [eventoId]);
            if (c.rows[0].n >= evento.cupo) {
                await client.query('ROLLBACK');
                return res.status(409).json({ error: 'Lo sentimos, el cupo de este evento está lleno.' });
            }
        }
        await client.query(
            'INSERT INTO inscripciones_eventos (evento_id, nombre, correo) VALUES ($1, $2, $3)',
            [eventoId, nombre, correo]
        );
        await client.query('COMMIT');
        return res.status(201).json({ mensaje: `¡Listo! Quedaste inscrito en "${evento.titulo}".` });
    } catch (err) {
        await client.query('ROLLBACK').catch(() => {});
        if (err.code === '23505') {
            return res.status(409).json({ error: 'Este correo ya está inscrito en el evento.' });
        }
        console.error('Error al inscribir:', err);
        return res.status(500).json({ error: 'No se pudo completar la inscripción.' });
    } finally {
        client.release();
    }
}

// POST /api/eventos/:id/inscripciones  (público, con límite de peticiones)
async function inscribir(req, res) {
    return inscribirEnEvento(Number(req.params.id), req.body.nombre, req.body.correo, res);
}

// POST /api/club-lectura/inscribir  (público): inscribe en la PRÓXIMA sesión del club.
async function inscribirProximoClub(req, res, next) {
    try {
        const { rows } = await pool.query(
            `SELECT id FROM eventos
             WHERE tipo = 'club_lectura' AND publicado = TRUE AND fecha >= ${HOY_MX}
             ORDER BY fecha, hora_inicio LIMIT 1`
        );
        if (rows.length === 0) {
            return res.status(404).json({ error: 'Aún no hay una próxima sesión del club programada.' });
        }
        return inscribirEnEvento(rows[0].id, req.body.nombre, req.body.correo, res);
    } catch (err) {
        next(err);
    }
}

module.exports = {
    listarPublicos, listarAdmin, crear, actualizar, eliminar,
    listarInscripciones, inscribir, inscribirProximoClub,
};
