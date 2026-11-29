// MÓDULO RECEPCIÓN (proceso 1.0 del DFD)
// Submódulos: Pacientes · Agenda de citas · Recordatorios y recuperación. Rutas: /api/recepcion/...
// La App móvil (bloque Recepcionista) usa estas mismas rutas con sus permisos app.*.
// «Tipo de paciente» y «Qué se aplica en la cita» los calcula el sistema (vista v_tipo_paciente y protocolo vigente).
const express = require('express');
const { q, uno, transaccion, ErrorNegocio, hoy, ahora, sumarDias } = require('../../bd');
const { permiso } = require('../../auth');
const { r, req1, limpiar, sucursalDe, folioDe, filtroPaciente } = require('../../util');

const api = express.Router();
const PAC = permiso('recepcion.pacientes', 'app.pacientes');
const AGE = permiso('recepcion.agenda_de_citas', 'app.agenda_de_citas', 'nutriologos.consulta_y_mediciones');
const REC = permiso('recepcion.recordatorios_y_recuperacion', 'app.recordatorios_y_recuperacion');

// Ficha de Recepción: datos generales y de contacto, nunca datos médicos.
const FICHA = `p.id_paciente, p.folio, p.nombre, p.apellido_paterno, p.apellido_materno, p.fecha_nacimiento, p.sexo, p.ocupacion, p.turno,
  p.telefono, p.correo, p.emergencia_nombre, p.emergencia_telefono, p.canal_captacion, p.fecha_registro, p.es_colaborador, p.convenio, p.activo,
  v.tipo_paciente, v.edad, v.ultima_cita, v.proxima_cita`;
// La recepcionista (y el nutriólogo) solo tocan las citas de su sucursal.
function exigirSucursal(req, id_sucursal) {
  const suya = sucursalDe(req, null);
  if (suya && Number(id_sucursal) !== Number(suya)) throw new ErrorNegocio('Esa cita es de otra sucursal.', 403);
}
const CAMPOS = ['nombre', 'apellido_paterno', 'apellido_materno', 'fecha_nacimiento', 'sexo', 'ocupacion', 'turno', 'telefono', 'correo',
  'emergencia_nombre', 'emergencia_telefono', 'canal_captacion'];

// ---- 1.1 Pacientes
api.get('/pacientes', permiso('recepcion.pacientes', 'app.pacientes', 'nutriologos.consulta_y_mediciones', 'nutriologos.expediente_clinico', 'nutriologos.protocolos_y_dosis', 'nutriologos.aplicacion_de_inyectables', 'nutriologos.historial_del_paciente', 'inventario.movimientos', 'inventario.reportes', 'nucleo.bitacora_de_acceso'), r(async (req) => {
  const f = filtroPaciente(req.query.texto);
  return q(`SELECT ${FICHA} FROM paciente p JOIN v_tipo_paciente v ON v.id_paciente = p.id_paciente
             WHERE ${f.w}
               ${req.query.activo === '0' ? 'AND p.activo = 0' : req.query.activo === 'todos' ? '' : 'AND p.activo = 1'}
             ORDER BY ${f.orden}p.nombre, p.apellido_paterno LIMIT 60`, f.v);
}));
api.get('/pacientes/:id', PAC, r(async (req) => {
  const p = await uno(`SELECT ${FICHA} FROM paciente p JOIN v_tipo_paciente v ON v.id_paciente = p.id_paciente WHERE p.id_paciente = ?`, [req.params.id]);
  if (!p) throw new ErrorNegocio('Paciente inexistente.', 404);
  return p;
}));
api.post('/pacientes', PAC, r(async (req) => {
  const d = limpiar(req.body, CAMPOS);
  req1(d, 'nombre', 'apellido_paterno', 'fecha_nacimiento', 'sexo', 'telefono');
  return transaccion('Dar de alta paciente', req.usuario, async (c) => {
    const dup = await c.uno('SELECT id_paciente FROM paciente WHERE telefono = ? AND nombre = ? AND apellido_paterno = ?', [d.telefono, d.nombre, d.apellido_paterno]);
    if (dup) throw new ErrorNegocio('Ya existe un paciente con ese nombre y teléfono.', 409);
    const id_paciente = await c.insertar('paciente', { ...d, fecha_registro: hoy() });
    const folio = folioDe(id_paciente);
    await c.q('UPDATE paciente SET folio = ? WHERE id_paciente = ?', [folio, id_paciente]);
    return { id_paciente, folio };
  });
}));
api.put('/pacientes/:id', PAC, r(async (req) => {
  // Cubre: Modificar datos del paciente, Modificar datos de contacto y Modificar contacto de emergencia.
  const d = limpiar(req.body, CAMPOS);
  const ks = Object.keys(d);
  if (!ks.length) throw new ErrorNegocio('No hay cambios.');
  return transaccion('Modificar paciente', req.usuario, async (c) => {
    await c.q(`UPDATE paciente SET ${ks.map((k) => k + ' = ?').join(', ')} WHERE id_paciente = ?`, [...ks.map((k) => d[k]), req.params.id]);
    return { ok: true };
  });
}));
api.post('/pacientes/:id/colaborador', PAC, r(async (req) => transaccion('Marcar o quitar como colaborador', req.usuario, async (c) => {
  const p = await c.uno('SELECT es_colaborador FROM paciente WHERE id_paciente = ? FOR UPDATE', [req.params.id]);
  const nuevo = p.es_colaborador ? 0 : 1;
  await c.q('UPDATE paciente SET es_colaborador = ?, convenio = ? WHERE id_paciente = ?', [nuevo, nuevo ? (req.body.convenio || null) : null, req.params.id]);
  return { es_colaborador: !!nuevo };
})));
api.post('/pacientes/:id/activo', PAC, r(async (req) => transaccion('Dar de baja o reactivar paciente', req.usuario, async (c) => {
  await c.q('UPDATE paciente SET activo = 1 - activo WHERE id_paciente = ?', [req.params.id]);
  return { ok: true };
})));
// Eliminar paciente registrado por error: solo si no tiene consultas; se borran también sus citas y recordatorios.
// Con consultas no se borra: su expediente se conserva (se da de baja en su lugar).
api.delete('/pacientes/:id', permiso('recepcion.pacientes'), r(async (req) => transaccion('Eliminar paciente registrado por error', req.usuario, async (c) => {
  const p = await c.uno('SELECT id_paciente FROM paciente WHERE id_paciente = ? FOR UPDATE', [req.params.id]);
  if (!p) throw new ErrorNegocio('Paciente inexistente.', 404);
  const con = await c.uno('SELECT co.id_consulta FROM consulta co JOIN cita c ON c.id_cita = co.id_cita WHERE c.id_paciente = ? LIMIT 1', [req.params.id]);
  if (con) throw new ErrorNegocio('El paciente ya tiene consultas: no se elimina, su expediente se conserva. Dalo de baja en su lugar.', 409);
  const citas = await c.q('SELECT id_cita FROM cita WHERE id_paciente = ?', [req.params.id]);
  for (const x of citas) await c.q('DELETE FROM recordatorio WHERE id_cita = ?', [x.id_cita]);
  await c.q('DELETE FROM cita WHERE id_paciente = ?', [req.params.id]);
  await c.q('DELETE FROM intento_recuperacion WHERE id_paciente = ?', [req.params.id]);
  await c.q('DELETE FROM paciente WHERE id_paciente = ?', [req.params.id]);
  return { ok: true, citas_borradas: citas.length };
})));

// ---- 1.2 Agenda de citas
const CITA = `c.id_cita, c.id_paciente, c.id_sucursal, c.id_usuario, c.fecha, c.hora, c.estado,
  p.folio, p.nombre, p.apellido_paterno, p.apellido_materno, p.telefono, u.nombre_completo AS nutriologo,
  co.id_consulta, co.estado AS estado_consulta, rec.estado AS estado_recordatorio, rec.id_recordatorio, v.tipo_paciente,
  (SELECT p2.nombre FROM protocolo pr JOIN equivalencia_dosis e ON e.id_equivalencia = pr.id_equivalencia JOIN producto p2 ON p2.id_producto = e.id_producto
    WHERE pr.id_paciente = c.id_paciente AND pr.estado = 'activo' LIMIT 1) AS aplica_producto,
  (SELECT e.dosis_mg FROM protocolo pr JOIN equivalencia_dosis e ON e.id_equivalencia = pr.id_equivalencia
    WHERE pr.id_paciente = c.id_paciente AND pr.estado = 'activo' LIMIT 1) AS aplica_dosis`;
const DE_CITA = `FROM cita c JOIN paciente p ON p.id_paciente = c.id_paciente JOIN usuario u ON u.id_usuario = c.id_usuario
  JOIN v_tipo_paciente v ON v.id_paciente = c.id_paciente
  LEFT JOIN consulta co ON co.id_cita = c.id_cita LEFT JOIN recordatorio rec ON rec.id_cita = c.id_cita`;

api.get('/citas', AGE, r(async (req) => {
  const suc = sucursalDe(req, req.query.id_sucursal) || 1;
  const fecha = req.query.fecha || hoy();
  const w = ['c.id_sucursal = ?', 'c.fecha = ?']; const v = [suc, fecha];
  if (req.query.id_usuario) { w.push('c.id_usuario = ?'); v.push(req.query.id_usuario); }
  if (req.query.estado) { w.push('c.estado = ?'); v.push(req.query.estado); }
  return q(`SELECT ${CITA} ${DE_CITA} WHERE ${w.join(' AND ')} ORDER BY c.hora, u.nombre_completo`, v);
}));
api.get('/pacientes/:id/citas', permiso('recepcion.agenda_de_citas', 'app.agenda_de_citas', 'nutriologos.historial_del_paciente'), r(async (req) =>
  q(`SELECT ${CITA} ${DE_CITA} WHERE c.id_paciente = ? ORDER BY c.fecha DESC, c.hora DESC`, [req.params.id])));

const aMin = (h) => { const [a, b] = String(h).split(':'); return Number(a) * 60 + Number(b); };
const hhmm = (h) => String(h).slice(0, 5);

// Comprueba el horario de la sucursal y que el nutriólogo no tenga otra cita encimada.
// El renglón del nutriólogo se bloquea (FOR UPDATE) para que dos recepcionistas no ocupen el mismo horario a la vez.
async function validarHorario(c, { id_sucursal, id_usuario, fecha, hora }, excluir) {
  const s = await c.uno('SELECT hora_apertura, hora_cierre, duracion_cita_min, activa FROM sucursal WHERE id_sucursal = ?', [id_sucursal]);
  if (!s || !s.activa) throw new ErrorNegocio('La sucursal no está activa.');
  const ini = aMin(hora), dur = Number(s.duracion_cita_min);
  if (ini < aMin(s.hora_apertura) || ini + dur > aMin(s.hora_cierre)) throw new ErrorNegocio(`La hora está fuera del horario de la sucursal (${hhmm(s.hora_apertura)} a ${hhmm(s.hora_cierre)}).`);
  if (fecha < hoy()) throw new ErrorNegocio('No se pueden agendar citas en fechas pasadas.');
  const n = await c.uno(`SELECT u.id_usuario, u.id_sucursal FROM usuario u JOIN rol r ON r.id_rol = u.id_rol WHERE u.id_usuario = ? AND r.nombre = 'nutriologo' AND u.activo = 1 FOR UPDATE`, [id_usuario]);
  if (!n) throw new ErrorNegocio('El nutriólogo no existe o está dado de baja.');
  if (n.id_sucursal && Number(n.id_sucursal) !== Number(id_sucursal)) throw new ErrorNegocio('Ese nutriólogo atiende en otra sucursal.');
  const otras = await c.q(`SELECT id_cita, hora FROM cita WHERE id_usuario = ? AND fecha = ? AND estado IN ('pendiente','confirmada') AND id_cita <> ?`, [id_usuario, fecha, excluir || 0]);
  const choca = otras.find((o) => Math.abs(aMin(o.hora) - ini) < dur);
  if (choca) throw new ErrorNegocio(`El nutriólogo ya tiene una cita a las ${hhmm(choca.hora)}.`, 409);
}
async function mensajeRecordatorio(c, id_paciente, id_sucursal, fecha, hora) {
  const p = await c.uno('SELECT nombre FROM paciente WHERE id_paciente = ?', [id_paciente]);
  const s = await c.uno('SELECT nombre FROM sucursal WHERE id_sucursal = ?', [id_sucursal]);
  const [a, m, d] = fecha.split('-');
  return `Hola ${p.nombre}, te recordamos tu cita en CLIDEP ${s.nombre} el ${d}/${m}/${a} a las ${hhmm(hora)}.`;
}

api.post('/citas', permiso('recepcion.agenda_de_citas', 'app.agenda_de_citas'), r(async (req) => {
  const d = limpiar(req.body, ['id_paciente', 'id_usuario', 'fecha', 'hora', 'id_sucursal']);
  req1(d, 'id_paciente', 'id_usuario', 'fecha', 'hora');
  d.id_sucursal = sucursalDe(req, d.id_sucursal); req1(d, 'id_sucursal');
  return transaccion('Agendar cita', req.usuario, async (c) => {
    const p = await c.uno('SELECT activo FROM paciente WHERE id_paciente = ?', [d.id_paciente]);
    if (!p || !p.activo) throw new ErrorNegocio('El paciente está dado de baja.');
    await validarHorario(c, d);
    const id_cita = await c.insertar('cita', { id_paciente: d.id_paciente, id_sucursal: d.id_sucursal, id_usuario: d.id_usuario, fecha: d.fecha, hora: hhmm(d.hora) + ':00', estado: 'pendiente' });
    // al guardar la cita nace su recordatorio pendiente (1.2 → 1.3)
    await c.insertar('recordatorio', { id_cita, mensaje: await mensajeRecordatorio(c, d.id_paciente, d.id_sucursal, d.fecha, d.hora) });
    return { id_cita };
  });
}));
api.put('/citas/:id', permiso('recepcion.agenda_de_citas', 'app.agenda_de_citas'), r(async (req) => {
  const d = limpiar(req.body, ['id_usuario', 'fecha', 'hora']); req1(d, 'fecha', 'hora');
  return transaccion('Reagendar cita', req.usuario, async (c) => {
    const ci = await c.uno('SELECT c.*, co.id_consulta FROM cita c LEFT JOIN consulta co ON co.id_cita = c.id_cita WHERE c.id_cita = ? FOR UPDATE', [req.params.id]);
    if (!ci) throw new ErrorNegocio('Cita inexistente.', 404);
    exigirSucursal(req, ci.id_sucursal);
    if (ci.id_consulta) throw new ErrorNegocio('La cita ya tiene consulta: no se puede reagendar.', 409);
    const nueva = { id_sucursal: ci.id_sucursal, id_usuario: d.id_usuario || ci.id_usuario, fecha: d.fecha, hora: d.hora };
    await validarHorario(c, nueva, ci.id_cita);
    await c.q(`UPDATE cita SET id_usuario = ?, fecha = ?, hora = ?, estado = 'pendiente' WHERE id_cita = ?`, [nueva.id_usuario, d.fecha, hhmm(d.hora) + ':00', ci.id_cita]);
    await c.q(`UPDATE recordatorio SET mensaje = ?, estado = 'pendiente', fecha_envio = NULL WHERE id_cita = ?`, [await mensajeRecordatorio(c, ci.id_paciente, ci.id_sucursal, d.fecha, d.hora), ci.id_cita]);
    return { ok: true };
  });
}));
const NOMBRE_ESTADO = { confirmada: 'Confirmar cita', cancelada: 'Cancelar cita', no_asistio: 'Marcar no asistió' };
api.post('/citas/:id/estado', permiso('recepcion.agenda_de_citas', 'app.agenda_de_citas'), r(async (req) => {
  const estado = req.body.estado;
  if (!NOMBRE_ESTADO[estado]) throw new ErrorNegocio('Estado de cita no válido.');
  return transaccion(NOMBRE_ESTADO[estado], req.usuario, async (c) => {
    const ci = await c.uno('SELECT c.estado, c.fecha, c.hora, c.id_sucursal, co.id_consulta FROM cita c LEFT JOIN consulta co ON co.id_cita = c.id_cita WHERE c.id_cita = ? FOR UPDATE', [req.params.id]);
    if (!ci) throw new ErrorNegocio('Cita inexistente.', 404);
    exigirSucursal(req, ci.id_sucursal);
    if (ci.id_consulta) throw new ErrorNegocio('La cita ya tiene consulta: no se puede cancelar ni marcar como no asistida.', 409);
    if (estado === 'confirmada' && ci.estado !== 'pendiente') throw new ErrorNegocio('Solo se confirma una cita pendiente.');
    if (estado === 'no_asistio' && `${ci.fecha} ${ci.hora}` > ahora()) throw new ErrorNegocio('Solo se marca no asistió después de la hora de la cita.');
    if (ci.estado === 'cancelada' || ci.estado === 'no_asistio') throw new ErrorNegocio('La cita ya está cerrada; reagéndala si hace falta.');
    await c.q('UPDATE cita SET estado = ? WHERE id_cita = ?', [estado, req.params.id]);
    return { ok: true };
  });
}));

// ---- 1.3 Recordatorios y 1.4 recuperación
api.get('/recordatorios', REC, r(async (req) => {
  const suc = sucursalDe(req, req.query.id_sucursal) || 1;
  const fecha = req.query.fecha || sumarDias(hoy(), 1);
  return q(`SELECT rec.id_recordatorio, rec.mensaje, rec.estado, rec.fecha_envio, c.id_cita, c.id_paciente, c.fecha, c.hora, c.estado AS estado_cita,
                   p.nombre, p.apellido_paterno, p.telefono, u.nombre_completo AS nutriologo
              FROM recordatorio rec JOIN cita c ON c.id_cita = rec.id_cita JOIN paciente p ON p.id_paciente = c.id_paciente JOIN usuario u ON u.id_usuario = c.id_usuario
             WHERE c.id_sucursal = ? AND c.fecha = ? AND c.estado IN ('pendiente','confirmada') ${req.query.estado ? 'AND rec.estado = ?' : ''} ORDER BY c.hora`,
  req.query.estado ? [suc, fecha, req.query.estado] : [suc, fecha]);
}));
// Enviar recordatorio por WhatsApp: el sistema arma el teléfono y el texto; el envío lo hace WhatsApp (mensaje prellenado).
api.get('/recordatorios/:id/whatsapp', REC, r(async (req) => {
  const x = await uno(`SELECT rec.id_recordatorio, rec.mensaje, c.id_cita, c.id_sucursal, p.telefono FROM recordatorio rec JOIN cita c ON c.id_cita = rec.id_cita
                         JOIN paciente p ON p.id_paciente = c.id_paciente WHERE rec.id_recordatorio = ?`, [req.params.id]);
  if (!x) throw new ErrorNegocio('Recordatorio inexistente.', 404);
  exigirSucursal(req, x.id_sucursal);
  if (String(x.telefono || '').replace(/\D/g, '').length < 10) throw new ErrorNegocio('El paciente no tiene un teléfono de 10 dígitos: corrígelo en Pacientes.');
  const tel = String(x.telefono || '').replace(/\D/g, '');
  return { ...x, enlace: `https://wa.me/${tel.length === 10 ? '52' + tel : tel}?text=${encodeURIComponent(x.mensaje)}` };
}));
api.post('/recordatorios/:id/enviado', REC, r(async (req) => transaccion('Confirmar envío de recordatorio', req.usuario, async (c) => {
  const x = await c.uno('SELECT c.id_sucursal FROM recordatorio rec JOIN cita c ON c.id_cita = rec.id_cita WHERE rec.id_recordatorio = ?', [req.params.id]);
  if (!x) throw new ErrorNegocio('Recordatorio inexistente.', 404);
  exigirSucursal(req, x.id_sucursal);
  await c.q(`UPDATE recordatorio SET estado = 'enviado', fecha_envio = ? WHERE id_recordatorio = ?`, [ahora(), req.params.id]);
  return { ok: true };
})));
// Cada recepcionista ve a los pacientes cuya última cita fue en su sucursal (así dos sucursales no llaman al mismo paciente).
api.get('/abandono', REC, r(async (req) => {
  const suc = sucursalDe(req, req.query.id_sucursal);
  return q(
  `SELECT v.id_paciente, p.folio, p.nombre, p.apellido_paterno, p.apellido_materno, p.telefono, v.ultima_cita,
          (SELECT COUNT(*) FROM intento_recuperacion i WHERE i.id_paciente = v.id_paciente) AS intentos,
          (SELECT i.resultado FROM intento_recuperacion i WHERE i.id_paciente = v.id_paciente ORDER BY i.fecha_intento DESC, i.id_intento DESC LIMIT 1) AS ultimo_resultado
     FROM v_tipo_paciente v JOIN paciente p ON p.id_paciente = v.id_paciente
    WHERE v.tipo_paciente = 'abandono' AND p.activo = 1
      ${suc ? `AND (SELECT c.id_sucursal FROM cita c WHERE c.id_paciente = v.id_paciente ORDER BY c.fecha DESC, c.hora DESC LIMIT 1) = ?` : ''}
    ORDER BY v.ultima_cita`, suc ? [suc] : []);
}));
api.get('/pacientes/:id/intentos', REC, r(async (req) => q('SELECT * FROM intento_recuperacion WHERE id_paciente = ? ORDER BY fecha_intento DESC, id_intento DESC', [req.params.id])));
api.post('/pacientes/:id/intentos', REC, r(async (req) => {
  const d = limpiar(req.body, ['resultado', 'motivo']);
  if (d.resultado === 'otro' && !d.motivo) throw new ErrorNegocio('Si el resultado es «otro», el motivo es obligatorio.');
  return transaccion('Registrar intento de recuperación', req.usuario, async (c) => ({
    id_intento: await c.insertar('intento_recuperacion', { id_paciente: req.params.id, fecha_intento: hoy(), resultado: d.resultado, motivo: d.motivo }),
  }));
}));

module.exports = { api };
