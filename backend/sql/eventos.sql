-- ─────────────────────────────────────────────────────────────────────────────
-- Epígrafe · Eventos culturales
--
-- El servidor ya crea estas tablas al arrancar (models/esquema.js), así que este
-- archivo sirve para crearlas a mano (p. ej. desde la consola SQL de Neon/Render)
-- y para cargar los eventos de noviembre y diciembre de 2026.
-- Es seguro ejecutarlo más de una vez: las tablas usan IF NOT EXISTS y los
-- INSERT no duplican un evento con el mismo título y fecha.
-- ─────────────────────────────────────────────────────────────────────────────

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
    libro           VARCHAR(150),
    autor_libro     VARCHAR(150),
    cupo            INTEGER       CHECK (cupo IS NULL OR cupo > 0),
    precio          NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (precio >= 0),
    imagen          TEXT,
    publicado       BOOLEAN       NOT NULL DEFAULT TRUE,
    creado_en       TIMESTAMPTZ   NOT NULL DEFAULT NOW(),
    actualizado_en  TIMESTAMPTZ   NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_eventos_fecha ON eventos (fecha);

CREATE TABLE IF NOT EXISTS inscripciones_eventos (
    id          SERIAL PRIMARY KEY,
    evento_id   INTEGER      NOT NULL REFERENCES eventos(id) ON DELETE CASCADE,
    nombre      VARCHAR(100) NOT NULL,
    correo      VARCHAR(150) NOT NULL,
    creado_en   TIMESTAMPTZ  NOT NULL DEFAULT NOW(),
    UNIQUE (evento_id, correo)
);

-- ── Registros: noviembre y diciembre 2026 ───────────────────────────────────
INSERT INTO eventos (titulo, descripcion, tipo, fecha, hora_inicio, hora_fin, libro, autor_libro, cupo, precio, imagen)
SELECT v.titulo, v.descripcion, v.tipo, v.fecha::date, v.hora_inicio::time, v.hora_fin::time,
       v.libro, v.autor_libro, v.cupo, v.precio, v.imagen
FROM (VALUES
    -- NOVIEMBRE
    ('Club de Lectura: Pedro Páramo',
     'Celebramos el mes de Día de Muertos con la novela que cambió la literatura mexicana. Hablaremos de Comala, sus voces y sus silencios, con pan de muerto y café de olla.',
     'club_lectura', '2026-11-07', '18:00', '20:00', 'Pedro Páramo', 'Juan Rulfo', 20, 0, 'img/libro-cien.png'),
    ('Taller de Encuadernación Artesanal',
     'Aprende la costura japonesa y arma tu propia libreta de 60 hojas. Incluye materiales y una bebida caliente.',
     'taller', '2026-11-12', '17:00', '19:30', NULL, NULL, 12, 350, 'img/merch-separador.png'),
    ('Círculo de Poesía Contemporánea',
     'Micrófono abierto para leer poesía propia o de tus autoras favoritas. Inscríbete para tener turno de lectura.',
     'lectura', '2026-11-14', '19:00', '21:00', NULL, NULL, 30, 0, 'img/Fondo1.png'),
    ('Presentación: Nuevas voces queretanas',
     'Tres autoras jóvenes de Querétaro presentan sus primeros libros y conversan sobre escribir desde la provincia. Firma de ejemplares al final.',
     'presentacion', '2026-11-21', '18:00', '19:30', NULL, NULL, 40, 0, 'img/libro-psico.png'),
    ('Café y Jazz: tarde acústica',
     'Trío de jazz en vivo para cerrar noviembre entre libros. Pide tu bebida favorita y quédate a escuchar.',
     'musica', '2026-11-28', '17:00', '19:00', NULL, NULL, NULL, 0, 'img/latte.jpg'),
    ('Club de Lectura: Edición especial El retrato de Dorian Gray',
     'Sesión extra para quienes se quedaron con ganas: belleza, culpa y el precio de la eterna juventud según Oscar Wilde.',
     'club_lectura', '2026-11-30', '19:00', '20:30', 'El retrato de Dorian Gray', 'Oscar Wilde', 15, 0, 'img/libro-dorian.png'),

    -- DICIEMBRE
    ('Taller de Escritura Creativa: cuentos de invierno',
     'Ejercicios guiados para escribir un cuento breve con atmósfera invernal. No necesitas experiencia previa.',
     'taller', '2026-12-03', '18:00', '20:00', NULL, NULL, 15, 250, 'img/libro-habitos.png'),
    ('Club de Lectura: Canción de Navidad',
     'Leemos el clásico de Charles Dickens que inventó la Navidad moderna. Fantasmas, redención y chocolate caliente con malvaviscos.',
     'club_lectura', '2026-12-05', '18:00', '20:00', 'Canción de Navidad', 'Charles Dickens', 20, 0, 'img/orgulloprejuicio.png'),
    ('Cine club: Mujercitas',
     'Proyección de la adaptación de 2019 y charla sobre la novela de Louisa May Alcott. Incluye palomitas y una bebida.',
     'cine', '2026-12-10', '18:30', '21:00', 'Mujercitas', 'Louisa May Alcott', 25, 80, 'img/Hero2.png'),
    ('Taller de Arte Latte',
     'Nuestro barista te enseña a texturizar leche y dibujar corazones y rosetas. Te llevas tu taza Epígrafe.',
     'taller', '2026-12-12', '11:00', '13:00', NULL, NULL, 10, 420, 'img/merch-taza.png'),
    ('Intercambio de libros navideño',
     'Trae un libro envuelto con una pista escrita en el papel y llévate otro sorpresa. Café de olla de cortesía.',
     'otro', '2026-12-13', '12:00', '15:00', NULL, NULL, NULL, 0, 'img/merch-tote.png'),
    ('Noche de villancicos y lectura en voz alta',
     'Cuentos navideños leídos en voz alta y villancicos acústicos. Ideal para venir en familia.',
     'musica', '2026-12-17', '19:00', '21:00', NULL, NULL, 40, 0, 'img/merch-vela.png'),
    ('Presentación: Edición especial de Una Corte de Niebla y Furia',
     'Llega la edición de colección con cantos pintados. Dinámica de fans, trivia y apartado de ejemplares.',
     'presentacion', '2026-12-19', '17:00', '19:00', 'Una Corte de Niebla y Furia', 'Sarah J. Maas', 50, 0, 'img/edicion-acotar.png'),
    ('Club de Lectura: cierre de año y votación 2027',
     'Repasamos las lecturas del año y votamos los títulos del club para 2027. Brindis con sidra y rosca.',
     'club_lectura', '2026-12-27', '17:00', '19:00', 'Mujercitas', 'Louisa May Alcott', 25, 0, 'img/edicion-orgullo.png')
) AS v(titulo, descripcion, tipo, fecha, hora_inicio, hora_fin, libro, autor_libro, cupo, precio, imagen)
WHERE NOT EXISTS (
    SELECT 1 FROM eventos e WHERE e.titulo = v.titulo AND e.fecha = v.fecha::date
);
