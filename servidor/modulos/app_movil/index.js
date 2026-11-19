// MÓDULO APP MÓVIL (Brandon) · cliente aparte en /movil (cliente/src/movil).
// Según el diagrama de modularidad, la App no tiene tablas propias: cada bloque usa las rutas del módulo dueño de los datos.
//   · Todos los roles   → Inicio de sesión (Núcleo común · /api/nucleo/sesion)
//   · Recepcionista     → Pacientes, Agenda de citas, Recordatorios y recuperación (Recepción · /api/recepcion/..., permisos app.*)
//   · Nutriólogo        → Recepción de mercancía (Inventario · Compras) y Conteo semanal y solicitud (Inventario), permisos app.*
//   · En segundo plano  → Envío y sincronización: la cola sin señal y los reintentos viven en el celular; uuid_cliente
//                         hace que un reenvío no se duplique (lo comprueban Recepción de mercancía y Conteo semanal).
// Aquí solo se expone el menú que corresponde a cada rol, armado con sus permisos.
const express = require('express');
const { r } = require('../../util');
const { uno } = require('../../bd');
const { permisosDe } = require('../../auth');

const BLOQUES = [
  { bloque: 'Todos los roles', submodulos: [['app.inicio_de_sesion', 'Inicio de sesión']] },
  { bloque: 'Recepcionista', submodulos: [['app.pacientes', 'Pacientes'], ['app.agenda_de_citas', 'Agenda de citas'], ['app.recordatorios_y_recuperacion', 'Recordatorios y recuperación']] },
  { bloque: 'Nutriólogo', submodulos: [['app.recepcion_de_mercancia', 'Recepción de mercancía'], ['app.conteo_semanal_y_solicitud', 'Conteo semanal y solicitud']] },
  { bloque: 'En segundo plano', submodulos: [['app.envio_y_sincronizacion', 'Envío y sincronización']] },
];
const api = express.Router();
api.get('/menu', r(async (req) => {
  const rol = await uno('SELECT id_rol FROM usuario WHERE id_usuario = ?', [req.usuario.id_usuario]);
  const p = new Set(await permisosDe(rol.id_rol));
  return BLOQUES.map((b) => ({ bloque: b.bloque, submodulos: b.submodulos.filter(([k]) => p.has(k)).map(([clave, nombre]) => ({ clave, nombre })) }))
    .filter((b) => b.submodulos.length);
}));
module.exports = { api };
