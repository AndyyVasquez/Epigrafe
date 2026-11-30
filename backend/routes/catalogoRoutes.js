// Catálogo de productos: lectura pública, alta/edición por personal, borrado por Administrador.
const express = require('express');
const pool = require('../models/db');
const { verificarTokenyRol } = require('../seguridad/auth');

const router = express.Router();

// OBTENER TODOS LOS PRODUCTOS O FILTRAR POR CATEGORÍA
router.get('/api/catalogo', async (req, res) => {
    const { categoria } = req.query;
    try {
        let query = 'SELECT * FROM productos_catalogo';
        let values = [];
        if (categoria) {
            query += ' WHERE categoria = $1';
            values.push(categoria);
        }
        const resultado = await pool.query(query, values);
        res.json(resultado.rows);
    } catch (err) {
        res.status(500).json({ error: 'Error al obtener el catálogo' });
    }
});

// Validación común de productos del catálogo (crear y actualizar).
const CATEGORIAS_CATALOGO = ['libro', 'bebida', 'postre', 'promocion', 'merch'];
const IMAGEN_PERMITIDA = /^(img\/[\w\-./]+|https:\/\/\S+|data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+)$/;
function validarProducto(body = {}) {
    const { categoria, titulo, precio, stock, imagen } = body;
    if (!CATEGORIAS_CATALOGO.includes(categoria)) return 'Categoría no válida.';
    if (typeof titulo !== 'string' || !titulo.trim() || titulo.length > 150) return 'El título es obligatorio (máx. 150 caracteres).';
    if (!(Number(precio) >= 0) || Number(precio) > 100000) return 'El precio no es válido.';
    if (!Number.isInteger(Number(stock)) || Number(stock) < 0) return 'El stock debe ser un número entero mayor o igual a 0.';
    if (imagen && (typeof imagen !== 'string' || imagen.length > 4_000_000 || !IMAGEN_PERMITIDA.test(imagen))) {
        return 'La imagen no es válida o pesa más de 3 MB.';
    }
    for (const campo of ['autor', 'tipo_etiqueta']) {
        if (body[campo] && (typeof body[campo] !== 'string' || body[campo].length > 150)) return `El campo ${campo} no es válido.`;
    }
    if (body.descripcion && (typeof body.descripcion !== 'string' || body.descripcion.length > 2000)) {
        return 'La descripción es demasiado larga (máx. 2000 caracteres).';
    }
    return null;
}
const valoresProducto = (b) => [
    b.categoria, b.titulo.trim(), b.autor?.trim() || null, b.descripcion?.trim() || null,
    Number(b.precio), Number(b.stock), b.imagen || null, b.tipo_etiqueta?.trim() || null,
];

// CREAR PRODUCTO (CRUD - Admin)
// H2 (auditoría) — Crear producto: solo Administrador o Editor.
router.post('/api/catalogo', verificarTokenyRol(['Administrador', 'Editor']), async (req, res) => {
    const error = validarProducto(req.body);
    if (error) return res.status(400).json({ error });
    try {
        const nuevo = await pool.query(
            `INSERT INTO productos_catalogo (categoria, titulo, autor, descripcion, precio, stock, imagen, tipo_etiqueta)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
            valoresProducto(req.body)
        );
        res.status(201).json({ mensaje: 'Producto creado con éxito', producto: nuevo.rows[0] });
    } catch (err) {
        console.error('Error al crear producto:', err);
        res.status(500).json({ error: 'Error al crear el producto' });
    }
});

// ACTUALIZAR PRODUCTO (CRUD - Admin)
// H2 (auditoría) — Actualizar producto: solo Administrador o Editor.
router.put('/api/catalogo/:id', verificarTokenyRol(['Administrador', 'Editor']), async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Identificador inválido.' });
    const error = validarProducto(req.body);
    if (error) return res.status(400).json({ error });
    try {
        const actualizado = await pool.query(
            `UPDATE productos_catalogo
             SET categoria = $1, titulo = $2, autor = $3, descripcion = $4, precio = $5, stock = $6, imagen = $7, tipo_etiqueta = $8
             WHERE id = $9 RETURNING *`,
            [...valoresProducto(req.body), id]
        );

        if (actualizado.rows.length === 0) {
            return res.status(404).json({ error: 'Producto no encontrado' });
        }

        res.json({ mensaje: 'Producto actualizado con éxito', producto: actualizado.rows[0] });
    } catch (err) {
        console.error('Error al actualizar:', err);
        res.status(500).json({ error: 'Error al actualizar el producto' });
    }
});

// ELIMINAR PRODUCTO (CRUD - Admin)
// H2 (auditoría) — Eliminar producto: solo Administrador.
router.delete('/api/catalogo/:id', verificarTokenyRol(['Administrador']), async (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) return res.status(400).json({ error: 'Identificador inválido.' });
    try {
        const r = await pool.query('DELETE FROM productos_catalogo WHERE id = $1', [id]);
        if (r.rowCount === 0) return res.status(404).json({ error: 'Producto no encontrado' });
        res.json({ mensaje: 'Producto eliminado correctamente' });
    } catch (err) {
        console.error('Error al eliminar producto:', err);
        res.status(500).json({ error: 'Error al eliminar el producto' });
    }
});

module.exports = router;
