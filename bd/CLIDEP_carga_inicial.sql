-- =====================================================================
-- Sistema CLIDEP · Carga inicial
-- Ejecutar después de CLIDEP_MySQL.sql (que ya crea los 4 roles).
-- Deja el sistema listo para usarse con los datos que dio la clínica:
--   · las siete sucursales de la clínica (Apodaca 1, 2 y 3, San Nicolás, Escobedo, Cumbres y Mitras);
--   · los permisos de cada rol, uno por submódulo de la modularidad;
--   · el catálogo de productos con sus presentaciones, equivalencias de dosis y consumibles;
--   · el stock oficial de cada producto en Apodaca 1 (antes Medical, en Apodaca).
-- El stock actual NO se carga aquí: empieza en 0 y se carga con el primer conteo
-- semanal que hace la nutrióloga en la App móvil y aprueba la coordinadora,
-- porque toda entrada nace de una recepción y todo ajuste de un conteo.
-- Fuentes: descripción del grupo de WhatsApp (STOCK OFICIAL HABITUS e inventario de
-- medicamentos), notas de levantamiento y Excel de cortes semanales.
-- =====================================================================
USE clidep;
START TRANSACTION;


-- ---------------- Sucursales
-- Las siete sucursales de la clínica. Apodaca 1 es la que antes aparecía como Medical (Ciudad Apodaca).
-- Las direcciones que faltan las captura Dirección en Núcleo común · Sucursales.
-- El horario de citas queda con el valor por defecto (08:00 a 20:00, citas de 30 minutos): POR CONFIRMAR con la clínica;
-- Dirección lo cambia en Núcleo común · Sucursales sin tocar el programa.
INSERT INTO sucursal (nombre, direccion) VALUES
  ('Apodaca 1', 'Av. Santa Cecilia 915, col. Santa Cecilia, C.P. 66636, Ciudad Apodaca, N.L.'),
  ('Apodaca 2', NULL),
  ('Apodaca 3', NULL),
  ('San Nicolás', NULL),
  ('Escobedo', NULL),
  ('Cumbres', NULL),
  ('Mitras', NULL);

-- ---------------- Permisos: uno por submódulo (38). Las claves siguen la modularidad.
INSERT INTO permiso (clave, descripcion) VALUES
  ('nucleo.inicio_de_sesion', 'Núcleo común · Inicio de sesión'),
  ('nucleo.notificaciones', 'Núcleo común · Notificaciones'),
  ('nucleo.usuarios_y_roles', 'Núcleo común · Usuarios y roles'),
  ('nucleo.sucursales', 'Núcleo común · Sucursales'),
  ('nucleo.parametros_del_sistema', 'Núcleo común · Parámetros del sistema'),
  ('nucleo.bitacora_de_acceso', 'Núcleo común · Bitácora de acceso'),
  ('recepcion.pacientes', 'Recepción · Pacientes'),
  ('recepcion.agenda_de_citas', 'Recepción · Agenda de citas'),
  ('recepcion.recordatorios_y_recuperacion', 'Recepción · Recordatorios y recuperación'),
  ('nutriologos.consulta_y_mediciones', 'Nutriólogos · Consulta y mediciones'),
  ('nutriologos.expediente_clinico', 'Nutriólogos · Expediente clínico'),
  ('nutriologos.protocolos_y_dosis', 'Nutriólogos · Protocolos y dosis'),
  ('nutriologos.aplicacion_de_inyectables', 'Nutriólogos · Aplicación de inyectables'),
  ('nutriologos.historial_del_paciente', 'Nutriólogos · Historial del paciente'),
  ('inventario.catalogo_general', 'Inventario · Catálogo general'),
  ('inventario.suplementos_en_polvo', 'Inventario · Suplementos en polvo'),
  ('inventario.pastillas', 'Inventario · Pastillas'),
  ('inventario.shakers', 'Inventario · Shakers'),
  ('inventario.medicamentos', 'Inventario · Medicamentos'),
  ('inventario.insumos_medicos', 'Inventario · Insumos médicos'),
  ('inventario.equipo_basculas', 'Inventario · Equipo (básculas)'),
  ('inventario.existencias_y_alertas', 'Inventario · Existencias y alertas'),
  ('inventario.lotes_y_caducidad', 'Inventario · Lotes y caducidad'),
  ('inventario.movimientos', 'Inventario · Movimientos'),
  ('inventario.conteo_semanal', 'Inventario · Conteo semanal'),
  ('inventario.ajustes_y_aprobacion', 'Inventario · Ajustes y aprobación'),
  ('inventario.solicitudes_de_mercancia', 'Inventario · Solicitudes de mercancía'),
  ('inventario.recepcion_de_mercancia', 'Inventario · Recepción de mercancía'),
  ('inventario.reportes', 'Inventario · Reportes'),
  ('inventario.dashboard', 'Inventario · Dashboard'),
  ('inventario.api_de_integracion', 'Inventario · API de integración'),
  ('app.inicio_de_sesion', 'App móvil · Inicio de sesión'),
  ('app.pacientes', 'App móvil · Pacientes'),
  ('app.agenda_de_citas', 'App móvil · Agenda de citas'),
  ('app.recordatorios_y_recuperacion', 'App móvil · Recordatorios y recuperación'),
  ('app.recepcion_de_mercancia', 'App móvil · Recepción de mercancía'),
  ('app.conteo_semanal_y_solicitud', 'App móvil · Conteo semanal y solicitud'),
  ('app.envio_y_sincronizacion', 'App móvil · Envío y sincronización');

-- Qué submódulos ve cada rol (igual que el prototipo): el propietario consulta todo; la coordinadora,
-- Inventario completo; el nutriólogo, Nutriólogos y su parte de Inventario y de la App; la recepcionista, Recepción.
INSERT INTO rol_permiso (id_rol, id_permiso)
  SELECT r.id_rol, p.id_permiso FROM rol r JOIN permiso p ON p.clave IN ('app.agenda_de_citas', 'app.conteo_semanal_y_solicitud', 'app.envio_y_sincronizacion', 'app.inicio_de_sesion', 'app.pacientes', 'app.recepcion_de_mercancia', 'app.recordatorios_y_recuperacion', 'inventario.ajustes_y_aprobacion', 'inventario.api_de_integracion', 'inventario.catalogo_general', 'inventario.conteo_semanal', 'inventario.dashboard', 'inventario.equipo_basculas', 'inventario.existencias_y_alertas', 'inventario.insumos_medicos', 'inventario.lotes_y_caducidad', 'inventario.medicamentos', 'inventario.movimientos', 'inventario.pastillas', 'inventario.recepcion_de_mercancia', 'inventario.reportes', 'inventario.shakers', 'inventario.solicitudes_de_mercancia', 'inventario.suplementos_en_polvo', 'nucleo.bitacora_de_acceso', 'nucleo.inicio_de_sesion', 'nucleo.notificaciones', 'nucleo.parametros_del_sistema', 'nucleo.sucursales', 'nucleo.usuarios_y_roles', 'nutriologos.aplicacion_de_inyectables', 'nutriologos.consulta_y_mediciones', 'nutriologos.expediente_clinico', 'nutriologos.historial_del_paciente', 'nutriologos.protocolos_y_dosis', 'recepcion.agenda_de_citas', 'recepcion.pacientes', 'recepcion.recordatorios_y_recuperacion')
  WHERE r.nombre = 'direccion';
INSERT INTO rol_permiso (id_rol, id_permiso)
  SELECT r.id_rol, p.id_permiso FROM rol r JOIN permiso p ON p.clave IN ('nucleo.inicio_de_sesion', 'app.inicio_de_sesion', 'nucleo.notificaciones', 'inventario.catalogo_general', 'inventario.suplementos_en_polvo', 'inventario.pastillas', 'inventario.shakers', 'inventario.medicamentos', 'inventario.insumos_medicos', 'inventario.equipo_basculas', 'inventario.existencias_y_alertas', 'inventario.lotes_y_caducidad', 'inventario.movimientos', 'inventario.conteo_semanal', 'inventario.ajustes_y_aprobacion', 'inventario.solicitudes_de_mercancia', 'inventario.recepcion_de_mercancia', 'inventario.reportes', 'inventario.dashboard', 'inventario.api_de_integracion')
  WHERE r.nombre = 'coordinadora';
INSERT INTO rol_permiso (id_rol, id_permiso)
  SELECT r.id_rol, p.id_permiso FROM rol r JOIN permiso p ON p.clave IN ('nucleo.inicio_de_sesion', 'app.inicio_de_sesion', 'nucleo.notificaciones', 'nutriologos.consulta_y_mediciones', 'nutriologos.expediente_clinico', 'nutriologos.protocolos_y_dosis', 'nutriologos.aplicacion_de_inyectables', 'nutriologos.historial_del_paciente', 'inventario.existencias_y_alertas', 'inventario.lotes_y_caducidad', 'inventario.movimientos', 'app.recepcion_de_mercancia', 'app.conteo_semanal_y_solicitud', 'app.envio_y_sincronizacion')
  WHERE r.nombre = 'nutriologo';
INSERT INTO rol_permiso (id_rol, id_permiso)
  SELECT r.id_rol, p.id_permiso FROM rol r JOIN permiso p ON p.clave IN ('nucleo.inicio_de_sesion', 'app.inicio_de_sesion', 'recepcion.pacientes', 'recepcion.agenda_de_citas', 'recepcion.recordatorios_y_recuperacion', 'app.pacientes', 'app.agenda_de_citas', 'app.recordatorios_y_recuperacion')
  WHERE r.nombre = 'recepcionista';

-- ---------------- Catálogo de productos (23)
-- Suplementos, pastillas y shakers: STOCK OFICIAL HABITUS de la descripción del grupo.
-- Mounjaro: «10 cajas, 100 viales» en la descripción del grupo (10 viales por caja).
-- Ozempic: pluma de 16 disparos; stock de 2 a 3 plumas (notas). Su concentración queda por confirmar.
-- Insumos: «100 por consultorio» (notas). Básculas: una de cada tipo (notas: «herramientas básculas → 2»).
INSERT INTO producto (nombre, tipo_producto, unidad_base, servicios, sabor, tipo_pastilla, color, envase, concentracion_mg, disparos_por_pluma, tipo_insumo, tipo_bascula) VALUES
  ('Proteína 10 servicios vainilla', 'suplemento_polvo', 'pieza', 10, 'Vainilla', NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  ('Proteína 10 servicios chocolate', 'suplemento_polvo', 'pieza', 10, 'Chocolate', NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  ('Proteína 10 servicios fresa', 'suplemento_polvo', 'pieza', 10, 'Fresa', NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  ('Proteína 45 servicios vainilla', 'suplemento_polvo', 'pieza', 45, 'Vainilla', NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  ('Proteína 45 servicios chocolate', 'suplemento_polvo', 'pieza', 45, 'Chocolate', NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  ('Proteína 45 servicios fresa', 'suplemento_polvo', 'pieza', 45, 'Fresa', NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  ('Proteína 60 servicios vainilla', 'suplemento_polvo', 'pieza', 60, 'Vainilla', NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  ('Proteína 60 servicios chocolate', 'suplemento_polvo', 'pieza', 60, 'Chocolate', NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  ('Proteína 60 servicios fresa', 'suplemento_polvo', 'pieza', 60, 'Fresa', NULL, NULL, NULL, NULL, NULL, NULL, NULL),
  ('Multivitamínico', 'pastilla', 'pieza', NULL, NULL, 'Multivitamínico', NULL, NULL, NULL, NULL, NULL, NULL),
  ('Omega', 'pastilla', 'pieza', NULL, NULL, 'Omega', NULL, NULL, NULL, NULL, NULL, NULL),
  ('Burn', 'pastilla', 'pieza', NULL, NULL, 'Burn', NULL, NULL, NULL, NULL, NULL, NULL),
  ('Shaker morado', 'shaker', 'pieza', NULL, NULL, NULL, 'Morado', NULL, NULL, NULL, NULL, NULL),
  ('Shaker blanco', 'shaker', 'pieza', NULL, NULL, NULL, 'Blanco', NULL, NULL, NULL, NULL, NULL),
  ('Mounjaro 2.5 mg', 'medicamento', 'vial', NULL, NULL, NULL, NULL, 'vial', 2.5, NULL, NULL, NULL),
  ('Mounjaro 5 mg', 'medicamento', 'vial', NULL, NULL, NULL, NULL, 'vial', 5, NULL, NULL, NULL),
  ('Ozempic', 'medicamento', 'disparo', NULL, NULL, NULL, NULL, 'pluma', NULL, 16, NULL, NULL),
  ('Guante desechable', 'insumo_medico', 'pieza', NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'Guante', NULL),
  ('Jeringa', 'insumo_medico', 'pieza', NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'Jeringa', NULL),
  ('Punta para pluma', 'insumo_medico', 'pieza', NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'Punta', NULL),
  ('Torunda', 'insumo_medico', 'pieza', NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'Torunda', NULL),
  ('Báscula de bioimpedancia', 'equipo', 'pieza', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'Bioimpedancia'),
  ('Báscula electrónica', 'equipo', 'pieza', NULL, NULL, NULL, NULL, NULL, NULL, NULL, NULL, 'Electrónica');

-- ---------------- Presentaciones (factor de conversión a la unidad base)
INSERT INTO presentacion (id_producto, nombre, factor_conversion) SELECT id_producto, 'Caja de 10 viales', 10 FROM producto WHERE nombre = 'Mounjaro 2.5 mg';
INSERT INTO presentacion (id_producto, nombre, factor_conversion) SELECT id_producto, 'Caja de 10 viales', 10 FROM producto WHERE nombre = 'Mounjaro 5 mg';
INSERT INTO presentacion (id_producto, nombre, factor_conversion) SELECT id_producto, 'Pluma de 16 disparos', 16 FROM producto WHERE nombre = 'Ozempic';

-- ---------------- Equivalencias de dosis (notas: 0.25 mg = 1 disparo, 0.50 mg = 2 disparos de Ozempic;
-- Mounjaro: un vial por aplicación de su dosis). El nutriólogo agrega las demás en Protocolos y dosis.
INSERT INTO equivalencia_dosis (id_producto, dosis_mg, unidades_consumidas) SELECT id_producto, 0.25, 1 FROM producto WHERE nombre = 'Ozempic';
INSERT INTO equivalencia_dosis (id_producto, dosis_mg, unidades_consumidas) SELECT id_producto, 0.5, 2 FROM producto WHERE nombre = 'Ozempic';
INSERT INTO equivalencia_dosis (id_producto, dosis_mg, unidades_consumidas) SELECT id_producto, 2.5, 1 FROM producto WHERE nombre = 'Mounjaro 2.5 mg';
INSERT INTO equivalencia_dosis (id_producto, dosis_mg, unidades_consumidas) SELECT id_producto, 5, 1 FROM producto WHERE nombre = 'Mounjaro 5 mg';

-- ---------------- Consumibles por aplicación
-- Excel de cortes: las jeringas consumidas coinciden con los viales de Mounjaro aplicados.
INSERT INTO consumible (id_medicamento, id_insumo, cantidad)
  SELECT m.id_producto, i.id_producto, 1 FROM producto m, producto i WHERE m.nombre = 'Mounjaro 2.5 mg' AND i.nombre = 'Jeringa';
INSERT INTO consumible (id_medicamento, id_insumo, cantidad)
  SELECT m.id_producto, i.id_producto, 1 FROM producto m, producto i WHERE m.nombre = 'Mounjaro 5 mg' AND i.nombre = 'Jeringa';
-- POR CONFIRMAR con la clínica antes de activarlos (punta y torunda por aplicación de Ozempic, torunda en Mounjaro):
-- INSERT INTO consumible (id_medicamento, id_insumo, cantidad) SELECT m.id_producto, i.id_producto, 1 FROM producto m, producto i WHERE m.nombre = 'Ozempic' AND i.nombre = 'Punta para pluma';
-- INSERT INTO consumible (id_medicamento, id_insumo, cantidad) SELECT m.id_producto, i.id_producto, 1 FROM producto m, producto i WHERE m.nombre = 'Ozempic' AND i.nombre = 'Torunda';

-- ---------------- Existencias de Apodaca 1: stock oficial en unidad base.
-- stock_actual queda en 0 (lo carga el primer conteo). El mínimo y el punto crítico quedan en 0:
-- la coordinadora los define en Inventario · Existencias y alertas · Modificar stock oficial y niveles.
INSERT INTO existencia (id_sucursal, id_producto, stock_oficial) SELECT s.id_sucursal, p.id_producto, 5 FROM sucursal s, producto p WHERE s.nombre = 'Apodaca 1' AND p.nombre = 'Proteína 10 servicios vainilla';
INSERT INTO existencia (id_sucursal, id_producto, stock_oficial) SELECT s.id_sucursal, p.id_producto, 5 FROM sucursal s, producto p WHERE s.nombre = 'Apodaca 1' AND p.nombre = 'Proteína 10 servicios chocolate';
INSERT INTO existencia (id_sucursal, id_producto, stock_oficial) SELECT s.id_sucursal, p.id_producto, 5 FROM sucursal s, producto p WHERE s.nombre = 'Apodaca 1' AND p.nombre = 'Proteína 10 servicios fresa';
INSERT INTO existencia (id_sucursal, id_producto, stock_oficial) SELECT s.id_sucursal, p.id_producto, 3 FROM sucursal s, producto p WHERE s.nombre = 'Apodaca 1' AND p.nombre = 'Proteína 45 servicios vainilla';
INSERT INTO existencia (id_sucursal, id_producto, stock_oficial) SELECT s.id_sucursal, p.id_producto, 3 FROM sucursal s, producto p WHERE s.nombre = 'Apodaca 1' AND p.nombre = 'Proteína 45 servicios chocolate';
INSERT INTO existencia (id_sucursal, id_producto, stock_oficial) SELECT s.id_sucursal, p.id_producto, 3 FROM sucursal s, producto p WHERE s.nombre = 'Apodaca 1' AND p.nombre = 'Proteína 45 servicios fresa';
INSERT INTO existencia (id_sucursal, id_producto, stock_oficial) SELECT s.id_sucursal, p.id_producto, 3 FROM sucursal s, producto p WHERE s.nombre = 'Apodaca 1' AND p.nombre = 'Proteína 60 servicios vainilla';
INSERT INTO existencia (id_sucursal, id_producto, stock_oficial) SELECT s.id_sucursal, p.id_producto, 3 FROM sucursal s, producto p WHERE s.nombre = 'Apodaca 1' AND p.nombre = 'Proteína 60 servicios chocolate';
INSERT INTO existencia (id_sucursal, id_producto, stock_oficial) SELECT s.id_sucursal, p.id_producto, 3 FROM sucursal s, producto p WHERE s.nombre = 'Apodaca 1' AND p.nombre = 'Proteína 60 servicios fresa';
INSERT INTO existencia (id_sucursal, id_producto, stock_oficial) SELECT s.id_sucursal, p.id_producto, 15 FROM sucursal s, producto p WHERE s.nombre = 'Apodaca 1' AND p.nombre = 'Multivitamínico';
INSERT INTO existencia (id_sucursal, id_producto, stock_oficial) SELECT s.id_sucursal, p.id_producto, 15 FROM sucursal s, producto p WHERE s.nombre = 'Apodaca 1' AND p.nombre = 'Omega';
INSERT INTO existencia (id_sucursal, id_producto, stock_oficial) SELECT s.id_sucursal, p.id_producto, 15 FROM sucursal s, producto p WHERE s.nombre = 'Apodaca 1' AND p.nombre = 'Burn';
INSERT INTO existencia (id_sucursal, id_producto, stock_oficial) SELECT s.id_sucursal, p.id_producto, 5 FROM sucursal s, producto p WHERE s.nombre = 'Apodaca 1' AND p.nombre = 'Shaker morado';
INSERT INTO existencia (id_sucursal, id_producto, stock_oficial) SELECT s.id_sucursal, p.id_producto, 5 FROM sucursal s, producto p WHERE s.nombre = 'Apodaca 1' AND p.nombre = 'Shaker blanco';
INSERT INTO existencia (id_sucursal, id_producto, stock_oficial) SELECT s.id_sucursal, p.id_producto, 100 FROM sucursal s, producto p WHERE s.nombre = 'Apodaca 1' AND p.nombre = 'Mounjaro 2.5 mg';
INSERT INTO existencia (id_sucursal, id_producto, stock_oficial) SELECT s.id_sucursal, p.id_producto, 100 FROM sucursal s, producto p WHERE s.nombre = 'Apodaca 1' AND p.nombre = 'Mounjaro 5 mg';
INSERT INTO existencia (id_sucursal, id_producto, stock_oficial) SELECT s.id_sucursal, p.id_producto, 48 FROM sucursal s, producto p WHERE s.nombre = 'Apodaca 1' AND p.nombre = 'Ozempic';
INSERT INTO existencia (id_sucursal, id_producto, stock_oficial) SELECT s.id_sucursal, p.id_producto, 100 FROM sucursal s, producto p WHERE s.nombre = 'Apodaca 1' AND p.nombre = 'Guante desechable';
INSERT INTO existencia (id_sucursal, id_producto, stock_oficial) SELECT s.id_sucursal, p.id_producto, 100 FROM sucursal s, producto p WHERE s.nombre = 'Apodaca 1' AND p.nombre = 'Jeringa';
INSERT INTO existencia (id_sucursal, id_producto, stock_oficial) SELECT s.id_sucursal, p.id_producto, 100 FROM sucursal s, producto p WHERE s.nombre = 'Apodaca 1' AND p.nombre = 'Punta para pluma';
INSERT INTO existencia (id_sucursal, id_producto, stock_oficial) SELECT s.id_sucursal, p.id_producto, 100 FROM sucursal s, producto p WHERE s.nombre = 'Apodaca 1' AND p.nombre = 'Torunda';
INSERT INTO existencia (id_sucursal, id_producto, stock_oficial) SELECT s.id_sucursal, p.id_producto, 1 FROM sucursal s, producto p WHERE s.nombre = 'Apodaca 1' AND p.nombre = 'Báscula de bioimpedancia';
INSERT INTO existencia (id_sucursal, id_producto, stock_oficial) SELECT s.id_sucursal, p.id_producto, 1 FROM sucursal s, producto p WHERE s.nombre = 'Apodaca 1' AND p.nombre = 'Báscula electrónica';

-- ---------------- Primer usuario
-- No se carga aquí porque la contraseña debe guardarse cifrada. Al instalar, la API crea la cuenta del
-- propietario con su correo y una contraseña temporal (cifrada con bcrypt), y desde Núcleo común · Usuarios y roles
-- él registra a la coordinadora, los nutriólogos y la recepcionista. Ejemplo, con el hash que genere la API:
-- INSERT INTO usuario (id_rol, nombre_completo, correo, contrasena_hash)
--   SELECT id_rol, 'Nombre del propietario', 'correo@clidep.mx', '<hash bcrypt>' FROM rol WHERE nombre = 'direccion';

COMMIT;

