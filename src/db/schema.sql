-- Migración 1: esquema inicial (SPEC §9.3).
-- Todas las fechas son milisegundos desde epoch (INTEGER), para hacer aritmética de temporizadores sin conversiones.

CREATE TABLE usuarios (
  id                    INTEGER PRIMARY KEY,
  rol                   TEXT    NOT NULL CHECK (rol IN ('owner', 'admin')),
  usuario               TEXT    NOT NULL UNIQUE COLLATE NOCASE,
  nombre                TEXT    NOT NULL,
  telefono              TEXT,
  password_hash         TEXT    NOT NULL,
  debe_cambiar_password INTEGER NOT NULL DEFAULT 0 CHECK (debe_cambiar_password IN (0, 1)),
  activo                INTEGER NOT NULL DEFAULT 1 CHECK (activo IN (0, 1)),
  sesion_version        INTEGER NOT NULL DEFAULT 1,
  creado_en             INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
  ultimo_acceso         INTEGER
);
-- Solo puede existir un dueño.
CREATE UNIQUE INDEX usuarios_un_solo_owner ON usuarios (rol) WHERE rol = 'owner';

CREATE TABLE configuracion (
  clave TEXT PRIMARY KEY,
  valor TEXT NOT NULL
);

CREATE TABLE posadas (
  id                      INTEGER PRIMARY KEY,
  admin_id                INTEGER NOT NULL REFERENCES usuarios (id) ON DELETE RESTRICT,
  slug                    TEXT    NOT NULL UNIQUE,
  tv_key                  TEXT    NOT NULL,
  nombre                  TEXT    NOT NULL,
  titulo                  TEXT,            -- NULL = usar el título por defecto "Los Premios de {nombre} {anio}"
  anio                    INTEGER NOT NULL,
  fecha                   TEXT,
  hora                    TEXT,
  lugar                   TEXT,
  anfitrion               TEXT,
  mensaje_bienvenida      TEXT,
  tema                    TEXT    NOT NULL DEFAULT 'clasica' CHECK (tema IN ('clasica', 'nevada', 'mexicana')),
  qr_config               TEXT    NOT NULL DEFAULT '{}',
  timer_segundos          INTEGER NOT NULL DEFAULT 60 CHECK (timer_segundos IN (60, 120)),
  permitir_autovoto       INTEGER NOT NULL DEFAULT 0 CHECK (permitir_autovoto IN (0, 1)),
  max_invitados           INTEGER NOT NULL DEFAULT 60 CHECK (max_invitados >= 3),
  estado                  TEXT    NOT NULL DEFAULT 'borrador'
                          CHECK (estado IN ('borrador', 'registro', 'votacion', 'ceremonia', 'finalizada')),
  categoria_actual_id     INTEGER,
  ceremonia_pasos         TEXT,
  ceremonia_paso          INTEGER NOT NULL DEFAULT 0,
  ceremonia_auto          INTEGER NOT NULL DEFAULT 0 CHECK (ceremonia_auto IN (0, 1)),
  ceremonia_auto_segundos INTEGER NOT NULL DEFAULT 8 CHECK (ceremonia_auto_segundos BETWEEN 3 AND 60),
  creado_en               INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
  actualizado_en          INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER))
);
CREATE INDEX posadas_admin ON posadas (admin_id);

CREATE TABLE categorias (
  id             INTEGER PRIMARY KEY,
  posada_id      INTEGER NOT NULL REFERENCES posadas (id) ON DELETE CASCADE,
  nombre         TEXT    NOT NULL,
  emoji          TEXT    NOT NULL,
  descripcion    TEXT,
  orden          INTEGER NOT NULL,
  timer_segundos INTEGER NOT NULL DEFAULT 60 CHECK (timer_segundos IN (60, 120)),
  estado         TEXT    NOT NULL DEFAULT 'pendiente' CHECK (estado IN ('pendiente', 'votando', 'cerrada', 'omitida')),
  abierta_en     INTEGER,
  cierra_en      INTEGER,
  cerrada_en     INTEGER,
  cierre_motivo  TEXT CHECK (cierre_motivo IN ('todos', 'tiempo', 'forzado'))
);
CREATE INDEX categorias_posada ON categorias (posada_id, orden);
-- Solo una categoría votando a la vez por posada.
CREATE UNIQUE INDEX categorias_una_votando ON categorias (posada_id) WHERE estado = 'votando';

CREATE TABLE invitados (
  id                 INTEGER PRIMARY KEY,
  posada_id          INTEGER NOT NULL REFERENCES posadas (id) ON DELETE CASCADE,
  nombre             TEXT    NOT NULL,
  nombre_normalizado TEXT    NOT NULL,
  foto_archivo       TEXT,
  token_hash         TEXT    NOT NULL UNIQUE,
  ausente            INTEGER NOT NULL DEFAULT 0 CHECK (ausente IN (0, 1)),
  reingreso_hash     TEXT,
  reingreso_expira   INTEGER,
  creado_en          INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
  UNIQUE (posada_id, nombre_normalizado)
);
CREATE INDEX invitados_posada ON invitados (posada_id);

CREATE TABLE votos (
  id           INTEGER PRIMARY KEY,
  posada_id    INTEGER NOT NULL REFERENCES posadas (id) ON DELETE CASCADE,
  categoria_id INTEGER NOT NULL REFERENCES categorias (id) ON DELETE CASCADE,
  votante_id   INTEGER NOT NULL REFERENCES invitados (id) ON DELETE CASCADE,
  nominado_id  INTEGER NOT NULL REFERENCES invitados (id) ON DELETE CASCADE,
  creado_en    INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec') * 1000 AS INTEGER)),
  UNIQUE (categoria_id, votante_id)
);
CREATE INDEX votos_posada ON votos (posada_id);
CREATE INDEX votos_votante ON votos (votante_id);
CREATE INDEX votos_nominado ON votos (nominado_id);
