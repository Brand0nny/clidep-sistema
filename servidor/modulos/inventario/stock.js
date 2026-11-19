// Inventario · reglas internas del stock (proceso 4.0). Solo el módulo Inventario cambia existencia.stock_actual,
// y siempre dentro de la transacción que registra el movimiento que lo justifica.
const { ErrorNegocio, hoy } = require('../../bd');
const avisos = require('../nucleo/avisos');

const NOMBRE_SUC = async (c, id) => (await c.uno('SELECT nombre FROM sucursal WHERE id_sucursal = ?', [id]) || {}).nombre;

// Bloquea las existencias de los productos (SELECT ... FOR UPDATE) en orden fijo para evitar interbloqueos.
async function bloquear(c, id_sucursal, productos) {
  const ids = [...new Set(productos.map(Number))].sort((a, b) => a - b);
  const out = {};
  for (const id of ids) {
    let e = await c.uno(
      `SELECT e.id_sucursal, e.id_producto, e.stock_actual, e.stock_minimo, e.punto_critico, p.nombre, p.unidad_base, p.tipo_producto
         FROM existencia e JOIN producto p ON p.id_producto = e.id_producto
        WHERE e.id_sucursal = ? AND e.id_producto = ? FOR UPDATE`, [id_sucursal, id]);
    if (!e) {
      const p = await c.uno('SELECT nombre FROM producto WHERE id_producto = ?', [id]);
      throw new ErrorNegocio(`${p ? p.nombre : 'El producto'} no está dado de alta en esta sucursal (Existencias y alertas).`);
    }
    out[id] = e;
  }
  return out;
}

// Saldo de cada lote del producto en la sucursal (vista v_stock_por_lote), con su caducidad.
async function lotesConSaldo(c, id_sucursal, id_producto) {
  return c.q(
    `SELECT l.id_lote, l.codigo, l.fecha_caducidad, v.stock
       FROM v_stock_por_lote v JOIN lote l ON l.id_lote = v.id_lote
      WHERE v.id_sucursal = ? AND v.id_producto = ? AND v.stock > 0
      ORDER BY (l.fecha_caducidad IS NULL), l.fecha_caducidad, l.id_lote`, [id_sucursal, id_producto]);
}

async function tieneLotes(c, id_producto) {
  return !!(await c.uno('SELECT 1 AS si FROM lote WHERE id_producto = ? LIMIT 1', [id_producto]));
}

// Reparte una salida en los lotes vigentes que vencen primero (FEFO). Devuelve renglones {id_producto, id_lote, cantidad}.
async function repartirFefo(c, id_sucursal, id_producto, cantidad, nombre) {
  if (!(await tieneLotes(c, id_producto))) return [{ id_producto, id_lote: null, cantidad }];
  const lotes = (await lotesConSaldo(c, id_sucursal, id_producto)).filter((l) => !l.fecha_caducidad || l.fecha_caducidad >= hoy());
  const out = [];
  let falta = cantidad;
  for (const l of lotes) {
    if (falta <= 0) break;
    const t = Math.min(Number(l.stock), falta);
    out.push({ id_producto, id_lote: l.id_lote, cantidad: t });
    falta -= t;
  }
  if (falta > 0) throw new ErrorNegocio(`No hay suficiente ${nombre} en lotes vigentes: faltan ${falta}.`);
  return out;
}

// Inserta el movimiento (superclase) y sus renglones.
async function crearMovimiento(c, tipo, id_sucursal, id_usuario, fecha_hora, renglones) {
  const id = await c.insertar('movimiento', { tipo, id_sucursal, id_usuario, fecha_hora });
  let n = 0;
  for (const r of renglones) {
    await c.insertar('detalle_movimiento', { id_movimiento: id, renglon: ++n, id_producto: r.id_producto, id_lote: r.id_lote || null, cantidad: r.cantidad });
  }
  return id;
}

// Aplica el cambio al stock de cada producto ya bloqueado y comprueba que no quede negativo.
async function actualizarStock(c, id_sucursal, bloqueadas, cambios) {
  const porProducto = {};
  for (const r of cambios) porProducto[r.id_producto] = (porProducto[r.id_producto] || 0) + r.delta;
  for (const [id, delta] of Object.entries(porProducto)) {
    const e = bloqueadas[id];
    const nuevo = Number(e.stock_actual) + delta;
    if (nuevo < 0) throw new ErrorNegocio(`Stock insuficiente de ${e.nombre}: hay ${e.stock_actual} y se necesitan ${-delta}.`);
    await c.q('UPDATE existencia SET stock_actual = ? WHERE id_sucursal = ? AND id_producto = ?', [nuevo, id_sucursal, id]);
    e.stock_actual = nuevo;
  }
}

// Existencias y alertas · «Alertas de stock bajo y crítico» (lo hace el sistema): cuando un producto llega a su mínimo
// o a su punto crítico, pide al Núcleo común el aviso al nutriólogo de la sucursal.
async function revisarAlertas(c, id_sucursal, bloqueadas, fecha_hora) {
  const suc = await NOMBRE_SUC(c, id_sucursal);
  for (const e of Object.values(bloqueadas)) {
    if (Number(e.stock_minimo) > 0 && Number(e.stock_actual) <= Number(e.stock_minimo)) {
      const nivel = Number(e.stock_actual) <= Number(e.punto_critico) ? 'crítico' : 'bajo';
      await avisos.aNutriologosDeSucursal(c, id_sucursal, { motivo: `Stock ${nivel}`, mensaje: `${e.nombre}: quedan ${e.stock_actual} en ${suc}`, proceso: '4.0', fecha_hora });
    }
  }
}

module.exports = { bloquear, lotesConSaldo, tieneLotes, repartirFefo, crearMovimiento, actualizarStock, revisarAlertas, NOMBRE_SUC };
