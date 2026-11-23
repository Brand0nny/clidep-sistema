-- =====================================================================
-- Sistema CLIDEP · Modelo físico (script de creación)
-- Motor: MySQL 8.0.16 o superior (InnoDB, utf8mb4)
-- Generado a partir del modelo conceptual del documento de análisis.
-- 39 tablas + 5 vistas de datos derivados. Los datos iniciales están en CLIDEP_carga_inicial.sql.
-- Las columnas marcadas "POR CONFIRMAR" dependen de una respuesta de la clínica.
-- =====================================================================

-- ATENCIÓN: la siguiente línea borra la base clidep si ya existe (y todos sus datos).
-- Úsese solo para crearla desde cero.
DROP DATABASE IF EXISTS clidep;
CREATE DATABASE clidep CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE clidep;


-- NÚCLEO COMÚN · sucursal
-- Consultorios de la clínica. El horario y la duración de la cita los define Dirección por sucursal: de ahí salen las horas que se pueden agendar
CREATE TABLE sucursal (
  id_sucursal INT UNSIGNED NOT NULL AUTO_INCREMENT,
  nombre VARCHAR(80) NOT NULL,
  direccion VARCHAR(200) NULL,
  activa BOOLEAN NOT NULL DEFAULT TRUE,
  hora_apertura TIME NOT NULL DEFAULT '08:00',
  hora_cierre TIME NOT NULL DEFAULT '20:00',
  duracion_cita_min TINYINT UNSIGNED NOT NULL DEFAULT 30,
  PRIMARY KEY (id_sucursal),
  CONSTRAINT uq_sucursal_nombre UNIQUE (nombre),
  CONSTRAINT ck_sucursal_1 CHECK (hora_cierre > hora_apertura),
  CONSTRAINT ck_sucursal_2 CHECK (duracion_cita_min BETWEEN 10 AND 120)
) ENGINE=InnoDB COMMENT='Consultorios de la clínica. El horario y la duración de la cita los define Dirección por sucursal: de ahí salen las horas que se pueden agendar';

-- NÚCLEO COMÚN · rol
-- Dirección / propietario, coordinadora, nutriólogo, agenda
CREATE TABLE rol (
  id_rol INT UNSIGNED NOT NULL AUTO_INCREMENT,
  nombre VARCHAR(30) NOT NULL,
  descripcion VARCHAR(150) NULL,
  PRIMARY KEY (id_rol),
  CONSTRAINT uq_rol_nombre UNIQUE (nombre)
) ENGINE=InnoDB COMMENT='Dirección / propietario, coordinadora, nutriólogo, agenda';

-- NÚCLEO COMÚN · permiso
CREATE TABLE permiso (
  id_permiso INT UNSIGNED NOT NULL AUTO_INCREMENT,
  clave VARCHAR(60) NOT NULL,
  descripcion VARCHAR(150) NULL,
  PRIMARY KEY (id_permiso),
  CONSTRAINT uq_permiso_clave UNIQUE (clave)
) ENGINE=InnoDB;

-- NÚCLEO COMÚN · rol_permiso
-- Relación M:N Otorga
CREATE TABLE rol_permiso (
  id_rol INT UNSIGNED NOT NULL,
  id_permiso INT UNSIGNED NOT NULL,
  PRIMARY KEY (id_rol, id_permiso),
  CONSTRAINT fk_rol_permiso_rol FOREIGN KEY (id_rol) REFERENCES rol (id_rol) ON DELETE CASCADE,
  CONSTRAINT fk_rol_permiso_permiso FOREIGN KEY (id_permiso) REFERENCES permiso (id_permiso) ON DELETE CASCADE
) ENGINE=InnoDB COMMENT='Relación M:N Otorga';

-- NÚCLEO COMÚN · usuario
-- id_sucursal: por confirmar (si cada nutriólogo pertenece a una sola sucursal). debe_cambiar_contrasena = 1 al dar de alta o restablecer la contraseña; vuelve a 0 cuando la persona la cambia
CREATE TABLE usuario (
  id_usuario INT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_rol INT UNSIGNED NOT NULL,
  id_sucursal INT UNSIGNED NULL COMMENT 'POR CONFIRMAR',
  nombre_completo VARCHAR(120) NOT NULL,
  correo VARCHAR(120) NOT NULL,
  contrasena_hash VARCHAR(255) NOT NULL,
  debe_cambiar_contrasena BOOLEAN NOT NULL DEFAULT TRUE,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  fecha_alta DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_usuario),
  CONSTRAINT uq_usuario_correo UNIQUE (correo),
  CONSTRAINT fk_usuario_rol FOREIGN KEY (id_rol) REFERENCES rol (id_rol),
  CONSTRAINT fk_usuario_sucursal FOREIGN KEY (id_sucursal) REFERENCES sucursal (id_sucursal)
) ENGINE=InnoDB COMMENT='id_sucursal: por confirmar (si cada nutriólogo pertenece a una sola sucursal). debe_cambiar_contrasena = 1 al dar de alta o restablecer la contraseña; vuelve a 0 cuando la persona la cambia';

-- NÚCLEO COMÚN · parametro
-- Parámetros del sistema que Dirección puede cambiar sin tocar el programa: días para abandono, días para lote por vencer y días para caducidad crítica. Se cargan con su valor inicial al crear la base
CREATE TABLE parametro (
  clave VARCHAR(40) NOT NULL,
  descripcion VARCHAR(150) NOT NULL,
  valor SMALLINT UNSIGNED NOT NULL,
  minimo SMALLINT UNSIGNED NOT NULL,
  maximo SMALLINT UNSIGNED NOT NULL,
  unidad VARCHAR(10) NOT NULL DEFAULT 'días',
  id_usuario_modifica INT UNSIGNED NULL,
  fecha_modificacion DATETIME NULL,
  PRIMARY KEY (clave),
  CONSTRAINT fk_parametro_usuario_modifica FOREIGN KEY (id_usuario_modifica) REFERENCES usuario (id_usuario),
  CONSTRAINT ck_parametro_1 CHECK (minimo <= maximo),
  CONSTRAINT ck_parametro_2 CHECK (valor BETWEEN minimo AND maximo),
  CONSTRAINT ck_parametro_3 CHECK ((id_usuario_modifica IS NULL) = (fecha_modificacion IS NULL))
) ENGINE=InnoDB COMMENT='Parámetros del sistema que Dirección puede cambiar sin tocar el programa: días para abandono, días para lote por vencer y días para caducidad crítica. Se cargan con su valor inicial al crear la base';

-- NÚCLEO COMÚN · aviso
-- Notificaciones: avisos a la coordinadora (recepción por validar, mermas por aprobar, conteo y solicitudes) y al nutriólogo (stock bajo o por vencer). id_usuario = destinatario. canal: por confirmar
CREATE TABLE aviso (
  id_aviso BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_usuario INT UNSIGNED NOT NULL,
  motivo VARCHAR(60) NOT NULL,
  mensaje VARCHAR(300) NOT NULL,
  proceso VARCHAR(3) NULL,
  fecha_hora DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  leido BOOLEAN NOT NULL DEFAULT FALSE,
  canal VARCHAR(8) NOT NULL DEFAULT 'sistema' COMMENT 'POR CONFIRMAR',
  PRIMARY KEY (id_aviso),
  CONSTRAINT fk_aviso_usuario FOREIGN KEY (id_usuario) REFERENCES usuario (id_usuario) ON DELETE CASCADE,
  CONSTRAINT ck_aviso_1 CHECK (proceso IS NULL OR proceso IN ('3.0', '4.0', '5.0')),
  CONSTRAINT ck_aviso_2 CHECK (canal IN ('sistema', 'correo', 'push'))
) ENGINE=InnoDB COMMENT='Notificaciones: avisos a la coordinadora (recepción por validar, mermas por aprobar, conteo y solicitudes) y al nutriólogo (stock bajo o por vencer). id_usuario = destinatario. canal: por confirmar';

-- RECEPCIÓN · PACIENTES Y CITAS · D1 · paciente
-- Superclase. El tipo (primera vez, seguimiento, abandono) es derivado: vista v_tipo_paciente. Incluye la subclase parcial Colaborador (es_colaborador, convenio) y los datos médicos 1:1 (tipo_sangre). activo = 0: dado de baja, ya no se le contacta pero su expediente se conserva. canal_captacion y convenio: por confirmar
CREATE TABLE paciente (
  id_paciente INT UNSIGNED NOT NULL AUTO_INCREMENT,
  folio VARCHAR(12) NULL COMMENT 'Llave para buscar al paciente y su expediente (CLD-00045). Se asigna al darlo de alta, en la misma transacción',
  nombre VARCHAR(60) NOT NULL,
  apellido_paterno VARCHAR(60) NOT NULL,
  apellido_materno VARCHAR(60) NULL,
  fecha_nacimiento DATE NOT NULL,
  sexo CHAR(1) NOT NULL,
  ocupacion VARCHAR(80) NULL,
  turno VARCHAR(10) NULL,
  telefono VARCHAR(20) NOT NULL,
  correo VARCHAR(120) NULL,
  emergencia_nombre VARCHAR(120) NULL,
  emergencia_telefono VARCHAR(20) NULL,
  canal_captacion VARCHAR(40) NULL COMMENT 'POR CONFIRMAR',
  fecha_registro DATE NOT NULL DEFAULT (CURRENT_DATE),
  es_colaborador BOOLEAN NOT NULL DEFAULT FALSE,
  convenio VARCHAR(120) NULL COMMENT 'POR CONFIRMAR',
  tipo_sangre VARCHAR(3) NULL,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (id_paciente),
  CONSTRAINT uq_paciente_folio UNIQUE (folio),
  CONSTRAINT ck_paciente_1 CHECK (sexo IN ('F', 'M')),
  CONSTRAINT ck_paciente_2 CHECK (turno IS NULL OR turno IN ('matutino', 'vespertino')),
  CONSTRAINT ck_paciente_3 CHECK (convenio IS NULL OR es_colaborador = 1),
  CONSTRAINT ck_paciente_4 CHECK (tipo_sangre IS NULL OR tipo_sangre IN ('A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'))
) ENGINE=InnoDB COMMENT='Superclase. El tipo (primera vez, seguimiento, abandono) es derivado: vista v_tipo_paciente. Incluye la subclase parcial Colaborador (es_colaborador, convenio) y los datos médicos 1:1 (tipo_sangre). activo = 0: dado de baja, ya no se le contacta pero su expediente se conserva. canal_captacion y convenio: por confirmar';

-- NÚCLEO COMÚN · bitacora_acceso
-- Quién consulta o edita expedientes
CREATE TABLE bitacora_acceso (
  id_bitacora BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_usuario INT UNSIGNED NOT NULL,
  id_paciente INT UNSIGNED NOT NULL,
  accion VARCHAR(8) NOT NULL,
  fecha_hora DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_bitacora),
  CONSTRAINT fk_bitacora_acceso_usuario FOREIGN KEY (id_usuario) REFERENCES usuario (id_usuario),
  CONSTRAINT fk_bitacora_acceso_paciente FOREIGN KEY (id_paciente) REFERENCES paciente (id_paciente),
  CONSTRAINT ck_bitacora_acceso_1 CHECK (accion IN ('consulta', 'edicion'))
) ENGINE=InnoDB COMMENT='Quién consulta o edita expedientes';

-- RECEPCIÓN · PACIENTES Y CITAS · D1 · intento_recuperacion
-- resultado y motivo: por confirmar. Si el resultado es otro, el motivo explica qué pasó
CREATE TABLE intento_recuperacion (
  id_intento INT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_paciente INT UNSIGNED NOT NULL,
  fecha_intento DATE NOT NULL,
  resultado VARCHAR(14) NULL COMMENT 'POR CONFIRMAR',
  motivo VARCHAR(200) NULL COMMENT 'POR CONFIRMAR',
  PRIMARY KEY (id_intento),
  CONSTRAINT fk_intento_recuperacion_paciente FOREIGN KEY (id_paciente) REFERENCES paciente (id_paciente) ON DELETE CASCADE,
  CONSTRAINT ck_intento_recuperacion_1 CHECK (resultado IS NULL OR resultado IN ('agendo_cita', 'no_contesto', 'no_le_interesa', 'otro')),
  CONSTRAINT ck_intento_recuperacion_2 CHECK (resultado IS NULL OR resultado <> 'otro' OR motivo IS NOT NULL)
) ENGINE=InnoDB COMMENT='resultado y motivo: por confirmar. Si el resultado es otro, el motivo explica qué pasó';

-- RECEPCIÓN · PACIENTES Y CITAS · D2 · cita
-- id_usuario = nutriólogo asignado. "Atendida" se deduce de que exista consulta
CREATE TABLE cita (
  id_cita INT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_paciente INT UNSIGNED NOT NULL,
  id_sucursal INT UNSIGNED NOT NULL,
  id_usuario INT UNSIGNED NOT NULL,
  fecha DATE NOT NULL,
  hora TIME NOT NULL,
  estado VARCHAR(12) NOT NULL DEFAULT 'pendiente',
  PRIMARY KEY (id_cita),
  CONSTRAINT fk_cita_paciente FOREIGN KEY (id_paciente) REFERENCES paciente (id_paciente),
  CONSTRAINT fk_cita_sucursal FOREIGN KEY (id_sucursal) REFERENCES sucursal (id_sucursal),
  CONSTRAINT fk_cita_usuario FOREIGN KEY (id_usuario) REFERENCES usuario (id_usuario),
  CONSTRAINT ck_cita_1 CHECK (estado IN ('pendiente', 'confirmada', 'cancelada', 'no_asistio'))
) ENGINE=InnoDB COMMENT='id_usuario = nutriólogo asignado. "Atendida" se deduce de que exista consulta';

-- RECEPCIÓN · PACIENTES Y CITAS · D2 · recordatorio
-- Mensaje prellenado que la recepcionista envía por WhatsApp
CREATE TABLE recordatorio (
  id_recordatorio INT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_cita INT UNSIGNED NOT NULL,
  canal VARCHAR(20) NOT NULL DEFAULT 'whatsapp',
  mensaje TEXT NOT NULL,
  fecha_envio DATETIME NULL,
  estado VARCHAR(10) NOT NULL DEFAULT 'pendiente',
  PRIMARY KEY (id_recordatorio),
  CONSTRAINT fk_recordatorio_cita FOREIGN KEY (id_cita) REFERENCES cita (id_cita) ON DELETE CASCADE,
  CONSTRAINT ck_recordatorio_1 CHECK (estado IN ('pendiente', 'enviado'))
) ENGINE=InnoDB COMMENT='Mensaje prellenado que la recepcionista envía por WhatsApp';

-- NUTRIÓLOGOS · D3 · alergia
-- Catálogo. El tipo es abierto (cutánea, respiratoria, alimentaria, a fármacos u otro que escriba el nutriólogo). Sin pacientes se borra; si algún paciente la tiene se da de baja (activo = 0)
CREATE TABLE alergia (
  id_alergia INT UNSIGNED NOT NULL AUTO_INCREMENT,
  nombre VARCHAR(80) NOT NULL,
  tipo VARCHAR(40) NOT NULL,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (id_alergia),
  CONSTRAINT uq_alergia_nombre_tipo UNIQUE (nombre, tipo),
  CONSTRAINT ck_alergia_1 CHECK (TRIM(tipo) <> '')
) ENGINE=InnoDB COMMENT='Catálogo. El tipo es abierto (cutánea, respiratoria, alimentaria, a fármacos u otro que escriba el nutriólogo). Sin pacientes se borra; si algún paciente la tiene se da de baja (activo = 0)';

-- NUTRIÓLOGOS · D3 · paciente_alergia
-- Relación M:N Presenta
CREATE TABLE paciente_alergia (
  id_paciente INT UNSIGNED NOT NULL,
  id_alergia INT UNSIGNED NOT NULL,
  observacion VARCHAR(200) NULL,
  PRIMARY KEY (id_paciente, id_alergia),
  CONSTRAINT fk_paciente_alergia_paciente FOREIGN KEY (id_paciente) REFERENCES paciente (id_paciente) ON DELETE CASCADE,
  CONSTRAINT fk_paciente_alergia_alergia FOREIGN KEY (id_alergia) REFERENCES alergia (id_alergia)
) ENGINE=InnoDB COMMENT='Relación M:N Presenta';

-- NUTRIÓLOGOS · D3 · padecimiento
-- Catálogo. Sin pacientes se borra; si algún paciente lo tiene se da de baja (activo = 0)
CREATE TABLE padecimiento (
  id_padecimiento INT UNSIGNED NOT NULL AUTO_INCREMENT,
  nombre VARCHAR(100) NOT NULL,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (id_padecimiento),
  CONSTRAINT uq_padecimiento_nombre UNIQUE (nombre)
) ENGINE=InnoDB COMMENT='Catálogo. Sin pacientes se borra; si algún paciente lo tiene se da de baja (activo = 0)';

-- NUTRIÓLOGOS · D3 · paciente_padecimiento
-- Relación M:N Padece
CREATE TABLE paciente_padecimiento (
  id_paciente INT UNSIGNED NOT NULL,
  id_padecimiento INT UNSIGNED NOT NULL,
  fecha_diagnostico DATE NULL,
  PRIMARY KEY (id_paciente, id_padecimiento),
  CONSTRAINT fk_paciente_padecimiento_paciente FOREIGN KEY (id_paciente) REFERENCES paciente (id_paciente) ON DELETE CASCADE,
  CONSTRAINT fk_paciente_padecimiento_padecimiento FOREIGN KEY (id_padecimiento) REFERENCES padecimiento (id_padecimiento)
) ENGINE=InnoDB COMMENT='Relación M:N Padece';

-- NUTRIÓLOGOS · D3 · consulta
-- 1:0..1 con Cita. Mientras está abierta se pueden corregir notas y mediciones; cerrada ya no
CREATE TABLE consulta (
  id_consulta INT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_cita INT UNSIGNED NOT NULL,
  fecha_hora DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  notas TEXT NULL,
  estado VARCHAR(8) NOT NULL DEFAULT 'abierta',
  PRIMARY KEY (id_consulta),
  CONSTRAINT uq_consulta_cita UNIQUE (id_cita),
  CONSTRAINT fk_consulta_cita FOREIGN KEY (id_cita) REFERENCES cita (id_cita),
  CONSTRAINT ck_consulta_1 CHECK (estado IN ('abierta', 'cerrada'))
) ENGINE=InnoDB COMMENT='1:0..1 con Cita. Mientras está abierta se pueden corregir notas y mediciones; cerrada ya no';

-- NUTRIÓLOGOS · D3 · medicion
-- Entidad débil, a lo más una por consulta. IMC derivado (no se guarda)
CREATE TABLE medicion (
  id_medicion INT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_consulta INT UNSIGNED NOT NULL,
  grasa_visceral TINYINT UNSIGNED NULL,
  estatura_cm DECIMAL(5,1) NULL,
  porcentaje_grasa DECIMAL(4,1) NULL,
  peso_kg DECIMAL(5,1) NULL,
  porcentaje_musculo DECIMAL(4,1) NULL,
  PRIMARY KEY (id_medicion),
  CONSTRAINT uq_medicion_consulta UNIQUE (id_consulta),
  CONSTRAINT fk_medicion_consulta FOREIGN KEY (id_consulta) REFERENCES consulta (id_consulta) ON DELETE CASCADE,
  CONSTRAINT ck_medicion_1 CHECK (grasa_visceral IS NULL OR grasa_visceral BETWEEN 1 AND 59),
  CONSTRAINT ck_medicion_2 CHECK (estatura_cm IS NULL OR estatura_cm BETWEEN 50 AND 250),
  CONSTRAINT ck_medicion_3 CHECK (porcentaje_grasa IS NULL OR porcentaje_grasa BETWEEN 0 AND 100),
  CONSTRAINT ck_medicion_4 CHECK (peso_kg IS NULL OR peso_kg BETWEEN 20 AND 350),
  CONSTRAINT ck_medicion_5 CHECK (porcentaje_musculo IS NULL OR porcentaje_musculo BETWEEN 0 AND 100)
) ENGINE=InnoDB COMMENT='Entidad débil, a lo más una por consulta. Peso y % de músculo vienen del borrador de interfaces (báscula de bioimpedancia); el IMC es derivado: peso_kg / (estatura_cm/100)^2, no se guarda';

-- INVENTARIO · D4 · producto
-- Especialización disjunta y total implementada en una sola tabla: el discriminante tipo_producto decide qué columnas van llenas. Servicios, sabor, tipo, color, tipo de insumo y tipo de báscula son abiertos (la coordinadora escribe el valor del producto nuevo); solo envase es lista fija porque define la unidad base. numero_serie: por confirmar
CREATE TABLE producto (
  id_producto INT UNSIGNED NOT NULL AUTO_INCREMENT,
  nombre VARCHAR(100) NOT NULL,
  tipo_producto VARCHAR(20) NOT NULL,
  unidad_base VARCHAR(10) NOT NULL,
  activo BOOLEAN NOT NULL DEFAULT TRUE,
  servicios SMALLINT UNSIGNED NULL,
  sabor VARCHAR(40) NULL,
  tipo_pastilla VARCHAR(40) NULL,
  color VARCHAR(40) NULL,
  envase VARCHAR(5) NULL,
  concentracion_mg DECIMAL(6,3) NULL,
  disparos_por_pluma TINYINT UNSIGNED NULL,
  tipo_insumo VARCHAR(40) NULL,
  tipo_bascula VARCHAR(40) NULL,
  numero_serie VARCHAR(60) NULL COMMENT 'POR CONFIRMAR',
  PRIMARY KEY (id_producto),
  CONSTRAINT uq_producto_nombre UNIQUE (nombre),
  CONSTRAINT uq_producto_producto_tipo_producto UNIQUE (id_producto, tipo_producto),
  CONSTRAINT ck_producto_1 CHECK (tipo_producto IN ('suplemento_polvo', 'pastilla', 'shaker', 'medicamento', 'insumo_medico', 'equipo')),
  CONSTRAINT ck_producto_2 CHECK (unidad_base IN ('pieza', 'vial', 'disparo')),
  CONSTRAINT ck_producto_3 CHECK (servicios IS NULL OR servicios > 0),
  CONSTRAINT ck_producto_4 CHECK (sabor IS NULL OR TRIM(sabor) <> ''),
  CONSTRAINT ck_producto_5 CHECK (tipo_pastilla IS NULL OR TRIM(tipo_pastilla) <> ''),
  CONSTRAINT ck_producto_6 CHECK (color IS NULL OR TRIM(color) <> ''),
  CONSTRAINT ck_producto_7 CHECK (tipo_insumo IS NULL OR TRIM(tipo_insumo) <> ''),
  CONSTRAINT ck_producto_8 CHECK (tipo_bascula IS NULL OR TRIM(tipo_bascula) <> ''),
  CONSTRAINT ck_producto_9 CHECK (envase IS NULL OR envase IN ('vial', 'pluma')),
  CONSTRAINT ck_producto_10 CHECK ((tipo_producto = 'suplemento_polvo' AND servicios IS NOT NULL AND sabor IS NOT NULL) OR (tipo_producto <> 'suplemento_polvo' AND servicios IS NULL AND sabor IS NULL)),
  CONSTRAINT ck_producto_11 CHECK ((tipo_producto = 'pastilla') = (tipo_pastilla IS NOT NULL)),
  CONSTRAINT ck_producto_12 CHECK ((tipo_producto = 'shaker') = (color IS NOT NULL)),
  CONSTRAINT ck_producto_13 CHECK ((tipo_producto = 'medicamento') = (envase IS NOT NULL)),
  CONSTRAINT ck_producto_14 CHECK (tipo_producto = 'medicamento' OR concentracion_mg IS NULL),
  CONSTRAINT ck_producto_15 CHECK ((COALESCE(envase, '') = 'pluma' AND disparos_por_pluma IS NOT NULL) OR (COALESCE(envase, '') <> 'pluma' AND disparos_por_pluma IS NULL)),
  CONSTRAINT ck_producto_16 CHECK ((tipo_producto = 'insumo_medico') = (tipo_insumo IS NOT NULL)),
  CONSTRAINT ck_producto_17 CHECK ((tipo_producto = 'equipo') = (tipo_bascula IS NOT NULL)),
  CONSTRAINT ck_producto_18 CHECK (tipo_producto = 'equipo' OR numero_serie IS NULL)
) ENGINE=InnoDB COMMENT='Especialización disjunta y total implementada en una sola tabla: el discriminante tipo_producto decide qué columnas van llenas. Servicios, sabor, tipo, color, tipo de insumo y tipo de báscula son abiertos (la coordinadora escribe el valor del producto nuevo); solo envase es lista fija porque define la unidad base. numero_serie: por confirmar';

-- NUTRIÓLOGOS · D4 · equivalencia_dosis
-- Ej. Ozempic 0.25 mg = 1 disparo. activa = 0: ya no se ofrece al asignar protocolo
CREATE TABLE equivalencia_dosis (
  id_equivalencia INT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_producto INT UNSIGNED NOT NULL,
  tipo_producto VARCHAR(20) NOT NULL DEFAULT 'medicamento',
  dosis_mg DECIMAL(6,3) NOT NULL,
  unidades_consumidas SMALLINT UNSIGNED NOT NULL,
  activa BOOLEAN NOT NULL DEFAULT TRUE,
  PRIMARY KEY (id_equivalencia),
  CONSTRAINT uq_equivalencia_dosis_producto_dosis_mg UNIQUE (id_producto, dosis_mg),
  CONSTRAINT fk_equivalencia_dosis_producto FOREIGN KEY (id_producto, tipo_producto) REFERENCES producto (id_producto, tipo_producto),
  CONSTRAINT ck_equivalencia_dosis_1 CHECK (tipo_producto = 'medicamento'),
  CONSTRAINT ck_equivalencia_dosis_2 CHECK (dosis_mg > 0),
  CONSTRAINT ck_equivalencia_dosis_3 CHECK (unidades_consumidas > 0)
) ENGINE=InnoDB COMMENT='Ej. Ozempic 0.25 mg = 1 disparo. activa = 0: ya no se ofrece al asignar protocolo';

-- NUTRIÓLOGOS · D3 · protocolo
-- Subir la dosis finaliza el protocolo y crea otro
CREATE TABLE protocolo (
  id_protocolo INT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_paciente INT UNSIGNED NOT NULL,
  id_usuario INT UNSIGNED NOT NULL,
  id_equivalencia INT UNSIGNED NOT NULL,
  fecha_inicio DATE NOT NULL,
  estado VARCHAR(10) NOT NULL DEFAULT 'activo',
  PRIMARY KEY (id_protocolo),
  CONSTRAINT fk_protocolo_paciente FOREIGN KEY (id_paciente) REFERENCES paciente (id_paciente),
  CONSTRAINT fk_protocolo_usuario FOREIGN KEY (id_usuario) REFERENCES usuario (id_usuario),
  CONSTRAINT fk_protocolo_equivalencia_dosis FOREIGN KEY (id_equivalencia) REFERENCES equivalencia_dosis (id_equivalencia),
  CONSTRAINT ck_protocolo_1 CHECK (estado IN ('activo', 'finalizado'))
) ENGINE=InnoDB COMMENT='Subir la dosis finaliza el protocolo y crea otro';

-- INVENTARIO · D4 · presentacion
-- Entidad débil: caja de N viales, pluma de 16 disparos
CREATE TABLE presentacion (
  id_presentacion INT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_producto INT UNSIGNED NOT NULL,
  nombre VARCHAR(60) NOT NULL,
  factor_conversion SMALLINT UNSIGNED NOT NULL,
  PRIMARY KEY (id_presentacion),
  CONSTRAINT uq_presentacion_producto_nombre UNIQUE (id_producto, nombre),
  CONSTRAINT fk_presentacion_producto FOREIGN KEY (id_producto) REFERENCES producto (id_producto) ON DELETE CASCADE,
  CONSTRAINT ck_presentacion_1 CHECK (factor_conversion > 0)
) ENGINE=InnoDB COMMENT='Entidad débil: caja de N viales, pluma de 16 disparos';

-- INVENTARIO · D4 · consumible
-- Relación M:N Consumible. La cantidad por aplicación está por confirmar con la clínica
CREATE TABLE consumible (
  id_medicamento INT UNSIGNED NOT NULL,
  tipo_producto_med VARCHAR(20) NOT NULL DEFAULT 'medicamento',
  id_insumo INT UNSIGNED NOT NULL,
  tipo_producto_ins VARCHAR(20) NOT NULL DEFAULT 'insumo_medico',
  cantidad DECIMAL(5,2) NULL COMMENT 'POR CONFIRMAR',
  PRIMARY KEY (id_medicamento, id_insumo),
  CONSTRAINT fk_consumible_producto FOREIGN KEY (id_medicamento, tipo_producto_med) REFERENCES producto (id_producto, tipo_producto),
  CONSTRAINT fk_consumible_producto2 FOREIGN KEY (id_insumo, tipo_producto_ins) REFERENCES producto (id_producto, tipo_producto),
  CONSTRAINT ck_consumible_1 CHECK (tipo_producto_med = 'medicamento'),
  CONSTRAINT ck_consumible_2 CHECK (tipo_producto_ins = 'insumo_medico'),
  CONSTRAINT ck_consumible_3 CHECK (cantidad IS NULL OR cantidad > 0)
) ENGINE=InnoDB COMMENT='Relación M:N Consumible. La cantidad por aplicación está por confirmar con la clínica';

-- INVENTARIO · D5 · lote
-- fecha_caducidad obligatoria en medicamentos (regla de la aplicación)
CREATE TABLE lote (
  id_lote INT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_producto INT UNSIGNED NOT NULL,
  codigo VARCHAR(40) NOT NULL,
  fecha_caducidad DATE NULL,
  PRIMARY KEY (id_lote),
  CONSTRAINT uq_lote_producto_codigo UNIQUE (id_producto, codigo),
  CONSTRAINT uq_lote_lote_producto UNIQUE (id_lote, id_producto),
  CONSTRAINT fk_lote_producto FOREIGN KEY (id_producto) REFERENCES producto (id_producto)
) ENGINE=InnoDB COMMENT='fecha_caducidad obligatoria en medicamentos (regla de la aplicación)';

-- INVENTARIO · D5 · existencia
-- Relación M:N Existencia. stock_actual es copia controlada; stock_maximo y punto_reorden: por confirmar
CREATE TABLE existencia (
  id_sucursal INT UNSIGNED NOT NULL,
  id_producto INT UNSIGNED NOT NULL,
  stock_actual INT NOT NULL DEFAULT 0 COMMENT 'Copia controlada: se actualiza con cada movimiento',
  stock_oficial INT NOT NULL DEFAULT 0,
  stock_minimo INT NOT NULL DEFAULT 0,
  stock_maximo INT NULL COMMENT 'POR CONFIRMAR',
  punto_reorden INT NULL COMMENT 'POR CONFIRMAR',
  punto_critico INT NOT NULL DEFAULT 0,
  PRIMARY KEY (id_sucursal, id_producto),
  CONSTRAINT fk_existencia_sucursal FOREIGN KEY (id_sucursal) REFERENCES sucursal (id_sucursal),
  CONSTRAINT fk_existencia_producto FOREIGN KEY (id_producto) REFERENCES producto (id_producto),
  CONSTRAINT ck_existencia_1 CHECK (stock_actual >= 0 AND stock_oficial >= 0 AND punto_critico >= 0),
  CONSTRAINT ck_existencia_2 CHECK (punto_critico <= stock_minimo),
  CONSTRAINT ck_existencia_3 CHECK (stock_maximo IS NULL OR stock_minimo <= stock_maximo)
) ENGINE=InnoDB COMMENT='Relación M:N Existencia. stock_actual es copia controlada; stock_maximo y punto_reorden: por confirmar';

-- INVENTARIO · D8 · conteo_semanal
-- Cierre del sábado. Lo captura la nutrióloga en la app móvil; uuid_cliente evita duplicados al reenviar. La coordinadora puede devolverlo con un motivo para que se corrija y se reenvíe
CREATE TABLE conteo_semanal (
  id_conteo INT UNSIGNED NOT NULL AUTO_INCREMENT,
  uuid_cliente CHAR(36) NOT NULL,
  id_sucursal INT UNSIGNED NOT NULL,
  id_usuario INT UNSIGNED NOT NULL,
  fecha_cierre DATE NOT NULL,
  estado VARCHAR(8) NOT NULL DEFAULT 'abierto',
  motivo_devolucion VARCHAR(200) NULL,
  PRIMARY KEY (id_conteo),
  CONSTRAINT uq_conteo_semanal_uuid_cliente UNIQUE (uuid_cliente),
  CONSTRAINT uq_conteo_semanal_sucursal_fecha_cierre UNIQUE (id_sucursal, fecha_cierre),
  CONSTRAINT fk_conteo_semanal_sucursal FOREIGN KEY (id_sucursal) REFERENCES sucursal (id_sucursal),
  CONSTRAINT fk_conteo_semanal_usuario FOREIGN KEY (id_usuario) REFERENCES usuario (id_usuario),
  CONSTRAINT ck_conteo_semanal_1 CHECK (estado IN ('abierto', 'devuelto', 'cerrado')),
  CONSTRAINT ck_conteo_semanal_2 CHECK (estado <> 'devuelto' OR motivo_devolucion IS NOT NULL)
) ENGINE=InnoDB COMMENT='Cierre del sábado. Lo captura la nutrióloga en la app móvil; uuid_cliente evita duplicados al reenviar. La coordinadora puede devolverlo con un motivo para que se corrija y se reenvíe';

-- INVENTARIO · D8 · detalle_conteo
-- Entidad débil. stock_sistema es la foto del stock al contar; diferencia es derivada
CREATE TABLE detalle_conteo (
  id_conteo INT UNSIGNED NOT NULL,
  id_producto INT UNSIGNED NOT NULL,
  stock_sistema INT NOT NULL,
  stock_fisico INT NOT NULL,
  diferencia INT GENERATED ALWAYS AS (stock_fisico - stock_sistema) VIRTUAL COMMENT 'Derivado',
  PRIMARY KEY (id_conteo, id_producto),
  CONSTRAINT fk_detalle_conteo_conteo_semanal FOREIGN KEY (id_conteo) REFERENCES conteo_semanal (id_conteo) ON DELETE CASCADE,
  CONSTRAINT fk_detalle_conteo_producto FOREIGN KEY (id_producto) REFERENCES producto (id_producto),
  CONSTRAINT ck_detalle_conteo_1 CHECK (stock_fisico >= 0)
) ENGINE=InnoDB COMMENT='Entidad débil. stock_sistema es la foto del stock al contar; diferencia es derivada';

-- INVENTARIO · D8 · foto_conteo
-- Foto de cada producto en el conteo del sábado. La foto se guarda en la nube; aquí solo la URL
CREATE TABLE foto_conteo (
  id_foto INT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_conteo INT UNSIGNED NOT NULL,
  id_producto INT UNSIGNED NOT NULL,
  url_archivo VARCHAR(500) NOT NULL,
  fecha_subida DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_foto),
  CONSTRAINT fk_foto_conteo_detalle_conteo FOREIGN KEY (id_conteo, id_producto) REFERENCES detalle_conteo (id_conteo, id_producto) ON DELETE CASCADE
) ENGINE=InnoDB COMMENT='Foto de cada producto en el conteo del sábado. La foto se guarda en la nube; aquí solo la URL';

-- INVENTARIO · D9 · solicitud_mercancia
-- Pedido interno de la nutrióloga a la coordinadora (no es orden de compra). Sale del conteo del sábado: sucursal y nutrióloga se toman del conteo
CREATE TABLE solicitud_mercancia (
  id_solicitud INT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_conteo INT UNSIGNED NOT NULL,
  fecha_hora DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  estado VARCHAR(10) NOT NULL DEFAULT 'enviada',
  id_usuario_confirma INT UNSIGNED NULL COMMENT 'POR CONFIRMAR',
  fecha_confirmacion DATETIME NULL COMMENT 'POR CONFIRMAR',
  PRIMARY KEY (id_solicitud),
  CONSTRAINT uq_solicitud_mercancia_conteo UNIQUE (id_conteo),
  CONSTRAINT fk_solicitud_mercancia_conteo_semanal FOREIGN KEY (id_conteo) REFERENCES conteo_semanal (id_conteo),
  CONSTRAINT fk_solicitud_mercancia_usuario_confirma FOREIGN KEY (id_usuario_confirma) REFERENCES usuario (id_usuario),
  CONSTRAINT ck_solicitud_mercancia_1 CHECK (estado IN ('enviada', 'cancelada', 'confirmada', 'surtida')),
  CONSTRAINT ck_solicitud_mercancia_2 CHECK ((id_usuario_confirma IS NULL) = (fecha_confirmacion IS NULL)),
  CONSTRAINT ck_solicitud_mercancia_3 CHECK (estado IN ('enviada', 'cancelada') OR id_usuario_confirma IS NOT NULL)
) ENGINE=InnoDB COMMENT='Pedido interno de la nutrióloga a la coordinadora (no es orden de compra). Sale del conteo del sábado: sucursal y nutrióloga se toman del conteo';

-- INVENTARIO · D9 · detalle_solicitud
-- Entidad débil. La cantidad sugerida (stock oficial - stock contado) es derivada: vista v_sugerencia_solicitud. cantidad_autorizada: por confirmar
CREATE TABLE detalle_solicitud (
  id_solicitud INT UNSIGNED NOT NULL,
  id_producto INT UNSIGNED NOT NULL,
  cantidad_solicitada INT NOT NULL,
  cantidad_autorizada INT NULL COMMENT 'POR CONFIRMAR',
  PRIMARY KEY (id_solicitud, id_producto),
  CONSTRAINT fk_detalle_solicitud_solicitud_mercancia FOREIGN KEY (id_solicitud) REFERENCES solicitud_mercancia (id_solicitud) ON DELETE CASCADE,
  CONSTRAINT fk_detalle_solicitud_producto FOREIGN KEY (id_producto) REFERENCES producto (id_producto),
  CONSTRAINT ck_detalle_solicitud_1 CHECK (cantidad_solicitada > 0),
  CONSTRAINT ck_detalle_solicitud_2 CHECK (cantidad_autorizada IS NULL OR cantidad_autorizada >= 0)
) ENGINE=InnoDB COMMENT='Entidad débil. La cantidad sugerida (stock oficial - stock contado) es derivada: vista v_sugerencia_solicitud. cantidad_autorizada: por confirmar';

-- INVENTARIO · D7 · movimiento
-- Superclase, especialización disjunta y total (discriminante tipo)
CREATE TABLE movimiento (
  id_movimiento BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  tipo VARCHAR(7) NOT NULL,
  id_sucursal INT UNSIGNED NOT NULL,
  id_usuario INT UNSIGNED NOT NULL,
  fecha_hora DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_movimiento),
  CONSTRAINT uq_movimiento_movimiento_tipo UNIQUE (id_movimiento, tipo),
  CONSTRAINT fk_movimiento_sucursal FOREIGN KEY (id_sucursal) REFERENCES sucursal (id_sucursal),
  CONSTRAINT fk_movimiento_usuario FOREIGN KEY (id_usuario) REFERENCES usuario (id_usuario),
  CONSTRAINT ck_movimiento_1 CHECK (tipo IN ('entrada', 'salida', 'ajuste'))
) ENGINE=InnoDB COMMENT='Superclase, especialización disjunta y total (discriminante tipo)';

-- INVENTARIO · D7 · detalle_movimiento
-- Entidad débil. Entradas y salidas en positivo; ajustes con signo. El lote debe ser del mismo producto
CREATE TABLE detalle_movimiento (
  id_movimiento BIGINT UNSIGNED NOT NULL,
  renglon SMALLINT UNSIGNED NOT NULL,
  id_producto INT UNSIGNED NOT NULL,
  id_lote INT UNSIGNED NULL,
  cantidad INT NOT NULL,
  PRIMARY KEY (id_movimiento, renglon),
  CONSTRAINT fk_detalle_movimiento_movimiento FOREIGN KEY (id_movimiento) REFERENCES movimiento (id_movimiento) ON DELETE CASCADE,
  CONSTRAINT fk_detalle_movimiento_producto FOREIGN KEY (id_producto) REFERENCES producto (id_producto),
  CONSTRAINT fk_detalle_movimiento_lote FOREIGN KEY (id_lote, id_producto) REFERENCES lote (id_lote, id_producto),
  CONSTRAINT ck_detalle_movimiento_1 CHECK (cantidad <> 0)
) ENGINE=InnoDB COMMENT='Entidad débil. Entradas y salidas en positivo; ajustes con signo. El lote debe ser del mismo producto';

-- INVENTARIO · D7 · salida
-- En aplicación el paciente se deduce de la aplicación; en venta es opcional
CREATE TABLE salida (
  id_movimiento BIGINT UNSIGNED NOT NULL,
  tipo VARCHAR(7) NOT NULL DEFAULT 'salida',
  motivo VARCHAR(10) NOT NULL,
  id_paciente INT UNSIGNED NULL,
  PRIMARY KEY (id_movimiento),
  CONSTRAINT uq_salida_movimiento_motivo UNIQUE (id_movimiento, motivo),
  CONSTRAINT fk_salida_movimiento FOREIGN KEY (id_movimiento, tipo) REFERENCES movimiento (id_movimiento, tipo),
  CONSTRAINT fk_salida_paciente FOREIGN KEY (id_paciente) REFERENCES paciente (id_paciente),
  CONSTRAINT ck_salida_1 CHECK (tipo = 'salida'),
  CONSTRAINT ck_salida_2 CHECK (motivo IN ('venta', 'aplicacion')),
  CONSTRAINT ck_salida_3 CHECK (motivo = 'venta' OR id_paciente IS NULL)
) ENGINE=InnoDB COMMENT='En aplicación el paciente se deduce de la aplicación; en venta es opcional';

-- NUTRIÓLOGOS · D3 · aplicacion_inyectable
-- Genera exactamente una salida (1:1). Las unidades descontadas son derivadas y quedan en el detalle de la salida
CREATE TABLE aplicacion_inyectable (
  id_aplicacion INT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_consulta INT UNSIGNED NOT NULL,
  id_protocolo INT UNSIGNED NOT NULL,
  id_movimiento BIGINT UNSIGNED NOT NULL,
  motivo_salida VARCHAR(10) NOT NULL DEFAULT 'aplicacion',
  dosis_aplicada_mg DECIMAL(6,3) NOT NULL,
  fecha_hora DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_aplicacion),
  CONSTRAINT uq_aplicacion_inyectable_movimiento UNIQUE (id_movimiento),
  CONSTRAINT fk_aplicacion_inyectable_consulta FOREIGN KEY (id_consulta) REFERENCES consulta (id_consulta),
  CONSTRAINT fk_aplicacion_inyectable_protocolo FOREIGN KEY (id_protocolo) REFERENCES protocolo (id_protocolo),
  CONSTRAINT fk_aplicacion_inyectable_salida FOREIGN KEY (id_movimiento, motivo_salida) REFERENCES salida (id_movimiento, motivo),
  CONSTRAINT ck_aplicacion_inyectable_1 CHECK (motivo_salida = 'aplicacion'),
  CONSTRAINT ck_aplicacion_inyectable_2 CHECK (dosis_aplicada_mg > 0)
) ENGINE=InnoDB COMMENT='Genera exactamente una salida (1:1). Las unidades descontadas son derivadas y quedan en el detalle de la salida';

-- INVENTARIO · D7 · ajuste
-- Un ajuste nace de un renglón del conteo semanal (el sistema lo crea pendiente y la coordinadora elige la causa al aprobarlo) o de una merma o daño que registra el nutriólogo en Movimientos (sin conteo, con su motivo). Solo los aprobados afectan el stock
CREATE TABLE ajuste (
  id_movimiento BIGINT UNSIGNED NOT NULL,
  tipo VARCHAR(7) NOT NULL DEFAULT 'ajuste',
  causa VARCHAR(7) NOT NULL DEFAULT 'conteo',
  estado VARCHAR(10) NOT NULL DEFAULT 'pendiente',
  id_conteo INT UNSIGNED NULL,
  id_producto INT UNSIGNED NOT NULL,
  motivo VARCHAR(200) NULL,
  id_usuario_aprueba INT UNSIGNED NULL,
  fecha_aprobacion DATETIME NULL,
  PRIMARY KEY (id_movimiento),
  CONSTRAINT uq_ajuste_conteo_producto UNIQUE (id_conteo, id_producto),
  CONSTRAINT fk_ajuste_movimiento FOREIGN KEY (id_movimiento, tipo) REFERENCES movimiento (id_movimiento, tipo),
  CONSTRAINT fk_ajuste_detalle_conteo FOREIGN KEY (id_conteo, id_producto) REFERENCES detalle_conteo (id_conteo, id_producto),
  CONSTRAINT fk_ajuste_usuario_aprueba FOREIGN KEY (id_usuario_aprueba) REFERENCES usuario (id_usuario),
  CONSTRAINT ck_ajuste_1 CHECK (tipo = 'ajuste'),
  CONSTRAINT ck_ajuste_2 CHECK (causa IN ('merma', 'dano', 'conteo')),
  CONSTRAINT ck_ajuste_3 CHECK (estado IN ('pendiente', 'aprobado', 'rechazado')),
  CONSTRAINT ck_ajuste_4 CHECK ((estado = 'pendiente') = (id_usuario_aprueba IS NULL)),
  CONSTRAINT ck_ajuste_5 CHECK ((id_usuario_aprueba IS NULL) = (fecha_aprobacion IS NULL)),
  CONSTRAINT ck_ajuste_6 CHECK (id_conteo IS NOT NULL OR (causa IN ('merma', 'dano') AND motivo IS NOT NULL))
) ENGINE=InnoDB COMMENT='Un ajuste nace de un renglón del conteo semanal (el sistema lo crea pendiente y la coordinadora elige la causa al aprobarlo) o de una merma o daño que registra el nutriólogo en Movimientos (sin conteo, con su motivo). Solo los aprobados afectan el stock';

-- INVENTARIO · RECEPCIÓN DE MERCANCÍA · D6 · recepcion
-- Entrega del lunes. id_usuario = quien recibe. uuid_cliente lo genera la app móvil para que un reenvío no se duplique; fecha_hora es la hora de captura que manda la app. id_solicitud es la solicitud que surte esta entrega (puede faltar si llega algo sin pedir). id_usuario_valida y fecha_validacion: por confirmar
CREATE TABLE recepcion (
  id_recepcion INT UNSIGNED NOT NULL AUTO_INCREMENT,
  uuid_cliente CHAR(36) NOT NULL,
  id_solicitud INT UNSIGNED NULL,
  id_sucursal INT UNSIGNED NOT NULL,
  id_usuario INT UNSIGNED NOT NULL,
  fecha_hora DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  estado VARCHAR(10) NOT NULL DEFAULT 'capturada',
  motivo_devolucion VARCHAR(200) NULL,
  id_usuario_valida INT UNSIGNED NULL COMMENT 'POR CONFIRMAR',
  fecha_validacion DATETIME NULL COMMENT 'POR CONFIRMAR',
  PRIMARY KEY (id_recepcion),
  CONSTRAINT uq_recepcion_uuid_cliente UNIQUE (uuid_cliente),
  CONSTRAINT uq_recepcion_solicitud UNIQUE (id_solicitud),
  CONSTRAINT fk_recepcion_solicitud_mercancia FOREIGN KEY (id_solicitud) REFERENCES solicitud_mercancia (id_solicitud),
  CONSTRAINT fk_recepcion_sucursal FOREIGN KEY (id_sucursal) REFERENCES sucursal (id_sucursal),
  CONSTRAINT fk_recepcion_usuario FOREIGN KEY (id_usuario) REFERENCES usuario (id_usuario),
  CONSTRAINT fk_recepcion_usuario_valida FOREIGN KEY (id_usuario_valida) REFERENCES usuario (id_usuario),
  CONSTRAINT ck_recepcion_1 CHECK (estado IN ('capturada', 'devuelta', 'validada')),
  CONSTRAINT ck_recepcion_2 CHECK ((id_usuario_valida IS NULL) = (fecha_validacion IS NULL)),
  CONSTRAINT ck_recepcion_3 CHECK (estado <> 'devuelta' OR motivo_devolucion IS NOT NULL)
) ENGINE=InnoDB COMMENT='Entrega del lunes. id_usuario = quien recibe. uuid_cliente lo genera la app móvil para que un reenvío no se duplique; fecha_hora es la hora de captura que manda la app. id_solicitud es la solicitud que surte esta entrega (puede faltar si llega algo sin pedir). id_usuario_valida y fecha_validacion: por confirmar';

-- INVENTARIO · D7 · entrada
-- Una recepción validada genera una entrada (1:0..1)
CREATE TABLE entrada (
  id_movimiento BIGINT UNSIGNED NOT NULL,
  tipo VARCHAR(7) NOT NULL DEFAULT 'entrada',
  id_recepcion INT UNSIGNED NOT NULL,
  PRIMARY KEY (id_movimiento),
  CONSTRAINT uq_entrada_recepcion UNIQUE (id_recepcion),
  CONSTRAINT fk_entrada_movimiento FOREIGN KEY (id_movimiento, tipo) REFERENCES movimiento (id_movimiento, tipo),
  CONSTRAINT fk_entrada_recepcion FOREIGN KEY (id_recepcion) REFERENCES recepcion (id_recepcion),
  CONSTRAINT ck_entrada_1 CHECK (tipo = 'entrada')
) ENGINE=InnoDB COMMENT='Una recepción validada genera una entrada (1:0..1)';

-- INVENTARIO · RECEPCIÓN DE MERCANCÍA · D6 · detalle_recepcion
-- Entidad débil. cantidad_esperada es la copia de lo autorizado (o, si no hay autorización, lo solicitado) al crear la recepción; diferencia es derivada (sobrantes y faltantes)
CREATE TABLE detalle_recepcion (
  id_recepcion INT UNSIGNED NOT NULL,
  renglon SMALLINT UNSIGNED NOT NULL,
  id_producto INT UNSIGNED NOT NULL,
  id_lote INT UNSIGNED NULL,
  cantidad_esperada INT NOT NULL,
  cantidad_recibida INT NOT NULL,
  diferencia INT GENERATED ALWAYS AS (cantidad_recibida - cantidad_esperada) VIRTUAL COMMENT 'Derivado',
  observaciones VARCHAR(300) NULL,
  PRIMARY KEY (id_recepcion, renglon),
  CONSTRAINT fk_detalle_recepcion_recepcion FOREIGN KEY (id_recepcion) REFERENCES recepcion (id_recepcion) ON DELETE CASCADE,
  CONSTRAINT fk_detalle_recepcion_producto FOREIGN KEY (id_producto) REFERENCES producto (id_producto),
  CONSTRAINT fk_detalle_recepcion_lote FOREIGN KEY (id_lote, id_producto) REFERENCES lote (id_lote, id_producto),
  CONSTRAINT ck_detalle_recepcion_1 CHECK (cantidad_esperada >= 0 AND cantidad_recibida >= 0)
) ENGINE=InnoDB COMMENT='Entidad débil. cantidad_esperada es la copia de lo autorizado (o, si no hay autorización, lo solicitado) al crear la recepción; diferencia es derivada (sobrantes y faltantes)';

-- INVENTARIO · RECEPCIÓN DE MERCANCÍA · D6 · evidencia_fotografica
-- Entidad débil de Recepción. La foto se guarda en la nube; aquí solo la URL
CREATE TABLE evidencia_fotografica (
  id_evidencia INT UNSIGNED NOT NULL AUTO_INCREMENT,
  id_recepcion INT UNSIGNED NOT NULL,
  url_archivo VARCHAR(500) NOT NULL,
  fecha_subida DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (id_evidencia),
  CONSTRAINT fk_evidencia_fotografica_recepcion FOREIGN KEY (id_recepcion) REFERENCES recepcion (id_recepcion) ON DELETE CASCADE
) ENGINE=InnoDB COMMENT='Entidad débil de Recepción. La foto se guarda en la nube; aquí solo la URL';

-- =====================================================================
-- VISTAS: datos derivados (no se almacenan)
-- =====================================================================

-- Tipo de paciente (especialización derivada del modelo conceptual).
-- Orden de evaluación: abandono -> primera vez -> seguimiento. Los días para abandono salen de la tabla parametro.
-- La última cita no toma en cuenta las canceladas. También calcula la edad (dato derivado).
CREATE VIEW v_tipo_paciente AS
SELECT p.id_paciente,
       p.nombre,
       p.apellido_paterno,
       TIMESTAMPDIFF(YEAR, p.fecha_nacimiento, CURRENT_DATE) AS edad,
       r.ultima_cita,
       r.proxima_cita,
       r.consultas,
       CASE
         WHEN r.ultima_cita IS NOT NULL
              AND DATEDIFF(CURRENT_DATE, r.ultima_cita) >= (SELECT valor FROM parametro WHERE clave = 'dias_abandono')
              AND r.proxima_cita IS NULL            THEN 'abandono'
         WHEN COALESCE(r.consultas, 0) = 0          THEN 'primera_vez'
         ELSE 'seguimiento'
       END AS tipo_paciente
FROM paciente p
LEFT JOIN (
    SELECT c.id_paciente,
           MAX(CASE WHEN c.fecha <  CURRENT_DATE AND c.estado <> 'cancelada' THEN c.fecha END) AS ultima_cita,
           MIN(CASE WHEN c.fecha >= CURRENT_DATE AND c.estado IN ('pendiente','confirmada') THEN c.fecha END) AS proxima_cita,
           COUNT(co.id_consulta) AS consultas
    FROM cita c
    LEFT JOIN consulta co ON co.id_cita = c.id_cita
    GROUP BY c.id_paciente
) r ON r.id_paciente = p.id_paciente;

-- Stock por lote: se calcula sumando el detalle de los movimientos.
-- Entradas suman, salidas restan, ajustes aprobados suman con su signo.
CREATE VIEW v_stock_por_lote AS
SELECT m.id_sucursal,
       d.id_producto,
       d.id_lote,
       SUM(CASE m.tipo WHEN 'salida' THEN -d.cantidad ELSE d.cantidad END) AS stock
FROM detalle_movimiento d
JOIN movimiento m ON m.id_movimiento = d.id_movimiento
LEFT JOIN ajuste a ON a.id_movimiento = m.id_movimiento
WHERE m.tipo <> 'ajuste' OR a.estado = 'aprobado'
GROUP BY m.id_sucursal, d.id_producto, d.id_lote;

-- Cantidad sugerida para la solicitud del sábado: lo que falta para llegar al stock oficial
-- según lo que la nutrióloga contó. Ella la ajusta antes de enviar la solicitud.
CREATE VIEW v_sugerencia_solicitud AS
SELECT dc.id_conteo,
       dc.id_producto,
       CASE WHEN e.stock_oficial > dc.stock_fisico
            THEN e.stock_oficial - dc.stock_fisico ELSE 0 END AS cantidad_sugerida
FROM detalle_conteo dc
JOIN conteo_semanal c ON c.id_conteo = dc.id_conteo
JOIN existencia e ON e.id_sucursal = c.id_sucursal AND e.id_producto = dc.id_producto;

-- Cantidad esperada en la entrega: lo autorizado o, si no hay autorización, lo solicitado.
-- Solo de solicitudes que todavía no se surten.
CREATE VIEW v_cantidad_esperada AS
SELECT s.id_solicitud,
       c.id_sucursal,
       d.id_producto,
       COALESCE(d.cantidad_autorizada, d.cantidad_solicitada) AS cantidad_esperada
FROM detalle_solicitud d
JOIN solicitud_mercancia s ON s.id_solicitud = d.id_solicitud
JOIN conteo_semanal c ON c.id_conteo = s.id_conteo
WHERE s.estado <> 'surtida';

-- Alertas de existencias (proceso 4.4).
CREATE VIEW v_alerta_stock AS
SELECT e.id_sucursal,
       e.id_producto,
       e.stock_actual,
       e.stock_minimo,
       e.punto_critico,
       CASE WHEN e.stock_actual <= e.punto_critico THEN 'critico'
            ELSE 'minimo' END AS nivel
FROM existencia e
WHERE e.stock_minimo > 0
  AND e.stock_actual <= e.stock_minimo;


-- =====================================================================
-- DATOS INICIALES: los cuatro roles del sistema y los parámetros
-- =====================================================================
INSERT INTO rol (nombre, descripcion) VALUES
  ('direccion',    'Dirección / propietario: consulta reportes, indicadores e historial de avisos'),
  ('coordinadora', 'Administra catálogo y existencias, valida recepciones, aprueba ajustes y confirma solicitudes'),
  ('nutriologo',   'Consultas, aplicaciones, ventas, recepción de mercancía, conteo semanal y solicitud de mercancía'),
  ('recepcionista','Pacientes, citas y recordatorios');

-- Parámetros del sistema con su valor inicial. Dirección los cambia desde Núcleo común · Parámetros del sistema.
INSERT INTO parametro (clave, descripcion, valor, minimo, maximo, unidad) VALUES
  ('dias_abandono',          'Días sin venir y sin cita futura para que un paciente pase a abandono', 30, 7, 365, 'días'),
  ('dias_por_vencer',        'Días antes de la caducidad en que un lote se marca por vencer',         60, 7, 365, 'días'),
  ('dias_caducidad_critica', 'Días antes de la caducidad en que un lote se marca en rojo',            30, 1, 180, 'días');

