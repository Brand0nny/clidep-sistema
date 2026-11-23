// MÓDULO NUTRIÓLOGOS (Ángel · proceso 2.0 del DFD) · rutas /api/nutriologos/...
// Submódulos: Consulta y mediciones · Expediente clínico · Protocolos y dosis · Aplicación de inyectables · Historial del paciente.
// No escribe en tablas de otros módulos: la salida de stock la pide a Inventario (API de integración) y el registro de
// accesos al expediente a Núcleo común (Bitácora de acceso), dentro de su propia transacción.
const express = require('express');
const { q, uno, transaccion, ErrorNegocio, hoy, ahora } = require('../../bd');
const { permiso } = require('../../auth');
const { r, req1, limpiar } = require('../../util');
const integracion = require('../inventario/integracion');
const { registrarAcceso } = require('../nucleo/bitacora');

const api = express.Router();
const CON = permiso('nutriologos.consulta_y_mediciones');
const EXP = permiso('nutriologos.expediente_clinico');
const PRO = permiso('nutriologos.protocolos_y_dosis');
const APL = permiso('nutriologos.aplicacion_de_inyectables');
const HIS = permiso('nutriologos.historial_del_paciente');

const bitacora = (c, req, id_paciente, accion) => registrarAcceso(c, req.usuario, id_paciente, accion);

// ---- 2.1 Citas del día
// Citas del día: usa Recepción · Agenda de citas (solo lectura); de aquí se abre la consulta.
api.get('/citas-del-dia', CON, r(async (req) => {
  const fecha = req.query.fecha || hoy();
  const filtro = req.usuario.rol === 'nutriologo' ? 'c.id_usuario = ?' : 'c.id_sucursal = ?';
  const val = req.usuario.rol === 'nutriologo' ? req.usuario.id_usuario : Number(req.query.id_sucursal || 1);
  return q(`SELECT c.id_cita, c.hora, c.estado, c.id_paciente, p.folio, p.nombre, p.apellido_paterno, p.apellido_materno, v.tipo_paciente,
                   co.id_consulta, co.estado AS estado_consulta, u.nombre_completo AS nutriologo,
                   NOT EXISTS (SELECT 1 FROM consulta co3 JOIN cita c3 ON c3.id_cita = co3.id_cita
                                WHERE c3.id_paciente = c.id_paciente AND (c3.fecha < c.fecha OR (c3.fecha = c.fecha AND c3.hora < c.hora))) AS primera
              FROM cita c JOIN paciente p ON p.id_paciente = c.id_paciente JOIN v_tipo_paciente v ON v.id_paciente = p.id_paciente
              JOIN usuario u ON u.id_usuario = c.id_usuario LEFT JOIN consulta co ON co.id_cita = c.id_cita
             WHERE ${filtro} AND c.fecha = ? AND c.estado <> 'cancelada' ORDER BY c.hora`, [val, fecha]);
}));

api.post('/consultas', CON, r(async (req) => {
  req1(req.body, 'id_cita');
  return transaccion('Abrir consulta', req.usuario, async (c) => {
    const ci = await c.uno('SELECT c.*, co.id_consulta FROM cita c LEFT JOIN consulta co ON co.id_cita = c.id_cita WHERE c.id_cita = ? FOR UPDATE', [req.body.id_cita]);
    if (!ci) throw new ErrorNegocio('Cita inexistente.', 404);
    if (ci.id_consulta) return { id_consulta: ci.id_consulta };
    if (req.usuario.rol === 'nutriologo' && ci.id_usuario !== req.usuario.id_usuario) throw new ErrorNegocio('La cita es de otro nutriólogo.', 403);
    if (!['pendiente', 'confirmada'].includes(ci.estado)) throw new ErrorNegocio('La cita está cancelada o marcada como no asistida.');
    if (ci.fecha !== hoy()) throw new ErrorNegocio('Solo se abre la consulta el día de la cita.');
    // el estado de la cita es de Recepción: al tener consulta, la agenda la muestra como atendida
    const id_consulta = await c.insertar('consulta', { id_cita: ci.id_cita, fecha_hora: ahora(), estado: 'abierta', notas: req.body.notas || null });
    await bitacora(c, req, ci.id_paciente, 'consulta');
    return { id_consulta };
  });
}));

async function expediente(c, id_paciente) {
  return {
    paciente: await c.uno(`SELECT p.id_paciente, p.folio, p.nombre, p.apellido_paterno, p.apellido_materno, p.fecha_nacimiento, p.sexo, p.tipo_sangre, p.telefono,
                                  v.edad, v.tipo_paciente FROM paciente p JOIN v_tipo_paciente v ON v.id_paciente = p.id_paciente WHERE p.id_paciente = ?`, [id_paciente]),
    alergias: await c.q(`SELECT a.id_alergia, a.nombre, a.tipo, pa.observacion FROM paciente_alergia pa JOIN alergia a ON a.id_alergia = pa.id_alergia WHERE pa.id_paciente = ? ORDER BY a.nombre`, [id_paciente]),
    padecimientos: await c.q(`SELECT d.id_padecimiento, d.nombre, pp.fecha_diagnostico FROM paciente_padecimiento pp JOIN padecimiento d ON d.id_padecimiento = pp.id_padecimiento WHERE pp.id_paciente = ? ORDER BY d.nombre`, [id_paciente]),
    protocolo: await c.uno(`SELECT pr.id_protocolo, pr.fecha_inicio, e.id_equivalencia, e.dosis_mg, e.unidades_consumidas, pr2.id_producto, pr2.nombre AS producto, pr2.unidad_base,
                                   (SELECT COUNT(*) FROM aplicacion_inyectable a WHERE a.id_protocolo = pr.id_protocolo) AS aplicaciones
                              FROM protocolo pr JOIN equivalencia_dosis e ON e.id_equivalencia = pr.id_equivalencia JOIN producto pr2 ON pr2.id_producto = e.id_producto
                             WHERE pr.id_paciente = ? AND pr.estado = 'activo' ORDER BY pr.id_protocolo DESC LIMIT 1`, [id_paciente]),
  };
}
async function conConsumibles(c, exp) {
  if (exp.protocolo) {
    exp.protocolo.consumibles = await c.q('SELECT x.id_insumo, x.cantidad, p.nombre FROM consumible x JOIN producto p ON p.id_producto = x.id_insumo WHERE x.id_medicamento = ? ORDER BY p.nombre', [exp.protocolo.id_producto]);
  }
  return exp;
}

// La consulta completa (2.1 a 2.4). Abrirla queda en la bitácora de acceso al expediente.
api.get('/consultas/:id', CON, r(async (req) => transaccion('Consultar expediente clínico', req.usuario, async (c) => {
  const co = await c.uno(`SELECT co.*, c.id_paciente, c.id_sucursal, c.hora, c.fecha, c.id_usuario FROM consulta co JOIN cita c ON c.id_cita = co.id_cita WHERE co.id_consulta = ?`, [req.params.id]);
  if (!co) throw new ErrorNegocio('Consulta inexistente.', 404);
  const medicion = await c.uno(`SELECT m.*, ${IMC('m')} AS imc FROM medicion m WHERE m.id_consulta = ?`, [co.id_consulta]);
  const anterior = await c.uno(`SELECT m.*, ${IMC('m')} AS imc, co2.fecha_hora FROM medicion m JOIN consulta co2 ON co2.id_consulta = m.id_consulta JOIN cita c2 ON c2.id_cita = co2.id_cita
                                 WHERE c2.id_paciente = ? AND co2.id_consulta <> ? AND co2.fecha_hora < ? ORDER BY co2.fecha_hora DESC LIMIT 1`, [co.id_paciente, co.id_consulta, co.fecha_hora]);
  const aplicacion = await c.uno(`SELECT a.*, p.nombre AS producto FROM aplicacion_inyectable a JOIN protocolo pr ON pr.id_protocolo = a.id_protocolo
                                   JOIN equivalencia_dosis e ON e.id_equivalencia = pr.id_equivalencia JOIN producto p ON p.id_producto = e.id_producto WHERE a.id_consulta = ?`, [co.id_consulta]);
  await bitacora(c, req, co.id_paciente, 'consulta');
  return { consulta: co, medicion, anterior, aplicacion, ...(await conConsumibles(c, await expediente(c, co.id_paciente))) };
})));

// Mediciones de la consulta. Peso y % de músculo salen de la báscula de bioimpedancia; el IMC no se guarda: se calcula.
const RANGOS = {
  peso_kg: [20, 350, 'Peso (kg)'], estatura_cm: [50, 250, 'Estatura (cm)'], porcentaje_grasa: [0, 100, '% de grasa'],
  porcentaje_musculo: [0, 100, '% de músculo'], grasa_visceral: [1, 59, 'Grasa visceral'],
};
const IMC = (m) => `ROUND(${m}.peso_kg * 10000.0 / (${m}.estatura_cm * ${m}.estatura_cm), 1)`;
api.put('/consultas/:id', CON, r(async (req) => {
  const d = limpiar(req.body, ['notas', ...Object.keys(RANGOS)]);
  for (const [k, [min, max, nombre]] of Object.entries(RANGOS)) {
    if (d[k] === undefined || d[k] === null || d[k] === '') continue;
    const n = Number(d[k]);
    if (!Number.isFinite(n) || n < min || n > max) throw new ErrorNegocio(`${nombre}: escribe un valor entre ${min} y ${max}.`);
  }
  return transaccion('Registrar mediciones y notas', req.usuario, async (c) => {
    const co = await c.uno('SELECT co.estado, c.id_paciente FROM consulta co JOIN cita c ON c.id_cita = co.id_cita WHERE co.id_consulta = ? FOR UPDATE', [req.params.id]);
    if (!co) throw new ErrorNegocio('Consulta inexistente.', 404);
    if (co.estado !== 'abierta') throw new ErrorNegocio('La consulta está cerrada: ya no se corrige.', 409);
    if ('notas' in d) await c.q('UPDATE consulta SET notas = ? WHERE id_consulta = ?', [d.notas, req.params.id]);
    const med = Object.keys(RANGOS).filter((k) => k in d);
    if (med.length) {
      const m = await c.uno('SELECT id_medicion FROM medicion WHERE id_consulta = ?', [req.params.id]);
      if (m) await c.q(`UPDATE medicion SET ${med.map((k) => k + ' = ?').join(', ')} WHERE id_medicion = ?`, [...med.map((k) => d[k]), m.id_medicion]);
      else await c.insertar('medicion', { id_consulta: req.params.id, ...Object.fromEntries(med.map((k) => [k, d[k]])) });
    }
    await bitacora(c, req, co.id_paciente, 'edicion');
    return { ok: true };
  });
}));
api.post('/consultas/:id/cerrar', CON, r(async (req) => transaccion('Cerrar consulta', req.usuario, async (c) => {
  const co = await c.uno('SELECT estado FROM consulta WHERE id_consulta = ? FOR UPDATE', [req.params.id]);
  if (!co || co.estado !== 'abierta') throw new ErrorNegocio('La consulta no está abierta.');
  await c.q(`UPDATE consulta SET estado = 'cerrada' WHERE id_consulta = ?`, [req.params.id]);
  return { ok: true };
})));

// ---- 2.2 Expediente clínico
api.get('/expedientes/:id', EXP, r(async (req) => transaccion('Consultar expediente clínico', req.usuario, async (c) => {
  await bitacora(c, req, req.params.id, 'consulta');
  return conConsumibles(c, await expediente(c, req.params.id));
})));
function editarExpediente(nombre, fn) {
  return r(async (req) => transaccion(nombre, req.usuario, async (c) => {
    await fn(c, req, req.params.id);
    await bitacora(c, req, req.params.id, 'edicion');
    return { ok: true };
  }));
}
// Si la alergia no está en el catálogo, se agrega desde aquí (en la misma transacción).
api.post('/expedientes/:id/alergias', EXP, editarExpediente('Agregar alergia al paciente', async (c, req, id) => {
  let ida = req.body.id_alergia;
  if (!ida) { req1(req.body, 'nombre', 'tipo'); ida = await c.insertar('alergia', { nombre: String(req.body.nombre).trim(), tipo: String(req.body.tipo).trim() }); }
  return c.insertar('paciente_alergia', { id_paciente: id, id_alergia: ida, observacion: req.body.observacion || null });
}));
api.put('/expedientes/:id/alergias/:a', EXP, editarExpediente('Modificar alergia del paciente', (c, req, id) =>
  c.q('UPDATE paciente_alergia SET observacion = ? WHERE id_paciente = ? AND id_alergia = ?', [req.body.observacion || null, id, req.params.a])));
api.delete('/expedientes/:id/alergias/:a', EXP, editarExpediente('Quitar alergia del paciente', (c, req, id) =>
  c.q('DELETE FROM paciente_alergia WHERE id_paciente = ? AND id_alergia = ?', [id, req.params.a])));
api.post('/expedientes/:id/padecimientos', EXP, editarExpediente('Agregar padecimiento al paciente', async (c, req, id) => {
  let idp = req.body.id_padecimiento;
  if (!idp) { req1(req.body, 'nombre'); idp = await c.insertar('padecimiento', { nombre: String(req.body.nombre).trim() }); }
  return c.insertar('paciente_padecimiento', { id_paciente: id, id_padecimiento: idp, fecha_diagnostico: req.body.fecha_diagnostico || null });
}));
api.put('/expedientes/:id/padecimientos/:p', EXP, editarExpediente('Modificar padecimiento del paciente', (c, req, id) =>
  c.q('UPDATE paciente_padecimiento SET fecha_diagnostico = ? WHERE id_paciente = ? AND id_padecimiento = ?', [req.body.fecha_diagnostico || null, id, req.params.p])));
api.delete('/expedientes/:id/padecimientos/:p', EXP, editarExpediente('Quitar padecimiento del paciente', (c, req, id) =>
  c.q('DELETE FROM paciente_padecimiento WHERE id_paciente = ? AND id_padecimiento = ?', [id, req.params.p])));
api.put('/expedientes/:id/sangre', EXP, editarExpediente('Modificar tipo de sangre', (c, req, id) =>
  c.q('UPDATE paciente SET tipo_sangre = ? WHERE id_paciente = ?', [req.body.tipo_sangre || null, id])));

// Catálogos de alergias y padecimientos: una entrada sin pacientes se borra; si alguno la tiene, se da de baja.
for (const [ruta, tabla, rel, campos, nom] of [
  ['alergias', 'alergia', 'paciente_alergia', ['nombre', 'tipo'], 'alergia'],
  ['padecimientos', 'padecimiento', 'paciente_padecimiento', ['nombre'], 'padecimiento'],
]) {
  const id = 'id_' + tabla;
  api.get('/' + ruta, permiso('nutriologos.expediente_clinico'), r(async (req) =>
    {
      const w = []; const v = [];
      if (req.query.texto) { w.push('t.nombre LIKE ?'); v.push(`%${req.query.texto}%`); }
      if (req.query.tipo && tabla === 'alergia') { w.push('t.tipo LIKE ?'); v.push(`%${req.query.tipo}%`); }
      if (req.query.activo === '1' || req.query.activo === '0') { w.push('t.activo = ?'); v.push(Number(req.query.activo)); }
      return q(`SELECT t.*, (SELECT COUNT(*) FROM ${rel} x WHERE x.${id} = t.${id}) AS pacientes FROM ${tabla} t ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY t.nombre`, v);
    }));
  api.post('/' + ruta, EXP, r(async (req) => {
    const d = limpiar(req.body, campos); req1(d, ...campos);
    return transaccion(`Dar de alta ${nom}`, req.usuario, async (c) => ({ [id]: await c.insertar(tabla, d) }));
  }));
  api.put(`/${ruta}/:id`, EXP, r(async (req) => {
    const d = limpiar(req.body, campos); req1(d, ...campos);
    return transaccion(`Modificar ${nom}`, req.usuario, async (c) => {
      await c.q(`UPDATE ${tabla} SET ${campos.map((k) => k + ' = ?').join(', ')} WHERE ${id} = ?`, [...campos.map((k) => d[k]), req.params.id]);
      return { ok: true };
    });
  }));
  api.post(`/${ruta}/:id/baja`, EXP, r(async (req) => transaccion(`Dar de baja o reactivar ${nom}`, req.usuario, async (c) => {
    const usada = await c.uno(`SELECT 1 AS si FROM ${rel} WHERE ${id} = ? LIMIT 1`, [req.params.id]);
    const t = await c.uno(`SELECT activo FROM ${tabla} WHERE ${id} = ? FOR UPDATE`, [req.params.id]);
    if (!usada && t.activo) { await c.q(`DELETE FROM ${tabla} WHERE ${id} = ?`, [req.params.id]); return { borrada: true }; }
    await c.q(`UPDATE ${tabla} SET activo = 1 - activo WHERE ${id} = ?`, [req.params.id]);
    return { borrada: false };
  })));
}

// ---- 2.3 Equivalencias y protocolos
// Consultar equivalencias: medicamento y activa (filtros).
api.get('/equivalencias', permiso('nutriologos.protocolos_y_dosis', 'nutriologos.aplicacion_de_inyectables'), r(async (req) => {
  const w = []; const v = [];
  if (req.query.id_producto) { w.push('e.id_producto = ?'); v.push(req.query.id_producto); }
  if (req.query.activa === '1' || req.query.activa === '0') { w.push('e.activa = ?'); v.push(Number(req.query.activa)); }
  return q(`SELECT e.*, p.nombre AS producto, p.unidad_base, (SELECT COUNT(*) FROM protocolo x WHERE x.id_equivalencia = e.id_equivalencia) AS protocolos
              FROM equivalencia_dosis e JOIN producto p ON p.id_producto = e.id_producto ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY p.nombre, e.dosis_mg`, v);
}));
api.post('/equivalencias', PRO, r(async (req) => {
  const d = limpiar(req.body, ['id_producto', 'dosis_mg', 'unidades_consumidas']); req1(d, 'id_producto', 'dosis_mg', 'unidades_consumidas');
  return transaccion('Dar de alta equivalencia', req.usuario, async (c) => ({ id_equivalencia: await c.insertar('equivalencia_dosis', { ...d, tipo_producto: 'medicamento' }) }));
}));
api.put('/equivalencias/:id', PRO, r(async (req) => {
  const d = limpiar(req.body, ['dosis_mg', 'unidades_consumidas']); req1(d, 'dosis_mg', 'unidades_consumidas');
  return transaccion('Modificar equivalencia', req.usuario, async (c) => {
    const usada = await c.uno('SELECT 1 AS si FROM protocolo WHERE id_equivalencia = ? LIMIT 1', [req.params.id]);
    if (usada) throw new ErrorNegocio('Un protocolo ya usa esta equivalencia: dala de baja y crea una nueva.', 409);
    await c.q('UPDATE equivalencia_dosis SET dosis_mg = ?, unidades_consumidas = ? WHERE id_equivalencia = ?', [d.dosis_mg, d.unidades_consumidas, req.params.id]);
    return { ok: true };
  });
}));
api.post('/equivalencias/:id/activa', PRO, r(async (req) => transaccion('Dar de baja o reactivar equivalencia', req.usuario, async (c) => {
  await c.q('UPDATE equivalencia_dosis SET activa = 1 - activa WHERE id_equivalencia = ?', [req.params.id]);
  return { ok: true };
})));

api.post('/protocolos', PRO, r(async (req) => {
  req1(req.body, 'id_paciente', 'id_equivalencia');
  return transaccion('Asignar protocolo', req.usuario, async (c) => {
    await c.uno('SELECT id_paciente FROM paciente WHERE id_paciente = ? FOR UPDATE', [req.body.id_paciente]);
    const vig = await c.uno(`SELECT id_protocolo FROM protocolo WHERE id_paciente = ? AND estado = 'activo'`, [req.body.id_paciente]);
    if (vig) throw new ErrorNegocio('El paciente ya tiene un protocolo vigente: sube la dosis o finalízalo.', 409);
    const e = await c.uno('SELECT activa FROM equivalencia_dosis WHERE id_equivalencia = ?', [req.body.id_equivalencia]);
    if (!e || !e.activa) throw new ErrorNegocio('La equivalencia está dada de baja.');
    return { id_protocolo: await c.insertar('protocolo', { id_paciente: req.body.id_paciente, id_usuario: req.usuario.id_usuario, id_equivalencia: req.body.id_equivalencia, fecha_inicio: hoy(), estado: 'activo' }) };
  });
}));
api.post('/protocolos/:id/subir', PRO, r(async (req) => {
  req1(req.body, 'id_equivalencia');
  return transaccion('Subir dosis (nuevo protocolo)', req.usuario, async (c) => {
    const p = await c.uno(`SELECT * FROM protocolo WHERE id_protocolo = ? FOR UPDATE`, [req.params.id]);
    if (!p || p.estado !== 'activo') throw new ErrorNegocio('El protocolo no está vigente.');
    const e = await c.uno('SELECT activa FROM equivalencia_dosis WHERE id_equivalencia = ?', [req.body.id_equivalencia]);
    if (!e || !e.activa) throw new ErrorNegocio('La equivalencia está dada de baja.');
    await c.q(`UPDATE protocolo SET estado = 'finalizado' WHERE id_protocolo = ?`, [p.id_protocolo]);
    return { id_protocolo: await c.insertar('protocolo', { id_paciente: p.id_paciente, id_usuario: req.usuario.id_usuario, id_equivalencia: req.body.id_equivalencia, fecha_inicio: hoy(), estado: 'activo' }) };
  });
}));
api.post('/protocolos/:id/finalizar', PRO, r(async (req) => transaccion('Finalizar protocolo', req.usuario, async (c) => {
  const p = await c.uno(`SELECT estado FROM protocolo WHERE id_protocolo = ? FOR UPDATE`, [req.params.id]);
  if (!p || p.estado !== 'activo') throw new ErrorNegocio('El protocolo no está vigente.');
  await c.q(`UPDATE protocolo SET estado = 'finalizado' WHERE id_protocolo = ?`, [req.params.id]);
  return { ok: true };
})));

// ---- 2.4 Aplicación de inyectables: la operación transaccional central del sistema.
// En una sola transacción: bloquea la consulta y las existencias, calcula las unidades con la equivalencia,
// reparte el medicamento por lote (FEFO), agrega los consumibles, registra la salida y la aplicación,
// descuenta el stock y avisa si algún producto llega a su mínimo. Si cualquier paso falla, no queda nada.
api.post('/aplicaciones', APL, r(async (req) => {
  req1(req.body, 'id_consulta');
  return transaccion('Aplicar dosis', req.usuario, async (c) => {
    const co = await c.uno(`SELECT co.id_consulta, co.estado, c.id_paciente, c.id_sucursal FROM consulta co JOIN cita c ON c.id_cita = co.id_cita
                             WHERE co.id_consulta = ? FOR UPDATE`, [req.body.id_consulta]);
    if (!co) throw new ErrorNegocio('Consulta inexistente.', 404);
    if (co.estado !== 'abierta') throw new ErrorNegocio('La consulta está cerrada.');
    if (await c.uno('SELECT 1 AS si FROM aplicacion_inyectable WHERE id_consulta = ?', [co.id_consulta])) throw new ErrorNegocio('En esta consulta ya se aplicó la dosis.', 409);
    const pr = await c.uno(`SELECT pr.id_protocolo, e.dosis_mg, e.unidades_consumidas, e.id_producto, p.nombre FROM protocolo pr
                             JOIN equivalencia_dosis e ON e.id_equivalencia = pr.id_equivalencia JOIN producto p ON p.id_producto = e.id_producto
                            WHERE pr.id_paciente = ? AND pr.estado = 'activo' LIMIT 1`, [co.id_paciente]);
    if (!pr) throw new ErrorNegocio('El paciente no tiene protocolo vigente.');
    const cuando = ahora();
    // Salida a Inventario + Descuento de consumibles (los hace el sistema): Inventario registra la salida en esta misma transacción
    const salida = await integracion.salidaPorAplicacion(c, { id_sucursal: co.id_sucursal, id_medicamento: pr.id_producto, unidades: pr.unidades_consumidas, usuario: req.usuario, cuando });
    const id_movimiento = salida.id_movimiento;
    const id_aplicacion = await c.insertar('aplicacion_inyectable', { id_consulta: co.id_consulta, id_protocolo: pr.id_protocolo, id_movimiento, motivo_salida: 'aplicacion', dosis_aplicada_mg: pr.dosis_mg, fecha_hora: cuando });
    await bitacora(c, req, co.id_paciente, 'edicion');
    return { id_aplicacion, id_movimiento, unidades_descontadas: salida.unidades_descontadas, insumos: salida.insumos, descontado: salida.renglones, stock: salida.stock };
  });
}));

// ---- 2.4 / 2.5 Consultar aplicaciones e historial del paciente
api.get('/aplicaciones', APL, r(async (req) => {
  const w = []; const v = [];
  if (req.query.fecha) { w.push('a.fecha_hora BETWEEN ? AND ?'); v.push(req.query.fecha + ' 00:00:00', req.query.fecha + ' 23:59:59'); }
  if (req.query.id_paciente) { w.push('pr.id_paciente = ?'); v.push(req.query.id_paciente); }
  if (req.usuario.rol === 'nutriologo' && req.usuario.id_sucursal) { w.push('ci.id_sucursal = ?'); v.push(req.usuario.id_sucursal); }
  return q(`SELECT a.id_aplicacion, a.fecha_hora, a.dosis_aplicada_mg, p.nombre AS producto, pr.id_paciente, pa.nombre, pa.apellido_paterno, a.id_movimiento,
                   un.nombre_completo AS nutriologo,
                   (SELECT GROUP_CONCAT(l.codigo) FROM detalle_movimiento d JOIN lote l ON l.id_lote = d.id_lote WHERE d.id_movimiento = a.id_movimiento AND d.id_producto = p.id_producto) AS lote,
                   (SELECT SUM(d.cantidad) FROM detalle_movimiento d WHERE d.id_movimiento = a.id_movimiento AND d.id_producto = p.id_producto) AS unidades
              FROM aplicacion_inyectable a JOIN protocolo pr ON pr.id_protocolo = a.id_protocolo JOIN paciente pa ON pa.id_paciente = pr.id_paciente
              JOIN equivalencia_dosis e ON e.id_equivalencia = pr.id_equivalencia JOIN producto p ON p.id_producto = e.id_producto
              JOIN consulta co ON co.id_consulta = a.id_consulta JOIN cita ci ON ci.id_cita = co.id_cita JOIN usuario un ON un.id_usuario = ci.id_usuario
             ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY a.fecha_hora DESC LIMIT 150`, v);
}));
// Consultar protocolo vigente: dosis y unidades por aplicación (derivadas de la equivalencia) y la última aplicación.
api.get('/protocolos/vigente/:id_paciente', permiso('nutriologos.protocolos_y_dosis', 'nutriologos.aplicacion_de_inyectables'), r(async (req) => uno(
  `SELECT pr.id_protocolo, pr.id_paciente, pr.fecha_inicio, pr.estado, e.id_equivalencia, e.dosis_mg, e.unidades_consumidas, p.nombre AS producto, p.unidad_base,
          u.nombre_completo AS nutriologo, (SELECT MAX(a.fecha_hora) FROM aplicacion_inyectable a WHERE a.id_protocolo = pr.id_protocolo) AS ultima_aplicacion
     FROM protocolo pr JOIN equivalencia_dosis e ON e.id_equivalencia = pr.id_equivalencia JOIN producto p ON p.id_producto = e.id_producto
     JOIN usuario u ON u.id_usuario = pr.id_usuario WHERE pr.id_paciente = ? AND pr.estado = 'activo' ORDER BY pr.id_protocolo DESC LIMIT 1`, [req.params.id_paciente]).then((x) => x || { sin_protocolo: true })));
api.get('/historial/:id', HIS, r(async (req) => transaccion('Consultar historial del paciente', req.usuario, async (c) => {
  await bitacora(c, req, req.params.id, 'consulta');
  return {
    evolucion: await c.q(`SELECT co.fecha_hora, m.peso_kg, ${IMC('m')} AS imc, m.porcentaje_grasa, m.porcentaje_musculo, m.grasa_visceral, m.estatura_cm FROM medicion m JOIN consulta co ON co.id_consulta = m.id_consulta
                           JOIN cita c ON c.id_cita = co.id_cita WHERE c.id_paciente = ? ORDER BY co.fecha_hora`, [req.params.id]),
    protocolos: await c.q(`SELECT pr.id_protocolo, pr.fecha_inicio, pr.estado, e.dosis_mg, e.unidades_consumidas, p.nombre AS producto, p.unidad_base
                             FROM protocolo pr JOIN equivalencia_dosis e ON e.id_equivalencia = pr.id_equivalencia JOIN producto p ON p.id_producto = e.id_producto
                            WHERE pr.id_paciente = ? ORDER BY pr.fecha_inicio DESC, pr.id_protocolo DESC`, [req.params.id]),
    aplicaciones: await c.q(`SELECT a.fecha_hora, a.dosis_aplicada_mg, p.nombre AS producto FROM aplicacion_inyectable a JOIN protocolo pr ON pr.id_protocolo = a.id_protocolo
                              JOIN equivalencia_dosis e ON e.id_equivalencia = pr.id_equivalencia JOIN producto p ON p.id_producto = e.id_producto
                             WHERE pr.id_paciente = ? ORDER BY a.fecha_hora DESC`, [req.params.id]),
  };
})));

module.exports = { api };
