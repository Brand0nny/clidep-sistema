// MÓDULO INVENTARIO · bloque INVENTARIO
// Submódulos: Existencias y alertas (6.0 · 4.0) · Lotes y caducidad (4.0) · Movimientos (4.0) · Conteo semanal (5.0) ·
// Ajustes y aprobación (4.0 · 5.0). Único dueño del stock: lo cambia siempre con un movimiento, dentro de una transacción.
// El conteo lo captura la App móvil (bloque Nutriólogo) con estas mismas rutas y sus permisos app.*.
const express = require('express');
const { q, uno, transaccion, ErrorNegocio, hoy, ahora, sumarDias } = require('../../bd');
const { permiso } = require('../../auth');
const { r, req1, limpiar, entero, sucursalDe } = require('../../util');
const S = require('./stock');
const avisos = require('../nucleo/avisos');

const api = express.Router();
const P = (...k) => permiso(...k);

// =====================================================================  Existencias y alertas
const SEMAFORO = `CASE WHEN e.stock_minimo = 0 THEN 'sin nivel' WHEN e.stock_actual <= e.punto_critico THEN 'critico'
                       WHEN e.stock_actual <= e.stock_minimo THEN 'bajo' ELSE 'normal' END`;
api.get('/existencias', P('inventario.existencias_y_alertas'), r(async (req) => {
  const suc = sucursalDe(req, req.query.id_sucursal);
  const w = []; const v = [];
  if (suc) { w.push('e.id_sucursal = ?'); v.push(suc); }
  if (req.query.tipo) { w.push('p.tipo_producto = ?'); v.push(req.query.tipo); }
  if (req.query.texto) { w.push('p.nombre LIKE ?'); v.push(`%${req.query.texto}%`); }
  const filas = await q(`SELECT e.*, p.nombre AS producto, p.tipo_producto, p.unidad_base, p.activo, s.nombre AS sucursal, ${SEMAFORO} AS semaforo
                           FROM existencia e JOIN producto p ON p.id_producto = e.id_producto JOIN sucursal s ON s.id_sucursal = e.id_sucursal
                          ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY s.id_sucursal, p.tipo_producto, p.nombre`, v);
  return req.query.alerta ? filas.filter((f) => f.semaforo === 'critico' || f.semaforo === 'bajo') : filas;
}));
api.get('/existencias/faltantes', P('inventario.existencias_y_alertas'), r(async (req) => q(
  `SELECT p.id_producto, p.nombre FROM producto p WHERE p.activo = 1 AND NOT EXISTS
     (SELECT 1 FROM existencia e WHERE e.id_producto = p.id_producto AND e.id_sucursal = ?) ORDER BY p.nombre`, [req.query.id_sucursal])));
const NIVELES = ['stock_oficial', 'stock_minimo', 'punto_critico', 'stock_maximo', 'punto_reorden'];
function niveles(body) {
  const d = limpiar(body, NIVELES);
  for (const k of NIVELES) if (d[k] !== null && d[k] !== undefined) d[k] = entero(d[k], k.replace(/_/g, ' '), { min: 0 });
  for (const k of ['stock_oficial', 'stock_minimo', 'punto_critico']) if (d[k] === null || d[k] === undefined) d[k] = 0;
  if (d.punto_critico > d.stock_minimo) throw new ErrorNegocio('El punto crítico no puede ser mayor que el mínimo.');
  return d;
}
api.post('/existencias', P('inventario.existencias_y_alertas'), r(async (req) => {
  req1(req.body, 'id_sucursal', 'id_producto');
  const d = niveles(req.body);
  return transaccion('Dar de alta producto en la sucursal', req.usuario, async (c) => {
    await c.insertar('existencia', { id_sucursal: req.body.id_sucursal, id_producto: req.body.id_producto, stock_actual: 0, ...d });
    return { ok: true };
  });
}));
api.put('/existencias/:s/:p', P('inventario.existencias_y_alertas'), r(async (req) => {
  if (req.usuario.rol === 'nutriologo') throw new ErrorNegocio('Los niveles los fija la coordinadora.', 403);
  const d = niveles(req.body);
  return transaccion('Modificar stock oficial y niveles', req.usuario, async (c) => {
    await c.uno('SELECT stock_actual FROM existencia WHERE id_sucursal = ? AND id_producto = ? FOR UPDATE', [req.params.s, req.params.p]);
    await c.q(`UPDATE existencia SET ${NIVELES.map((k) => k + ' = ?').join(', ')} WHERE id_sucursal = ? AND id_producto = ?`, [...NIVELES.map((k) => d[k] ?? null), req.params.s, req.params.p]);
    return { ok: true };
  });
}));
api.delete('/existencias/:s/:p', P('inventario.existencias_y_alertas'), r(async (req) => transaccion('Dar de baja producto de la sucursal', req.usuario, async (c) => {
  if (req.usuario.rol === 'nutriologo') throw new ErrorNegocio('Solo la coordinadora da de baja productos de la sucursal.', 403);
  const e = await c.uno('SELECT stock_actual FROM existencia WHERE id_sucursal = ? AND id_producto = ? FOR UPDATE', [req.params.s, req.params.p]);
  if (!e) throw new ErrorNegocio('No existe.', 404);
  if (Number(e.stock_actual) !== 0) throw new ErrorNegocio('Solo se da de baja de la sucursal un producto con existencia cero.', 409);
  await c.q('DELETE FROM existencia WHERE id_sucursal = ? AND id_producto = ?', [req.params.s, req.params.p]);
  return { ok: true };
})));

// =====================================================================  Lotes y caducidad
async function paramDias() {
  const ps = await q(`SELECT clave, valor FROM parametro WHERE clave IN ('dias_por_vencer','dias_caducidad_critica')`);
  const m = Object.fromEntries(ps.map((x) => [x.clave, Number(x.valor)]));
  return { porVencer: m.dias_por_vencer || 60, critica: m.dias_caducidad_critica || 30 };
}
function estadoLote(l, d, saldo) {
  if (saldo !== null && saldo <= 0) return 'agotado';
  if (!l.fecha_caducidad) return 'vigente';
  const h = hoy();
  if (l.fecha_caducidad < h) return 'vencido';
  if (l.fecha_caducidad <= sumarDias(h, d.critica)) return 'crítico';
  if (l.fecha_caducidad <= sumarDias(h, d.porVencer)) return 'por vencer';
  return 'vigente';
}
api.get('/lotes', P('inventario.lotes_y_caducidad'), r(async (req) => {
  const suc = sucursalDe(req, req.query.id_sucursal);
  const d = await paramDias();
  const lotes = await q(`SELECT l.*, p.nombre AS producto, p.unidad_base FROM lote l JOIN producto p ON p.id_producto = l.id_producto
                          ${req.query.id_producto ? 'WHERE l.id_producto = ?' : ''} ORDER BY p.nombre, l.fecha_caducidad`, req.query.id_producto ? [req.query.id_producto] : []);
  const saldos = await q(`SELECT id_lote, id_sucursal, stock FROM v_stock_por_lote WHERE id_lote IS NOT NULL ${suc ? 'AND id_sucursal = ?' : ''}`, suc ? [suc] : []);
  return lotes.map((l) => {
    const s = saldos.filter((x) => x.id_lote === l.id_lote).reduce((a, x) => a + Number(x.stock), 0);
    return { ...l, saldo: s, estado: estadoLote(l, d, s) };
  });
}));
api.get('/lotes/por-vencer', P('inventario.lotes_y_caducidad'), r(async (req) => {
  const suc = sucursalDe(req, req.query.id_sucursal);
  const d = await paramDias();
  const filas = await q(`SELECT l.id_lote, l.codigo, l.fecha_caducidad, p.nombre AS producto, v.id_sucursal, s.nombre AS sucursal, v.stock
                           FROM v_stock_por_lote v JOIN lote l ON l.id_lote = v.id_lote JOIN producto p ON p.id_producto = l.id_producto JOIN sucursal s ON s.id_sucursal = v.id_sucursal
                          WHERE v.stock > 0 AND l.fecha_caducidad IS NOT NULL AND l.fecha_caducidad <= ? ${suc ? 'AND v.id_sucursal = ?' : ''}
                          ORDER BY l.fecha_caducidad`, suc ? [sumarDias(hoy(), d.porVencer), suc] : [sumarDias(hoy(), d.porVencer)]);
  return filas.map((l) => ({ ...l, estado: estadoLote(l, d, null) }));
}));
async function exigirCaducidad(c, id_producto, fecha) {
  const p = await c.uno('SELECT tipo_producto FROM producto WHERE id_producto = ?', [id_producto]);
  if (p && p.tipo_producto === 'medicamento' && !fecha) throw new ErrorNegocio('Los lotes de medicamento requieren fecha de caducidad.');
}
api.post('/lotes', P('inventario.lotes_y_caducidad'), r(async (req) => {
  const d = limpiar(req.body, ['id_producto', 'codigo', 'fecha_caducidad']); req1(d, 'id_producto', 'codigo');
  return transaccion('Dar de alta lote', req.usuario, async (c) => {
    await exigirCaducidad(c, d.id_producto, d.fecha_caducidad);
    return { id_lote: await c.insertar('lote', d) };
  });
}));
api.put('/lotes/:id', P('inventario.lotes_y_caducidad'), r(async (req) => {
  const d = limpiar(req.body, ['codigo', 'fecha_caducidad']); req1(d, 'codigo');
  return transaccion('Modificar código o caducidad del lote', req.usuario, async (c) => {
    const l = await c.uno('SELECT id_producto FROM lote WHERE id_lote = ? FOR UPDATE', [req.params.id]);
    await exigirCaducidad(c, l.id_producto, d.fecha_caducidad);
    await c.q('UPDATE lote SET codigo = ?, fecha_caducidad = ? WHERE id_lote = ?', [d.codigo, d.fecha_caducidad, req.params.id]);
    return { ok: true };
  });
}));

// =====================================================================  Movimientos (4.0)
const MOV = `SELECT m.id_movimiento, m.tipo, m.fecha_hora, m.id_sucursal, s.nombre AS sucursal, u.nombre_completo AS usuario,
       d.renglon, d.id_producto, p.nombre AS producto, p.unidad_base, d.id_lote, l.codigo AS lote, d.cantidad,
       COALESCE(sa.motivo, a.causa, CASE WHEN m.tipo = 'entrada' THEN 'recepcion' END) AS motivo,
       a.estado AS estado_ajuste, a.motivo AS motivo_ajuste, sa.id_paciente, en.id_recepcion, a.id_conteo,
       CASE WHEN m.tipo = 'salida' THEN -d.cantidad WHEN m.tipo = 'ajuste' AND a.estado <> 'aprobado' THEN 0 ELSE d.cantidad END AS efecto
  FROM movimiento m JOIN detalle_movimiento d ON d.id_movimiento = m.id_movimiento
  JOIN producto p ON p.id_producto = d.id_producto JOIN sucursal s ON s.id_sucursal = m.id_sucursal JOIN usuario u ON u.id_usuario = m.id_usuario
  LEFT JOIN lote l ON l.id_lote = d.id_lote LEFT JOIN salida sa ON sa.id_movimiento = m.id_movimiento
  LEFT JOIN ajuste a ON a.id_movimiento = m.id_movimiento LEFT JOIN entrada en ON en.id_movimiento = m.id_movimiento`;
function filtrosMov(req) {
  const w = []; const v = []; const f = req.query;
  const suc = sucursalDe(req, f.id_sucursal);
  if (suc) { w.push('m.id_sucursal = ?'); v.push(suc); }
  if (f.tipo) { w.push('m.tipo = ?'); v.push(f.tipo); }
  if (f.motivo === 'recepcion') w.push("m.tipo = 'entrada'");
  else if (f.motivo) { w.push('(sa.motivo = ? OR a.causa = ?)'); v.push(f.motivo, f.motivo); }
  if (f.id_producto) { w.push('d.id_producto = ?'); v.push(f.id_producto); }
  if (f.id_usuario) { w.push('m.id_usuario = ?'); v.push(f.id_usuario); }
  if (f.id_paciente) { w.push(`(sa.id_paciente = ? OR m.id_movimiento IN (SELECT ai.id_movimiento FROM aplicacion_inyectable ai JOIN protocolo pr ON pr.id_protocolo = ai.id_protocolo WHERE pr.id_paciente = ?))`); v.push(f.id_paciente, f.id_paciente); }
  if (f.desde) { w.push('m.fecha_hora >= ?'); v.push(f.desde + ' 00:00:00'); }
  if (f.hasta) { w.push('m.fecha_hora <= ?'); v.push(f.hasta + ' 23:59:59'); }
  return { w, v };
}
api.get('/movimientos', P('inventario.movimientos', 'inventario.reportes', 'inventario.api_de_integracion'), r(async (req) => {
  const { w, v } = filtrosMov(req);
  return q(`${MOV} ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY m.fecha_hora DESC, m.id_movimiento DESC, d.renglon LIMIT ${Math.min(Number(req.query.limite) || 400, 2000)}`, v);
}));

// Registrar salida por venta (4.2): lote que vence primero, stock bloqueado y descontado en la misma transacción.
api.post('/ventas', P('inventario.movimientos'), r(async (req) => {
  const suc = sucursalDe(req, req.body.id_sucursal);
  const items = (req.body.renglones || []).filter((x) => Number(x.cantidad) > 0);
  if (!suc) throw new ErrorNegocio('Falta la sucursal.');
  if (!items.length) throw new ErrorNegocio('Agrega al menos un producto con cantidad.');
  return transaccion('Registrar salida por venta', req.usuario, async (c) => {
    const ids = items.map((x) => Number(x.id_producto));
    const tipos = await c.q(`SELECT id_producto, nombre, tipo_producto FROM producto WHERE id_producto IN (${ids.map(() => '?').join(',')})`, ids);
    const malo = tipos.find((t) => !['suplemento_polvo', 'pastilla', 'shaker'].includes(t.tipo_producto));
    if (malo) throw new ErrorNegocio(`${malo.nombre} no se vende: solo suplementos, pastillas y shakers.`);
    const bloqueadas = await S.bloquear(c, suc, ids);
    const renglones = [];
    for (const x of items) renglones.push(...(await S.repartirFefo(c, suc, Number(x.id_producto), entero(x.cantidad, 'La cantidad', { min: 1 }), bloqueadas[x.id_producto].nombre)));
    const cuando = ahora();
    const id_movimiento = await S.crearMovimiento(c, 'salida', suc, req.usuario.id_usuario, cuando, renglones);
    await c.insertar('salida', { id_movimiento, tipo: 'salida', motivo: 'venta', id_paciente: req.body.id_paciente || null });
    await S.actualizarStock(c, suc, bloqueadas, renglones.map((x) => ({ id_producto: x.id_producto, delta: -x.cantidad })));
    await S.revisarAlertas(c, suc, bloqueadas, cuando);
    return { id_movimiento };
  });
}));

// Registrar merma o daño (4.5): queda como ajuste pendiente; el stock cambia solo cuando la coordinadora lo aprueba.
api.post('/mermas', P('inventario.movimientos'), r(async (req) => {
  const d = limpiar(req.body, ['id_producto', 'id_lote', 'cantidad', 'causa', 'motivo', 'id_sucursal']);
  req1(d, 'id_producto', 'cantidad', 'causa', 'motivo');
  if (!['merma', 'dano'].includes(d.causa)) throw new ErrorNegocio('La causa debe ser merma o daño.');
  const suc = sucursalDe(req, d.id_sucursal);
  const cant = entero(d.cantidad, 'La cantidad', { min: 1 });
  return transaccion('Registrar merma o daño', req.usuario, async (c) => {
    const b = await S.bloquear(c, suc, [d.id_producto]);
    if (Number(b[d.id_producto].stock_actual) < cant) throw new ErrorNegocio(`Solo hay ${b[d.id_producto].stock_actual} de ${b[d.id_producto].nombre}.`);
    let renglones;
    if (d.id_lote) {
      const saldo = (await S.lotesConSaldo(c, suc, d.id_producto)).find((l) => Number(l.id_lote) === Number(d.id_lote));
      if (!saldo || Number(saldo.stock) < cant) throw new ErrorNegocio('El lote no tiene esa cantidad en la sucursal.');
      renglones = [{ id_producto: Number(d.id_producto), id_lote: Number(d.id_lote), cantidad: cant }];
    } else {
      renglones = await S.repartirFefo(c, suc, Number(d.id_producto), cant, b[d.id_producto].nombre);
    }
    const cuando = ahora();
    const id_movimiento = await S.crearMovimiento(c, 'ajuste', suc, req.usuario.id_usuario, cuando, renglones.map((x) => ({ ...x, cantidad: -x.cantidad })));
    await c.insertar('ajuste', { id_movimiento, tipo: 'ajuste', causa: d.causa, estado: 'pendiente', id_conteo: null, id_producto: d.id_producto, motivo: d.motivo });
    const suNom = await S.NOMBRE_SUC(c, suc);
    await avisos.aCoordinadora(c, { motivo: 'Merma por aprobar', mensaje: `${suNom}: ${b[d.id_producto].nombre}, ${cant} (${d.motivo}).`, proceso: '4.0', fecha_hora: cuando });
    return { id_movimiento };
  });
}));

// =====================================================================  Ajustes y aprobación
const AJ = `SELECT a.id_movimiento, a.causa, a.estado, a.id_conteo, a.id_producto, a.motivo, a.fecha_aprobacion, p.nombre AS producto, p.unidad_base,
       m.fecha_hora, m.id_sucursal, s.nombre AS sucursal, u.nombre_completo AS registro, ua.nombre_completo AS aprobo,
       (SELECT SUM(d.cantidad) FROM detalle_movimiento d WHERE d.id_movimiento = a.id_movimiento) AS cantidad,
       e.stock_actual, dc.stock_sistema, dc.stock_fisico, cs.fecha_cierre,
       (SELECT f.url_archivo FROM foto_conteo f WHERE f.id_conteo = a.id_conteo AND f.id_producto = a.id_producto ORDER BY f.id_foto DESC LIMIT 1) AS foto
  FROM ajuste a JOIN movimiento m ON m.id_movimiento = a.id_movimiento JOIN producto p ON p.id_producto = a.id_producto
  LEFT JOIN detalle_conteo dc ON dc.id_conteo = a.id_conteo AND dc.id_producto = a.id_producto LEFT JOIN conteo_semanal cs ON cs.id_conteo = a.id_conteo
  JOIN sucursal s ON s.id_sucursal = m.id_sucursal JOIN usuario u ON u.id_usuario = m.id_usuario LEFT JOIN usuario ua ON ua.id_usuario = a.id_usuario_aprueba
  LEFT JOIN existencia e ON e.id_sucursal = m.id_sucursal AND e.id_producto = a.id_producto`;
api.get('/ajustes', P('inventario.ajustes_y_aprobacion'), r(async (req) => {
  const w = []; const v = [];
  if (req.query.estado) { w.push('a.estado = ?'); v.push(req.query.estado); }
  if (req.query.causa === 'conteo') w.push(`a.causa = 'conteo'`);
  if (req.query.causa === 'merma' || req.query.causa === 'dano') { w.push('a.causa = ?'); v.push(req.query.causa); }
  if (req.query.id_conteo) { w.push('a.id_conteo = ?'); v.push(req.query.id_conteo); }
  if (req.query.id_sucursal) { w.push('m.id_sucursal = ?'); v.push(req.query.id_sucursal); }
  return q(`${AJ} ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY m.fecha_hora DESC, a.id_movimiento DESC LIMIT 300`, v);
}));

// Aprueba un ajuste: comprueba saldos por lote, bloquea la existencia y aplica la diferencia.
async function aprobarAjuste(c, id, usuario, cuando) {
  const a = await c.uno(`SELECT a.estado, m.id_sucursal FROM ajuste a JOIN movimiento m ON m.id_movimiento = a.id_movimiento WHERE a.id_movimiento = ? FOR UPDATE`, [id]);
  if (!a) throw new ErrorNegocio('Ajuste inexistente.', 404);
  if (a.estado !== 'pendiente') throw new ErrorNegocio('El ajuste ya fue resuelto.', 409);
  const ren = await c.q('SELECT id_producto, id_lote, cantidad FROM detalle_movimiento WHERE id_movimiento = ?', [id]);
  const b = await S.bloquear(c, a.id_sucursal, ren.map((x) => x.id_producto));
  for (const x of ren.filter((y) => y.id_lote && y.cantidad < 0)) {
    const l = (await S.lotesConSaldo(c, a.id_sucursal, x.id_producto)).find((y) => y.id_lote === x.id_lote);
    if (!l || Number(l.stock) < -x.cantidad) throw new ErrorNegocio(`El lote ya no tiene ${-x.cantidad} de ${b[x.id_producto].nombre}; rechaza el ajuste y vuelve a contar.`, 409);
  }
  await S.actualizarStock(c, a.id_sucursal, b, ren.map((x) => ({ id_producto: x.id_producto, delta: Number(x.cantidad) })));
  await c.q(`UPDATE ajuste SET estado = 'aprobado', id_usuario_aprueba = ?, fecha_aprobacion = ? WHERE id_movimiento = ?`, [usuario.id_usuario, cuando, id]);
  await S.revisarAlertas(c, a.id_sucursal, b, cuando);
}
api.post('/ajustes/:id/aprobar', P('inventario.ajustes_y_aprobacion'), r(async (req) => transaccion('Aprobar ajuste', req.usuario, async (c) => {
  await aprobarAjuste(c, req.params.id, req.usuario, ahora()); return { ok: true };
})));
api.post('/ajustes/:id/rechazar', P('inventario.ajustes_y_aprobacion'), r(async (req) => transaccion('Rechazar ajuste', req.usuario, async (c) => {
  const a = await c.uno('SELECT estado FROM ajuste WHERE id_movimiento = ? FOR UPDATE', [req.params.id]);
  if (!a || a.estado !== 'pendiente') throw new ErrorNegocio('El ajuste ya fue resuelto.', 409);
  await c.q(`UPDATE ajuste SET estado = 'rechazado', id_usuario_aprueba = ?, fecha_aprobacion = ? WHERE id_movimiento = ?`, [req.usuario.id_usuario, ahora(), req.params.id]);
  return { ok: true };
})));

// =====================================================================  Conteo semanal (5.0)
api.get('/conteos', P('inventario.conteo_semanal', 'app.conteo_semanal_y_solicitud'), r(async (req) => {
  const suc = sucursalDe(req, req.query.id_sucursal);
  const w = []; const v = [];
  if (suc) { w.push('c.id_sucursal = ?'); v.push(suc); }
  if (req.query.estado) { w.push('c.estado = ?'); v.push(req.query.estado); }
  return q(`SELECT c.*, s.nombre AS sucursal, u.nombre_completo AS nutriologo,
                   (SELECT COUNT(*) FROM detalle_conteo d WHERE d.id_conteo = c.id_conteo AND d.diferencia <> 0) AS diferencias,
                   (SELECT COUNT(*) FROM ajuste a WHERE a.id_conteo = c.id_conteo AND a.estado = 'pendiente') AS pendientes,
                   sm.id_solicitud, sm.estado AS estado_solicitud
              FROM conteo_semanal c JOIN sucursal s ON s.id_sucursal = c.id_sucursal JOIN usuario u ON u.id_usuario = c.id_usuario
              LEFT JOIN solicitud_mercancia sm ON sm.id_conteo = c.id_conteo
             ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY c.fecha_cierre DESC, c.id_conteo DESC LIMIT 60`, v);
}));
api.get('/conteos/plantilla', P('app.conteo_semanal_y_solicitud', 'inventario.conteo_semanal'), r(async (req) => {
  const suc = sucursalDe(req, req.query.id_sucursal);
  // Conteo a ciegas: la nutrióloga ve el producto, no el stock del sistema.
  return q(`SELECT p.id_producto, p.nombre, p.tipo_producto, p.unidad_base, e.stock_oficial FROM existencia e JOIN producto p ON p.id_producto = e.id_producto
             WHERE e.id_sucursal = ? AND p.activo = 1 ORDER BY p.tipo_producto, p.nombre`, [suc]);
}));
api.get('/conteos/:id', P('inventario.conteo_semanal', 'app.conteo_semanal_y_solicitud'), r(async (req) => {
  const conteo = await uno(`SELECT c.*, s.nombre AS sucursal, u.nombre_completo AS nutriologo FROM conteo_semanal c JOIN sucursal s ON s.id_sucursal = c.id_sucursal
                             JOIN usuario u ON u.id_usuario = c.id_usuario WHERE c.id_conteo = ?`, [req.params.id]);
  if (!conteo) throw new ErrorNegocio('Conteo inexistente.', 404);
  const detalle = await q(`SELECT d.*, p.nombre AS producto, p.unidad_base, a.id_movimiento AS id_ajuste, a.estado AS estado_ajuste,
                                  (SELECT f.url_archivo FROM foto_conteo f WHERE f.id_conteo = d.id_conteo AND f.id_producto = d.id_producto ORDER BY f.id_foto DESC LIMIT 1) AS foto
                             FROM detalle_conteo d JOIN producto p ON p.id_producto = d.id_producto LEFT JOIN ajuste a ON a.id_conteo = d.id_conteo AND a.id_producto = d.id_producto
                            WHERE d.id_conteo = ? ORDER BY (d.diferencia = 0), p.nombre`, [req.params.id]);
  return { conteo, detalle };
}));

// Crea los ajustes pendientes del conteo (uno por producto con diferencia), con sus lotes.
async function ajustesDelConteo(c, id_conteo, suc, usuario, cuando) {
  const dif = await c.q('SELECT d.id_producto, d.diferencia, p.nombre FROM detalle_conteo d JOIN producto p ON p.id_producto = d.id_producto WHERE d.id_conteo = ? AND d.diferencia <> 0', [id_conteo]);
  for (const x of dif) {
    let ren;
    if (x.diferencia < 0) {
      try { ren = (await S.repartirFefo(c, suc, x.id_producto, -x.diferencia, x.nombre)).map((y) => ({ ...y, cantidad: -y.cantidad })); }
      catch (_) { ren = [{ id_producto: x.id_producto, id_lote: null, cantidad: x.diferencia }]; }
    } else {
      const l = await c.uno('SELECT id_lote FROM lote WHERE id_producto = ? ORDER BY (fecha_caducidad IS NULL), fecha_caducidad DESC LIMIT 1', [x.id_producto]);
      ren = [{ id_producto: x.id_producto, id_lote: l ? l.id_lote : null, cantidad: x.diferencia }];
    }
    const id = await S.crearMovimiento(c, 'ajuste', suc, usuario.id_usuario, cuando, ren);
    await c.insertar('ajuste', { id_movimiento: id, tipo: 'ajuste', causa: 'conteo', estado: 'pendiente', id_conteo, id_producto: x.id_producto });
  }
  return dif.length;
}

// Registrar conteo físico (5.1 a 5.4, App móvil). uuid_cliente evita duplicados si el celular reenvía.
api.post('/conteos', P('app.conteo_semanal_y_solicitud'), r(async (req) => {
  const b = req.body;
  req1(b, 'uuid_cliente');
  const suc = sucursalDe(req, b.id_sucursal);
  const ren = (b.renglones || []).filter((x) => x.stock_fisico !== '' && x.stock_fisico !== null && x.stock_fisico !== undefined);
  if (!ren.length) throw new ErrorNegocio('Captura al menos un producto.');
  const ya = await uno('SELECT id_conteo FROM conteo_semanal WHERE uuid_cliente = ?', [b.uuid_cliente]);
  if (ya) return { id_conteo: ya.id_conteo, duplicado: true };
  return transaccion('Registrar conteo semanal', req.usuario, async (c) => {
    const fecha = b.fecha_cierre || hoy();
    if (await c.uno('SELECT 1 AS si FROM conteo_semanal WHERE id_sucursal = ? AND fecha_cierre = ?', [suc, fecha])) throw new ErrorNegocio('Ya hay un conteo de esta sucursal en esa fecha.', 409);
    const ex = await S.bloquear(c, suc, ren.map((x) => x.id_producto));        // la foto del stock al contar
    const cuando = ahora();
    const id_conteo = await c.insertar('conteo_semanal', { uuid_cliente: b.uuid_cliente, id_sucursal: suc, id_usuario: req.usuario.id_usuario, fecha_cierre: fecha, estado: 'cerrado' });
    for (const x of ren) {
      await c.insertar('detalle_conteo', { id_conteo, id_producto: x.id_producto, stock_sistema: ex[x.id_producto].stock_actual, stock_fisico: entero(x.stock_fisico, 'El conteo', { min: 0 }) });
      if (x.foto) await c.insertar('foto_conteo', { id_conteo, id_producto: x.id_producto, url_archivo: x.foto, fecha_subida: cuando });
    }
    const n = await ajustesDelConteo(c, id_conteo, suc, req.usuario, cuando);
    const pedido = (b.solicitud || []).filter((x) => Number(x.cantidad) > 0);
    let id_solicitud = null;
    if (pedido.length) {
      id_solicitud = await c.insertar('solicitud_mercancia', { id_conteo, fecha_hora: cuando, estado: 'enviada' });
      for (const x of pedido) await c.insertar('detalle_solicitud', { id_solicitud, id_producto: x.id_producto, cantidad_solicitada: entero(x.cantidad, 'La cantidad', { min: 1 }) });
    }
    const sn = await S.NOMBRE_SUC(c, suc);
    await avisos.aCoordinadora(c, { motivo: 'Conteo por revisar', mensaje: `${sn} cerró su conteo: ${n} ${n === 1 ? 'diferencia' : 'diferencias'} por aprobar${id_solicitud ? ' y una solicitud por confirmar' : ''}.`, proceso: '5.0', fecha_hora: cuando });
    return { id_conteo, diferencias: n, id_solicitud };
  });
}));
api.post('/conteos/:id/devolver', P('inventario.conteo_semanal'), r(async (req) => {
  req1(req.body, 'motivo');
  return transaccion('Devolver conteo para corrección', req.usuario, async (c) => {
    const ct = await c.uno('SELECT estado, id_usuario FROM conteo_semanal WHERE id_conteo = ? FOR UPDATE', [req.params.id]);
    if (!ct || ct.estado !== 'cerrado') throw new ErrorNegocio('Solo se devuelve un conteo cerrado.');
    if (await c.uno(`SELECT 1 AS si FROM ajuste WHERE id_conteo = ? AND estado <> 'pendiente' LIMIT 1`, [req.params.id])) throw new ErrorNegocio('Ya se resolvieron ajustes de este conteo: no se puede devolver.', 409);
    // los ajustes pendientes nunca cambiaron el stock: se quitan y se recrean al reenviar
    const ajs = await c.q('SELECT id_movimiento FROM ajuste WHERE id_conteo = ?', [req.params.id]);
    for (const a of ajs) {
      await c.q('DELETE FROM ajuste WHERE id_movimiento = ?', [a.id_movimiento]);
      await c.q('DELETE FROM detalle_movimiento WHERE id_movimiento = ?', [a.id_movimiento]);
      await c.q('DELETE FROM movimiento WHERE id_movimiento = ?', [a.id_movimiento]);
    }
    await c.q(`UPDATE conteo_semanal SET estado = 'devuelto', motivo_devolucion = ? WHERE id_conteo = ?`, [req.body.motivo, req.params.id]);
    await avisos.aUsuario(c, ct.id_usuario, { motivo: 'Conteo devuelto', mensaje: `La coordinadora devolvió tu conteo: ${req.body.motivo}`, proceso: '5.0', fecha_hora: ahora() });
    return { ok: true };
  });
}));
api.put('/conteos/:id', P('app.conteo_semanal_y_solicitud'), r(async (req) => transaccion('Corregir y reenviar conteo', req.usuario, async (c) => {
  const ct = await c.uno('SELECT * FROM conteo_semanal WHERE id_conteo = ? FOR UPDATE', [req.params.id]);
  if (!ct || ct.estado !== 'devuelto') throw new ErrorNegocio('Solo se corrige un conteo devuelto.');
  const ex = await S.bloquear(c, ct.id_sucursal, (req.body.renglones || []).map((x) => x.id_producto));
  for (const x of req.body.renglones || []) {
    await c.q('UPDATE detalle_conteo SET stock_fisico = ?, stock_sistema = ? WHERE id_conteo = ? AND id_producto = ?', [entero(x.stock_fisico, 'El conteo', { min: 0 }), ex[x.id_producto].stock_actual, ct.id_conteo, x.id_producto]);
    // Foto nueva del producto: la coordinadora ve la más reciente; la anterior queda en el historial.
    if (x.foto) await c.insertar('foto_conteo', { id_conteo: ct.id_conteo, id_producto: x.id_producto, url_archivo: x.foto, fecha_subida: ahora() });
  }
  const cuando = ahora();
  const n = await ajustesDelConteo(c, ct.id_conteo, ct.id_sucursal, req.usuario, cuando);
  await c.q(`UPDATE conteo_semanal SET estado = 'cerrado', motivo_devolucion = NULL WHERE id_conteo = ?`, [ct.id_conteo]);
  await avisos.aCoordinadora(c, { motivo: 'Conteo por revisar', mensaje: `Se reenvió un conteo corregido con ${n} ${Number(n) === 1 ? 'diferencia' : 'diferencias'}.`, proceso: '5.0', fecha_hora: cuando });
  return { ok: true, diferencias: n };
})));

module.exports = { api, SEMAFORO, exigirCaducidad };
