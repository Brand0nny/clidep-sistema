// MÓDULO INVENTARIO · bloque API · submódulo API DE INTEGRACIÓN (DFD 2.0 · 3.0 · 4.0)
// Sus tres submenús los hace el sistema y no tienen datos propios:
//   · Salida por aplicación e insumos   → la pide Nutriólogos al aplicar una dosis (usa Movimientos)
//   · Entrada por recepción validada    → la pide Recepción de mercancía al validar una entrega (usa Movimientos y Recepción)
//   · Consulta de cantidad esperada     → la pide la App móvil al recibir mercancía (usa Existencias / la solicitud confirmada)
// Ningún otro módulo escribe en las tablas de Inventario: llama a estas funciones dentro de SU transacción (c),
// así la aplicación y la salida, o la validación y la entrada, se guardan juntas o no se guarda ninguna.
const express = require('express');
const { q, uno, ErrorNegocio } = require('../../bd');
const { permiso } = require('../../auth');
const { r } = require('../../util');
const S = require('./stock');

// ---- Salida por aplicación e insumos
// Unidades del medicamento según la equivalencia (FEFO: el lote que vence primero) + consumibles del medicamento.
async function salidaPorAplicacion(c, { id_sucursal, id_medicamento, unidades, usuario, cuando }) {
  const med = await c.uno('SELECT nombre FROM producto WHERE id_producto = ?', [id_medicamento]);
  if (!med) throw new ErrorNegocio('El medicamento no existe en el catálogo.');
  const cons = await c.q('SELECT x.id_insumo, x.cantidad, p.nombre FROM consumible x JOIN producto p ON p.id_producto = x.id_insumo WHERE x.id_medicamento = ?', [id_medicamento]);
  const bloqueadas = await S.bloquear(c, id_sucursal, [id_medicamento, ...cons.map((x) => x.id_insumo)]);
  const renglones = await S.repartirFefo(c, id_sucursal, id_medicamento, Number(unidades), med.nombre);
  const insumos = [];
  for (const x of cons) {
    const cant = Math.ceil(Number(x.cantidad || 1));   // cantidad por aplicación POR CONFIRMAR: mientras tanto, 1
    renglones.push(...(await S.repartirFefo(c, id_sucursal, x.id_insumo, cant, x.nombre)));
    insumos.push({ id_insumo: x.id_insumo, insumo: x.nombre, cantidad: cant, por_confirmar: x.cantidad === null });
  }
  const id_movimiento = await S.crearMovimiento(c, 'salida', id_sucursal, usuario.id_usuario, cuando, renglones);
  await c.insertar('salida', { id_movimiento, tipo: 'salida', motivo: 'aplicacion', id_paciente: null });
  await S.actualizarStock(c, id_sucursal, bloqueadas, renglones.map((x) => ({ id_producto: x.id_producto, delta: -x.cantidad })));
  await S.revisarAlertas(c, id_sucursal, bloqueadas, cuando);
  return {
    id_movimiento,
    unidades_descontadas: renglones.filter((x) => Number(x.id_producto) === Number(id_medicamento)).reduce((a, x) => a + x.cantidad, 0),
    insumos,
    renglones,
    stock: Object.values(bloqueadas).map((e) => ({ id_producto: e.id_producto, producto: e.nombre, stock_actual: e.stock_actual })),
  };
}

// ---- Entrada por recepción validada
async function entradaPorRecepcionValidada(c, rc, usuario, cuando) {
  const det = await c.q('SELECT id_producto, id_lote, cantidad_recibida FROM detalle_recepcion WHERE id_recepcion = ? AND cantidad_recibida > 0', [rc.id_recepcion]);
  if (!det.length) return { id_movimiento: null };
  const b = await S.bloquear(c, rc.id_sucursal, det.map((x) => x.id_producto));
  const ren = det.map((x) => ({ id_producto: x.id_producto, id_lote: x.id_lote, cantidad: Number(x.cantidad_recibida) }));
  const id_movimiento = await S.crearMovimiento(c, 'entrada', rc.id_sucursal, usuario.id_usuario, cuando, ren);
  await c.insertar('entrada', { id_movimiento, tipo: 'entrada', id_recepcion: rc.id_recepcion });
  await S.actualizarStock(c, rc.id_sucursal, b, ren.map((x) => ({ id_producto: x.id_producto, delta: x.cantidad })));
  return { id_movimiento };
}

// ---- Consulta de cantidad esperada: lo que confirmó la coordinadora para la sucursal y aún no se recibe (3.1).
async function consultaCantidadEsperada(id_sucursal) {
  const sol = await uno(`SELECT sm.id_solicitud, c.fecha_cierre, sm.fecha_confirmacion FROM solicitud_mercancia sm JOIN conteo_semanal c ON c.id_conteo = sm.id_conteo
                          WHERE c.id_sucursal = ? AND sm.estado = 'confirmada' AND NOT EXISTS (SELECT 1 FROM recepcion r WHERE r.id_solicitud = sm.id_solicitud)
                          ORDER BY sm.fecha_hora DESC LIMIT 1`, [id_sucursal]);
  if (!sol) return { solicitud: null, renglones: [] };
  const renglones = await q(`SELECT v.id_producto, v.cantidad_esperada, p.nombre, p.tipo_producto, p.unidad_base,
                                    (SELECT COUNT(*) FROM lote l WHERE l.id_producto = v.id_producto) AS lotes
                               FROM v_cantidad_esperada v JOIN producto p ON p.id_producto = v.id_producto WHERE v.id_solicitud = ? AND v.cantidad_esperada > 0 ORDER BY p.nombre`, [sol.id_solicitud]);
  return { solicitud: sol, renglones };
}

// Consulta (solo lectura) de lo que pasó por la API, para el submódulo en pantalla.
const api = express.Router();
api.get('/integracion', permiso('inventario.api_de_integracion'), r(async (req) => {
  const lim = 40;
  return {
    salidas_por_aplicacion: await q(`SELECT a.id_aplicacion, a.fecha_hora, a.id_movimiento, s.nombre AS sucursal, u.nombre_completo AS usuario,
                                            (SELECT SUM(d.cantidad) FROM detalle_movimiento d WHERE d.id_movimiento = a.id_movimiento) AS unidades,
                                            (SELECT COUNT(*) FROM detalle_movimiento d WHERE d.id_movimiento = a.id_movimiento) AS renglones
                                       FROM aplicacion_inyectable a JOIN movimiento m ON m.id_movimiento = a.id_movimiento
                                       JOIN sucursal s ON s.id_sucursal = m.id_sucursal JOIN usuario u ON u.id_usuario = m.id_usuario
                                      ORDER BY a.fecha_hora DESC LIMIT ${lim}`),
    entradas_por_recepcion: await q(`SELECT e.id_movimiento, e.id_recepcion, m.fecha_hora, s.nombre AS sucursal, u.nombre_completo AS usuario,
                                            (SELECT SUM(d.cantidad) FROM detalle_movimiento d WHERE d.id_movimiento = e.id_movimiento) AS unidades
                                       FROM entrada e JOIN movimiento m ON m.id_movimiento = e.id_movimiento
                                       JOIN sucursal s ON s.id_sucursal = m.id_sucursal JOIN usuario u ON u.id_usuario = m.id_usuario
                                      ORDER BY m.fecha_hora DESC LIMIT ${lim}`),
    cantidades_esperadas: await q(`SELECT sm.id_solicitud, s.nombre AS sucursal, sm.estado, sm.fecha_confirmacion,
                                          (SELECT SUM(v.cantidad_esperada) FROM v_cantidad_esperada v WHERE v.id_solicitud = sm.id_solicitud) AS piezas
                                     FROM solicitud_mercancia sm JOIN conteo_semanal c ON c.id_conteo = sm.id_conteo JOIN sucursal s ON s.id_sucursal = c.id_sucursal
                                    WHERE sm.estado = 'confirmada' ORDER BY sm.fecha_hora DESC LIMIT ${lim}`),
  };
}));

module.exports = { salidaPorAplicacion, entradaPorRecepcionValidada, consultaCantidadEsperada, api };
