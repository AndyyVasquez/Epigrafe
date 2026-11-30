const { body, param, validationResult } = require('express-validator');

const TIPOS = ['club_lectura', 'taller', 'presentacion', 'lectura', 'musica', 'cine', 'otro'];
const HORA = /^([01]\d|2[0-3]):[0-5]\d(:[0-5]\d)?$/;
// Imagen: ruta del sitio (img/...), URL https o data URL de imagen de hasta ~3 MB.
const IMAGEN = /^(img\/[\w\-./]+|https:\/\/\S+|data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+)$/;

const validar = (req, res, next) => {
    const errores = validationResult(req);
    if (!errores.isEmpty()) {
        // Solo el mensaje: no se devuelve el valor recibido (podría ser una imagen de varios MB).
        return res.status(400).json({ error: errores.array()[0].msg });
    }
    next();
};

const idValidator = [param('id').isInt({ min: 1 }).withMessage('Identificador inválido.'), validar];

const eventoValidator = [
    body('titulo').isString().withMessage('El título es obligatorio.').trim().notEmpty().withMessage('El título es obligatorio.')
        .isLength({ max: 150 }).withMessage('El título es demasiado largo.'),
    body('descripcion').optional({ values: 'null' }).isString().isLength({ max: 2000 })
        .withMessage('La descripción es demasiado larga (máx. 2000).'),
    body('tipo').isIn(TIPOS).withMessage('Tipo de evento no válido.'),
    body('fecha').exists().withMessage('La fecha es obligatoria.').bail().isISO8601({ strict: true }).withMessage('La fecha no es válida.'),
    body('hora_inicio').exists().withMessage('La hora de inicio es obligatoria.').bail().matches(HORA).withMessage('La hora de inicio no es válida (HH:MM).'),
    body('hora_fin').optional({ values: 'falsy' }).matches(HORA).withMessage('La hora de fin no es válida (HH:MM).')
        .custom((fin, { req }) => !req.body.hora_inicio || fin > req.body.hora_inicio)
        .withMessage('La hora de fin debe ser posterior a la de inicio.'),
    body('lugar').optional({ values: 'null' }).isString().isLength({ max: 150 }),
    body('libro').optional({ values: 'null' }).isString().isLength({ max: 150 }),
    body('autor_libro').optional({ values: 'null' }).isString().isLength({ max: 150 }),
    body('cupo').optional({ values: 'falsy' }).isInt({ min: 1, max: 10000 }).withMessage('El cupo debe ser un número mayor a 0.'),
    body('precio').optional({ values: 'falsy' }).isFloat({ min: 0, max: 100000 }).withMessage('El precio no es válido.'),
    body('imagen').optional({ values: 'falsy' }).isString().isLength({ max: 4_000_000 }).withMessage('La imagen es demasiado pesada (máx. 3 MB).')
        .matches(IMAGEN).withMessage('Formato de imagen no permitido.'),
    body('publicado').optional().isBoolean().withMessage('"publicado" debe ser verdadero o falso.'),
    validar,
];

const inscripcionValidator = [
    body('nombre').isString().withMessage('Escribe tu nombre.').trim().notEmpty().withMessage('Escribe tu nombre.')
        .isLength({ max: 100 }).withMessage('El nombre es demasiado largo.'),
    body('correo').isString().withMessage('Escribe un correo válido.').trim().isEmail().withMessage('Escribe un correo válido.')
        .isLength({ max: 150 }).normalizeEmail({ gmail_remove_dots: false }),
    validar,
];

module.exports = { eventoValidator, inscripcionValidator, idValidator, TIPOS };
