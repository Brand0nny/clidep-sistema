-- =====================================================================
-- Sistema CLIDEP · Esquema de reportes (almacén de datos) para el proceso 7.0
-- Motor: MySQL 8.0.16 o superior. Se alimenta con el proceso ETL del sistema (servidor/etl/etl.js);
-- nadie escribe aquí a mano. El Dashboard del sistema y Power BI leen de este esquema,
-- nunca de la base de operación (clidep), para no cargarla con consultas pesadas.
-- Modelo en estrella: dimensiones (dim_*) y hechos (hecho_*), más la bitácora del ETL.
-- =====================================================================
DROP DATABASE IF EXISTS clidep_dw;
CREATE DATABASE clidep_dw CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
USE clidep_dw;

-- Bitácora de cada ejecución del ETL (extracción, transformación y carga)
CREATE TABLE etl_ejecucion (
  id_ejecucion BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  inicio DATETIME NOT NULL,
  fin DATETIME NULL,
  estado VARCHAR(10) NOT NULL,
  origen VARCHAR(12) NOT NULL,
  filas_extraidas INT NOT NULL DEFAULT 0,
  filas_cargadas INT NOT NULL DEFAULT 0,
  ultimo_movimiento BIGINT NULL,
  detalle TEXT NULL,
  PRIMARY KEY (id_ejecucion),
  CONSTRAINT ck_etl_1 CHECK (estado IN ('en curso', 'exitosa', 'fallida'))
) ENGINE=InnoDB COMMENT='Una fila por ejecución. detalle: filas por tabla o el error que provocó el ROLLBACK de la carga';

-- Dimensiones
CREATE TABLE dim_fecha (
  fecha DATE NOT NULL,
  anio SMALLINT NOT NULL,
  mes TINYINT NOT NULL,
  dia TINYINT NOT NULL,
  semana_inicio DATE NOT NULL,
  dia_semana TINYINT NOT NULL,
  nombre_dia VARCHAR(10) NOT NULL,
  PRIMARY KEY (fecha)
) ENGINE=InnoDB COMMENT='Calendario: semana_inicio es el lunes de la semana (relación semanal)';
CREATE TABLE dim_sucursal (
  id_sucursal INT UNSIGNED NOT NULL,
  sucursal VARCHAR(80) NOT NULL,
  PRIMARY KEY (id_sucursal)
) ENGINE=InnoDB;
CREATE TABLE dim_producto (
  id_producto INT UNSIGNED NOT NULL,
  producto VARCHAR(100) NOT NULL,
  tipo_producto VARCHAR(20) NOT NULL,
  unidad_base VARCHAR(10) NOT NULL,
  activo TINYINT NOT NULL,
  PRIMARY KEY (id_producto)
) ENGINE=InnoDB;
CREATE TABLE dim_usuario (
  id_usuario INT UNSIGNED NOT NULL,
  nombre VARCHAR(120) NOT NULL,
  rol VARCHAR(30) NOT NULL,
  id_sucursal INT UNSIGNED NULL,
  PRIMARY KEY (id_usuario)
) ENGINE=InnoDB;

-- Hechos
CREATE TABLE hecho_movimiento (
  id_movimiento BIGINT UNSIGNED NOT NULL,
  renglon SMALLINT UNSIGNED NOT NULL,
  fecha DATE NOT NULL,
  id_sucursal INT UNSIGNED NOT NULL,
  id_producto INT UNSIGNED NOT NULL,
  id_usuario INT UNSIGNED NOT NULL,
  tipo VARCHAR(7) NOT NULL,
  motivo VARCHAR(10) NOT NULL,
  estado_ajuste VARCHAR(10) NULL,
  cantidad INT NOT NULL,
  efecto_stock INT NOT NULL,
  PRIMARY KEY (id_movimiento, renglon),
  INDEX ix_hm_fecha (fecha), INDEX ix_hm_sucursal (id_sucursal), INDEX ix_hm_producto (id_producto)
) ENGINE=InnoDB COMMENT='Un renglón por producto y lote movido. motivo: venta, aplicacion, recepcion, conteo, merma o dano. efecto_stock: lo que sumó o restó (0 si el ajuste no se aprobó)';
CREATE TABLE hecho_cita (
  id_cita INT UNSIGNED NOT NULL,
  fecha DATE NOT NULL,
  id_sucursal INT UNSIGNED NOT NULL,
  id_nutriologo INT UNSIGNED NOT NULL,
  id_paciente INT UNSIGNED NOT NULL,
  estado VARCHAR(12) NOT NULL,
  atendida TINYINT NOT NULL,
  PRIMARY KEY (id_cita),
  INDEX ix_hc_fecha (fecha)
) ENGINE=InnoDB COMMENT='atendida = 1 si la cita tiene consulta';
CREATE TABLE hecho_aplicacion (
  id_aplicacion INT UNSIGNED NOT NULL,
  fecha DATE NOT NULL,
  id_sucursal INT UNSIGNED NOT NULL,
  id_producto INT UNSIGNED NOT NULL,
  id_nutriologo INT UNSIGNED NOT NULL,
  dosis_mg DECIMAL(6,3) NOT NULL,
  unidades INT NOT NULL,
  PRIMARY KEY (id_aplicacion)
) ENGINE=InnoDB;
CREATE TABLE hecho_recepcion (
  id_recepcion INT UNSIGNED NOT NULL,
  renglon SMALLINT UNSIGNED NOT NULL,
  fecha DATE NOT NULL,
  id_sucursal INT UNSIGNED NOT NULL,
  id_producto INT UNSIGNED NOT NULL,
  estado VARCHAR(10) NOT NULL,
  esperada INT NOT NULL,
  recibida INT NOT NULL,
  diferencia INT NOT NULL,
  PRIMARY KEY (id_recepcion, renglon)
) ENGINE=InnoDB;
CREATE TABLE hecho_conteo (
  id_conteo INT UNSIGNED NOT NULL,
  id_producto INT UNSIGNED NOT NULL,
  fecha DATE NOT NULL,
  id_sucursal INT UNSIGNED NOT NULL,
  estado VARCHAR(8) NOT NULL,
  stock_sistema INT NOT NULL,
  stock_fisico INT NOT NULL,
  diferencia INT NOT NULL,
  PRIMARY KEY (id_conteo, id_producto)
) ENGINE=InnoDB;
CREATE TABLE hecho_existencia (
  id_sucursal INT UNSIGNED NOT NULL,
  id_producto INT UNSIGNED NOT NULL,
  fecha_corte DATETIME NOT NULL,
  stock_actual INT NOT NULL,
  stock_oficial INT NOT NULL,
  stock_minimo INT NOT NULL,
  punto_critico INT NOT NULL,
  semaforo VARCHAR(10) NOT NULL,
  PRIMARY KEY (id_sucursal, id_producto)
) ENGINE=InnoDB COMMENT='Foto del stock al momento de la última carga. semaforo: normal, bajo, critico o sin nivel';
CREATE TABLE hecho_paciente (
  id_paciente INT UNSIGNED NOT NULL,
  id_sucursal INT UNSIGNED NULL,
  tipo_paciente VARCHAR(12) NOT NULL,
  sexo CHAR(1) NOT NULL,
  edad SMALLINT NULL,
  es_colaborador TINYINT NOT NULL,
  activo TINYINT NOT NULL,
  PRIMARY KEY (id_paciente)
) ENGINE=InnoDB COMMENT='Tipo de paciente calculado por v_tipo_paciente al momento de la carga; sucursal de su última cita';
