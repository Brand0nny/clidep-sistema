// MÓDULO INVENTARIO · bloque COMPRAS (pedido interno a la coordinadora y su recepción; no son compras a proveedores)
// Submódulos: Solicitudes de mercancía (5.0) · Recepción de mercancía (3.0).
// La solicitud y la entrega las captura la App móvil (bloque Nutriólogo); aquí la coordinadora las confirma, devuelve o valida.
const express = require('express');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { q, uno, transaccion, ErrorNegocio, hoy, ahora } = require('../../bd');
const { permiso } = require('../../auth');
const { r, req1, limpiar, entero, sucursalDe } = require('../../util');
const S = require('./stock');
const avisos = require('../nucleo/avisos');
const integracion = require('./integracion');
const { exigirCaducidad } = require('./inventario');

const api = express.Router();
const P = (...k) => permiso(...k);

// =====================================================================  Solicitudes de mercancía
api.get('/solicitudes', P('inventario.solicitudes_de_mercancia', 'app.conteo_semanal_y_solicitud'), r(async (req) => {
  const suc = sucursalDe(req, req.query.id_sucursal);
  const w = []; const v = [];
  if (suc) { w.push('c.id_sucursal = ?'); v.push(suc); }
  if (req.query.estado) { w.push('sm.estado = ?'); v.push(req.query.estado); }
  return q(`SELECT sm.*, c.id_sucursal, s.nombre AS sucursal, c.fecha_cierre, u.nombre_completo AS nutriologo, uc.nombre_completo AS confirmo,
                   (SELECT COUNT(*) FROM detalle_solicitud d WHERE d.id_solicitud = sm.id_solicitud) AS productos,
                   (SELECT SUM(d.cantidad_solicitada) FROM detalle_solicitud d WHERE d.id_solicitud = sm.id_solicitud) AS piezas
              FROM solicitud_mercancia sm JOIN conteo_semanal c ON c.id_conteo = sm.id_conteo JOIN sucursal s ON s.id_sucursal = c.id_sucursal
              JOIN usuario u ON u.id_usuario = c.id_usuario LEFT JOIN usuario uc ON uc.id_usuario = sm.id_usuario_confirma
             ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY sm.fecha_hora DESC LIMIT 60`, v);
}));
api.get('/solicitudes/:id', P('inventario.solicitudes_de_mercancia', 'app.conteo_semanal_y_solicitud'), r(async (req) => ({
  solicitud: await uno(`SELECT sm.*, c.id_sucursal, s.nombre AS sucursal, c.fecha_cierre FROM solicitud_mercancia sm JOIN conteo_semanal c ON c.id_conteo = sm.id_conteo
                         JOIN sucursal s ON s.id_sucursal = c.id_sucursal WHERE sm.id_solicitud = ?`, [req.params.id]),
  detalle: await q(`SELECT d.*, p.nombre AS producto, p.unidad_base, v.cantidad_sugerida FROM detalle_solicitud d JOIN producto p ON p.id_producto = d.id_producto
                     JOIN solicitud_mercancia sm ON sm.id_solicitud = d.id_solicitud
                     LEFT JOIN v_sugerencia_solicitud v ON v.id_conteo = sm.id_conteo AND v.id_producto = d.id_producto
                    WHERE d.id_solicitud = ? ORDER BY p.nombre`, [req.params.id]),
})));
api.get('/solicitudes/sugerida/:id_conteo', P('app.conteo_semanal_y_solicitud'), r(async (req) => q(
  `SELECT v.id_producto, p.nombre, v.cantidad_sugerida FROM v_sugerencia_solicitud v JOIN producto p ON p.id_producto = v.id_producto
    WHERE v.id_conteo = ? AND v.cantidad_sugerida > 0 ORDER BY p.nombre`, [req.params.id_conteo])));
api.put('/solicitudes/:id', P('app.conteo_semanal_y_solicitud'), r(async (req) => transaccion('Modificar solicitud', req.usuario, async (c) => {
  const s = await c.uno('SELECT estado FROM solicitud_mercancia WHERE id_solicitud = ? FOR UPDATE', [req.params.id]);
  if (!s || s.estado !== 'enviada') throw new ErrorNegocio('Solo se modifica una solicitud que no se ha confirmado.');
  await c.q('DELETE FROM detalle_solicitud WHERE id_solicitud = ?', [req.params.id]);
  for (const x of (req.body.renglones || []).filter((y) => Number(y.cantidad) > 0)) {
    await c.insertar('detalle_solicitud', { id_solicitud: req.params.id, id_producto: x.id_producto, cantidad_solicitada: entero(x.cantidad, 'La cantidad', { min: 1 }) });
  }
  return { ok: true };
})));
api.post('/solicitudes/:id/cancelar', P('app.conteo_semanal_y_solicitud'), r(async (req) => transaccion('Cancelar solicitud', req.usuario, async (c) => {
  const s = await c.uno('SELECT estado FROM solicitud_mercancia WHERE id_solicitud = ? FOR UPDATE', [req.params.id]);
  if (!s || s.estado !== 'enviada') throw new ErrorNegocio('Solo se cancela una solicitud que no se ha confirmado.');
  await c.q(`UPDATE solicitud_mercancia SET estado = 'cancelada' WHERE id_solicitud = ?`, [req.params.id]);
  return { ok: true };
})));
api.post('/solicitudes/:id/confirmar', P('inventario.solicitudes_de_mercancia'), r(async (req) => transaccion('Confirmar solicitud', req.usuario, async (c) => {
  const s = await c.uno('SELECT estado FROM solicitud_mercancia WHERE id_solicitud = ? FOR UPDATE', [req.params.id]);
  if (!s || s.estado !== 'enviada') throw new ErrorNegocio('La solicitud ya fue confirmada o cancelada.', 409);
  const aut = req.body.autorizadas || {};
  for (const [id_producto, cant] of Object.entries(aut)) {
    if (cant === '' || cant === null || cant === undefined) continue;
    await c.q('UPDATE detalle_solicitud SET cantidad_autorizada = ? WHERE id_solicitud = ? AND id_producto = ?', [entero(cant, 'La cantidad autorizada', { min: 0 }), req.params.id, id_producto]);
  }
  await c.q(`UPDATE solicitud_mercancia SET estado = 'confirmada', id_usuario_confirma = ?, fecha_confirmacion = ? WHERE id_solicitud = ?`, [req.usuario.id_usuario, ahora(), req.params.id]);
  return { ok: true };
})));

// =====================================================================  Recepción de mercancía (3.0)
// 3.1 Consultar cantidad esperada (la usa la App): la solicitud confirmada que aún no se recibe.
api.get('/esperado', P('app.recepcion_de_mercancia', 'inventario.recepcion_de_mercancia'), r(async (req) =>
  integracion.consultaCantidadEsperada(sucursalDe(req, req.query.id_sucursal))));
api.get('/recepciones', P('inventario.recepcion_de_mercancia', 'app.recepcion_de_mercancia'), r(async (req) => {
  const suc = sucursalDe(req, req.query.id_sucursal);
  const w = []; const v = [];
  if (suc) { w.push('r.id_sucursal = ?'); v.push(suc); }
  if (req.query.estado) { w.push('r.estado = ?'); v.push(req.query.estado); }
  return q(`SELECT r.*, s.nombre AS sucursal, u.nombre_completo AS nutriologo, uv.nombre_completo AS valido,
                   (SELECT COUNT(*) FROM detalle_recepcion d WHERE d.id_recepcion = r.id_recepcion AND d.diferencia <> 0) AS diferencias,
                   (SELECT COUNT(*) FROM evidencia_fotografica e WHERE e.id_recepcion = r.id_recepcion) AS fotos
              FROM recepcion r JOIN sucursal s ON s.id_sucursal = r.id_sucursal JOIN usuario u ON u.id_usuario = r.id_usuario LEFT JOIN usuario uv ON uv.id_usuario = r.id_usuario_valida
             ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY r.fecha_hora DESC LIMIT 60`, v);
}));
api.get('/recepciones/:id', P('inventario.recepcion_de_mercancia', 'app.recepcion_de_mercancia'), r(async (req) => ({
  recepcion: await uno(`SELECT r.*, s.nombre AS sucursal, u.nombre_completo AS nutriologo FROM recepcion r JOIN sucursal s ON s.id_sucursal = r.id_sucursal
                         JOIN usuario u ON u.id_usuario = r.id_usuario WHERE r.id_recepcion = ?`, [req.params.id]),
  detalle: await q(`SELECT d.*, p.nombre AS producto, p.unidad_base, p.tipo_producto, l.codigo AS lote, l.fecha_caducidad FROM detalle_recepcion d JOIN producto p ON p.id_producto = d.id_producto
                     LEFT JOIN lote l ON l.id_lote = d.id_lote WHERE d.id_recepcion = ? ORDER BY (d.diferencia = 0), d.renglon`, [req.params.id]),
  evidencias: await q('SELECT * FROM evidencia_fotografica WHERE id_recepcion = ? ORDER BY id_evidencia', [req.params.id]),
})));

// Busca el lote por código o lo da de alta (lo que llegó en la entrega).
async function loteDe(c, id_producto, codigo, fecha_caducidad) {
  if (!codigo) return null;
  const l = await c.uno('SELECT id_lote, fecha_caducidad FROM lote WHERE id_producto = ? AND codigo = ?', [id_producto, codigo]);
  if (l) return l.id_lote;
  await exigirCaducidad(c, id_producto, fecha_caducidad);
  return c.insertar('lote', { id_producto, codigo, fecha_caducidad: fecha_caducidad || null });
}
async function guardarDetalleRecepcion(c, id_recepcion, id_solicitud, renglones) {
  const esperado = Object.fromEntries((await c.q('SELECT id_producto, cantidad_esperada FROM v_cantidad_esperada WHERE id_solicitud = ?', [id_solicitud])).map((x) => [x.id_producto, Number(x.cantidad_esperada)]));
  let n = 0;
  const vistos = new Set();
  for (const x of renglones) {
    const p = await c.uno('SELECT tipo_producto, nombre FROM producto WHERE id_producto = ?', [x.id_producto]);
    const recibida = entero(x.cantidad_recibida ?? 0, 'La cantidad recibida', { min: 0 });
    if (p.tipo_producto === 'medicamento' && recibida > 0 && !x.lote_codigo) throw new ErrorNegocio(`Captura el lote y la caducidad de ${p.nombre}.`);
    const id_lote = await loteDe(c, x.id_producto, x.lote_codigo, x.fecha_caducidad);
    await c.insertar('detalle_recepcion', { id_recepcion, renglon: ++n, id_producto: x.id_producto, id_lote, cantidad_esperada: esperado[x.id_producto] || 0, cantidad_recibida: recibida, observaciones: x.observaciones || null });
    vistos.add(Number(x.id_producto));
  }
  // lo esperado que no llegó también queda registrado (recibido 0)
  for (const [id, cant] of Object.entries(esperado)) {
    if (!vistos.has(Number(id)) && cant > 0) await c.insertar('detalle_recepcion', { id_recepcion, renglon: ++n, id_producto: id, id_lote: null, cantidad_esperada: cant, cantidad_recibida: 0 });
  }
}
// 3.2 a 3.4: la App registra la entrega con lote, caducidad y fotos; queda «capturada» hasta que la coordinadora la valida.
api.post('/recepciones', P('app.recepcion_de_mercancia'), r(async (req) => {
  const b = req.body; req1(b, 'uuid_cliente', 'id_solicitud');
  const ya = await uno('SELECT id_recepcion FROM recepcion WHERE uuid_cliente = ?', [b.uuid_cliente]);
  if (ya) return { id_recepcion: ya.id_recepcion, duplicado: true };
  return transaccion('Registrar recepción de mercancía', req.usuario, async (c) => {
    const sol = await c.uno(`SELECT sm.estado, c.id_sucursal FROM solicitud_mercancia sm JOIN conteo_semanal c ON c.id_conteo = sm.id_conteo WHERE sm.id_solicitud = ? FOR UPDATE`, [b.id_solicitud]);
    if (!sol || sol.estado !== 'confirmada') throw new ErrorNegocio('La solicitud no está confirmada por la coordinadora.');
    if (await c.uno('SELECT 1 AS si FROM recepcion WHERE id_solicitud = ?', [b.id_solicitud])) throw new ErrorNegocio('Esta entrega ya se capturó.', 409);
    const cuando = b.fecha_hora || ahora();   // la hora es la de la captura, aunque se sincronice después
    const id_recepcion = await c.insertar('recepcion', { uuid_cliente: b.uuid_cliente, id_solicitud: b.id_solicitud, id_sucursal: sol.id_sucursal, id_usuario: req.usuario.id_usuario, fecha_hora: cuando, estado: 'capturada' });
    await guardarDetalleRecepcion(c, id_recepcion, b.id_solicitud, b.renglones || []);
    for (const url of b.evidencias || []) await c.insertar('evidencia_fotografica', { id_recepcion, url_archivo: url, fecha_subida: ahora() });
    const d = await c.uno('SELECT COUNT(*) AS n FROM detalle_recepcion WHERE id_recepcion = ? AND diferencia <> 0', [id_recepcion]);
    const suc = await S.NOMBRE_SUC(c, sol.id_sucursal);
    await avisos.aCoordinadora(c, { motivo: 'Recepción por validar', mensaje: `${suc} capturó la entrega${Number(d.n) ? ` con ${d.n} ${Number(d.n) === 1 ? 'diferencia' : 'diferencias'}` : ''}.`, proceso: '3.0', fecha_hora: ahora() });
    return { id_recepcion };
  });
}));
api.put('/recepciones/:id', P('app.recepcion_de_mercancia'), r(async (req) => transaccion('Corregir y reenviar recepción', req.usuario, async (c) => {
  const rc = await c.uno('SELECT * FROM recepcion WHERE id_recepcion = ? FOR UPDATE', [req.params.id]);
  if (!rc || rc.estado !== 'devuelta') throw new ErrorNegocio('Solo se corrige una recepción devuelta.');
  await c.q('DELETE FROM detalle_recepcion WHERE id_recepcion = ?', [rc.id_recepcion]);
  await guardarDetalleRecepcion(c, rc.id_recepcion, rc.id_solicitud, req.body.renglones || []);
  // Al corregir, la nutrióloga puede quitar fotos que no sirvieron y tomar otras; la entrega no puede quedar sin fotos.
  const quitar = (req.body.quitar_evidencias || []).map(Number).filter((x) => Number.isInteger(x) && x > 0);
  if (quitar.length) await c.q(`DELETE FROM evidencia_fotografica WHERE id_recepcion = ? AND id_evidencia IN (${quitar.map(() => '?').join(', ')})`, [rc.id_recepcion, ...quitar]);
  for (const url of req.body.evidencias || []) await c.insertar('evidencia_fotografica', { id_recepcion: rc.id_recepcion, url_archivo: url, fecha_subida: ahora() });
  const fotos = await c.uno('SELECT COUNT(*) AS n FROM evidencia_fotografica WHERE id_recepcion = ?', [rc.id_recepcion]);
  if (!Number(fotos.n)) throw new ErrorNegocio('La entrega necesita al menos una foto.');
  await c.q(`UPDATE recepcion SET estado = 'capturada', motivo_devolucion = NULL WHERE id_recepcion = ?`, [rc.id_recepcion]);
  await avisos.aCoordinadora(c, { motivo: 'Recepción por validar', mensaje: 'Se reenvió una recepción corregida.', proceso: '3.0', fecha_hora: ahora() });
  return { ok: true };
})));
api.post('/recepciones/:id/devolver', P('inventario.recepcion_de_mercancia'), r(async (req) => {
  req1(req.body, 'motivo');
  return transaccion('Devolver recepción para corrección', req.usuario, async (c) => {
    const rc = await c.uno('SELECT estado, id_usuario FROM recepcion WHERE id_recepcion = ? FOR UPDATE', [req.params.id]);
    if (!rc || rc.estado !== 'capturada') throw new ErrorNegocio('Solo se devuelve una recepción capturada.');
    await c.q(`UPDATE recepcion SET estado = 'devuelta', motivo_devolucion = ? WHERE id_recepcion = ?`, [req.body.motivo, req.params.id]);
    await avisos.aUsuario(c, rc.id_usuario, { motivo: 'Recepción devuelta', mensaje: `La coordinadora devolvió tu recepción: ${req.body.motivo}`, proceso: '3.0', fecha_hora: ahora() });
    return { ok: true };
  });
}));
// 3.6 → 4.1: validar la recepción registra la entrada, suma el stock y deja surtida la solicitud, todo o nada.
api.post('/recepciones/:id/validar', P('inventario.recepcion_de_mercancia'), r(async (req) => transaccion('Validar recepción', req.usuario, async (c) => {
  const rc = await c.uno('SELECT * FROM recepcion WHERE id_recepcion = ? FOR UPDATE', [req.params.id]);
  if (!rc) throw new ErrorNegocio('Recepción inexistente.', 404);
  if (rc.estado !== 'capturada') throw new ErrorNegocio('La recepción ya fue validada o está devuelta.', 409);
  const cuando = ahora();
  const entrada = await integracion.entradaPorRecepcionValidada(c, rc, req.usuario, cuando);
  if (rc.id_solicitud) await c.q(`UPDATE solicitud_mercancia SET estado = 'surtida' WHERE id_solicitud = ?`, [rc.id_solicitud]);
  await c.q(`UPDATE recepcion SET estado = 'validada', id_usuario_valida = ?, fecha_validacion = ? WHERE id_recepcion = ?`, [req.usuario.id_usuario, cuando, rc.id_recepcion]);
  return { ok: true, id_movimiento: entrada.id_movimiento };
})));


// Fotografías (evidencia de la entrega y fotos del conteo): en local se guardan en datos/fotos; la base solo guarda la dirección.
const DIR_FOTOS = process.env.DIR_FOTOS || path.join(__dirname, '..', '..', '..', 'datos', 'fotos');
api.post('/fotos', express.raw({ type: 'image/*', limit: '12mb' }), r(async (req) => {
  if (!req.body || !req.body.length) throw new ErrorNegocio('No llegó la imagen.');
  const ext = ({ 'image/png': 'png', 'image/webp': 'webp' })[req.headers['content-type']] || 'jpg';
  fs.mkdirSync(DIR_FOTOS, { recursive: true });
  const nombre = `${crypto.randomUUID()}.${ext}`;
  fs.writeFileSync(path.join(DIR_FOTOS, nombre), req.body);
  return { url: `/fotos/${nombre}` };
}));


module.exports = { api };
