// MÓDULO INVENTARIO · bloque CATÁLOGO DE PRODUCTOS (proceso 6.0)
// Submódulos: Catálogo general · Suplementos en polvo · Pastillas · Shakers · Medicamentos · Insumos médicos · Equipo (básculas).
const express = require('express');
const { q, transaccion, ErrorNegocio } = require('../../bd');
const { permiso } = require('../../auth');
const { r, req1, limpiar, entero } = require('../../util');

const api = express.Router();
const P = (...k) => permiso(...k);
const CATALOGO = ['inventario.catalogo_general', 'inventario.suplementos_en_polvo', 'inventario.pastillas', 'inventario.shakers',
  'inventario.medicamentos', 'inventario.insumos_medicos', 'inventario.equipo_basculas'];

const CAMPOS_TIPO = {
  suplemento_polvo: ['servicios', 'sabor'],
  pastilla: ['tipo_pastilla'],
  shaker: ['color'],
  medicamento: ['envase', 'concentracion_mg', 'disparos_por_pluma'],
  insumo_medico: ['tipo_insumo'],
  equipo: ['tipo_bascula', 'numero_serie'],
};
const TODOS = [...new Set(Object.values(CAMPOS_TIPO).flat())];
const unidadBase = (tipo, envase) => (tipo === 'medicamento' ? (envase === 'pluma' ? 'disparo' : 'vial') : 'pieza');

// Buscar en todo el catálogo / Consultar <tipo>: nombre (búsqueda), tipo de producto y activo (filtros) + filtro propio del tipo.
api.get('/productos', P(...CATALOGO, 'inventario.existencias_y_alertas', 'inventario.lotes_y_caducidad', 'inventario.movimientos', 'inventario.reportes', 'nutriologos.protocolos_y_dosis', 'app.recepcion_de_mercancia'), r(async (req) => {
  const w = []; const v = [];
  for (const k of TODOS) if (req.query[k]) { w.push(`p.${k} = ?`); v.push(req.query[k]); }
  if (req.query.tipo) { w.push('p.tipo_producto = ?'); v.push(req.query.tipo); }
  if (req.query.texto) { w.push('p.nombre LIKE ?'); v.push(`%${req.query.texto}%`); }
  if (req.query.activo === '1' || req.query.activo === '0') { w.push('p.activo = ?'); v.push(Number(req.query.activo)); }
  return q(`SELECT p.*, (SELECT COUNT(*) FROM detalle_movimiento d WHERE d.id_producto = p.id_producto) AS movimientos,
                   (SELECT COUNT(*) FROM presentacion x WHERE x.id_producto = p.id_producto) AS presentaciones
              FROM producto p ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY p.tipo_producto, p.nombre`, v);
}));
// Valores que ya existen en el catálogo (el sistema los sugiere al capturar).
api.get('/productos/valores', P(...CATALOGO), r(async (req) => {
  const campo = req.query.campo;
  if (!TODOS.includes(campo)) throw new ErrorNegocio('Campo no válido.');
  return (await q(`SELECT DISTINCT ${campo} AS v FROM producto WHERE ${campo} IS NOT NULL ORDER BY ${campo}`)).map((x) => x.v);
}));
function datosProducto(tipo, body) {
  if (!CAMPOS_TIPO[tipo]) throw new ErrorNegocio('Tipo de producto no válido.');
  const d = limpiar(body, ['nombre', ...CAMPOS_TIPO[tipo]]);
  req1(d, 'nombre');
  for (const k of TODOS) if (!CAMPOS_TIPO[tipo].includes(k)) d[k] = null;   // los datos de otros tipos van vacíos
  if (tipo === 'medicamento' && d.envase !== 'pluma') d.disparos_por_pluma = null;
  return d;
}
api.post('/productos', P(...CATALOGO), r(async (req) => {
  const tipo = req.body.tipo_producto;
  const d = datosProducto(tipo, req.body);
  return transaccion(`Dar de alta producto (${tipo})`, req.usuario, async (c) => {
    // tipo y unidad base los fija el sistema; el producto se da de alta en cada sucursal en Existencias y alertas
    return { id_producto: await c.insertar('producto', { ...d, tipo_producto: tipo, unidad_base: unidadBase(tipo, d.envase) }) };
  });
}));
api.put('/productos/:id', P(...CATALOGO), r(async (req) => transaccion('Modificar producto', req.usuario, async (c) => {
  const p = await c.uno('SELECT * FROM producto WHERE id_producto = ? FOR UPDATE', [req.params.id]);
  if (!p) throw new ErrorNegocio('Producto inexistente.', 404);
  const d = datosProducto(p.tipo_producto, { ...p, ...req.body });
  const unidad = unidadBase(p.tipo_producto, d.envase);
  if (unidad !== p.unidad_base && await c.uno('SELECT 1 AS si FROM detalle_movimiento WHERE id_producto = ? LIMIT 1', [p.id_producto])) {
    throw new ErrorNegocio('El producto ya tiene movimientos: no se puede cambiar el envase porque cambiaría su unidad de control.', 409);
  }
  const ks = Object.keys(d);
  await c.q(`UPDATE producto SET ${ks.map((k) => k + ' = ?').join(', ')}, unidad_base = ? WHERE id_producto = ?`, [...ks.map((k) => d[k]), unidad, p.id_producto]);
  return { ok: true };
})));
// Dar de baja o reactivar: sin movimientos se borra; con historial solo se da de baja (activo = no).
api.post('/productos/:id/activo', P(...CATALOGO), r(async (req) => transaccion('Dar de baja o reactivar producto', req.usuario, async (c) => {
  const p = await c.uno('SELECT activo FROM producto WHERE id_producto = ? FOR UPDATE', [req.params.id]);
  if (!p) throw new ErrorNegocio('Producto inexistente.', 404);
  const id = req.params.id;
  const historial = await c.uno(`SELECT (SELECT COUNT(*) FROM detalle_movimiento WHERE id_producto = ?) + (SELECT COUNT(*) FROM lote WHERE id_producto = ?)
                                      + (SELECT COUNT(*) FROM equivalencia_dosis WHERE id_producto = ?) + (SELECT COUNT(*) FROM detalle_conteo WHERE id_producto = ?)
                                      + (SELECT COUNT(*) FROM detalle_solicitud WHERE id_producto = ?) + (SELECT COUNT(*) FROM detalle_recepcion WHERE id_producto = ?) AS n`, [id, id, id, id, id, id]);
  if (p.activo && Number(historial.n) === 0) {
    for (const t of ['presentacion', 'existencia']) await c.q(`DELETE FROM ${t} WHERE id_producto = ?`, [id]);
    await c.q('DELETE FROM consumible WHERE id_medicamento = ? OR id_insumo = ?', [id, id]);
    await c.q('DELETE FROM producto WHERE id_producto = ?', [id]);
    return { borrado: true };
  }
  await c.q('UPDATE producto SET activo = 1 - activo WHERE id_producto = ?', [id]);
  return { borrado: false, activo: !p.activo };
})));

// Presentaciones (Catálogo general): se borran porque ninguna otra tabla las usa.
api.get('/presentaciones', P(...CATALOGO), r(async (req) => q(
  `SELECT x.*, p.nombre AS producto, p.unidad_base FROM presentacion x JOIN producto p ON p.id_producto = x.id_producto
    ${req.query.id_producto ? 'WHERE x.id_producto = ?' : ''} ORDER BY p.nombre, x.nombre`, req.query.id_producto ? [req.query.id_producto] : [])));
api.post('/presentaciones', P('inventario.catalogo_general'), r(async (req) => {
  const d = limpiar(req.body, ['id_producto', 'nombre', 'factor_conversion']); req1(d, 'id_producto', 'nombre', 'factor_conversion');
  d.factor_conversion = entero(d.factor_conversion, 'El factor de conversión', { min: 1 });
  return transaccion('Dar de alta presentación', req.usuario, async (c) => ({ id_presentacion: await c.insertar('presentacion', d) }));
}));
api.put('/presentaciones/:id', P('inventario.catalogo_general'), r(async (req) => {
  const d = limpiar(req.body, ['nombre', 'factor_conversion']); req1(d, 'nombre', 'factor_conversion');
  return transaccion('Modificar presentación', req.usuario, async (c) => {
    await c.q('UPDATE presentacion SET nombre = ?, factor_conversion = ? WHERE id_presentacion = ?', [d.nombre, entero(d.factor_conversion, 'El factor', { min: 1 }), req.params.id]);
    return { ok: true };
  });
}));
api.delete('/presentaciones/:id', P('inventario.catalogo_general'), r(async (req) => transaccion('Quitar presentación', req.usuario, async (c) => {
  await c.q('DELETE FROM presentacion WHERE id_presentacion = ?', [req.params.id]); return { ok: true };
})));

// Consumibles por aplicación (Medicamentos).
api.get('/consumibles', P('inventario.medicamentos', 'nutriologos.aplicacion_de_inyectables'), r(async (req) => q(
  `SELECT x.id_medicamento, x.id_insumo, x.cantidad, m.nombre AS medicamento, i.nombre AS insumo FROM consumible x
     JOIN producto m ON m.id_producto = x.id_medicamento JOIN producto i ON i.id_producto = x.id_insumo
    ${req.query.id_medicamento ? 'WHERE x.id_medicamento = ?' : ''} ORDER BY m.nombre, i.nombre`, req.query.id_medicamento ? [req.query.id_medicamento] : [])));
api.post('/consumibles', P('inventario.medicamentos'), r(async (req) => {
  const d = limpiar(req.body, ['id_medicamento', 'id_insumo', 'cantidad']); req1(d, 'id_medicamento', 'id_insumo');
  return transaccion('Agregar consumible por aplicación', req.usuario, async (c) => {
    await c.insertar('consumible', { id_medicamento: d.id_medicamento, id_insumo: d.id_insumo, cantidad: d.cantidad, tipo_producto_med: 'medicamento', tipo_producto_ins: 'insumo_medico' });
    return { ok: true };
  });
}));
api.put('/consumibles/:m/:i', P('inventario.medicamentos'), r(async (req) => transaccion('Modificar consumible por aplicación', req.usuario, async (c) => {
  await c.q('UPDATE consumible SET cantidad = ? WHERE id_medicamento = ? AND id_insumo = ?', [req.body.cantidad || null, req.params.m, req.params.i]);
  return { ok: true };
})));
api.delete('/consumibles/:m/:i', P('inventario.medicamentos'), r(async (req) => transaccion('Quitar consumible por aplicación', req.usuario, async (c) => {
  await c.q('DELETE FROM consumible WHERE id_medicamento = ? AND id_insumo = ?', [req.params.m, req.params.i]);
  return { ok: true };
})));


module.exports = { api };
