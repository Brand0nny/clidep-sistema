// Proceso ETL: de la base de operación (clidep) al esquema de reportes (clidep_dw).
//  1. Extraer: todas las consultas se leen dentro de una sola transacción de solo lectura con
//     instantánea consistente, así los datos extraídos corresponden al mismo instante.
//  2. Transformar: fechas, signos del stock, semáforo, semana, tipo de paciente.
//  3. Cargar: una transacción en el almacén reemplaza dimensiones y hechos; si algo falla, ROLLBACK
//     y el dashboard sigue mostrando la última carga buena.
const { pool, dw, transaccion, ahora, hoy, baseActual, conBase } = require('../bd');

const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const enCurso = {};

const EXTRAER = {
  sucursal: 'SELECT id_sucursal, nombre FROM sucursal',
  producto: 'SELECT id_producto, nombre, tipo_producto, unidad_base, activo FROM producto',
  usuario: 'SELECT u.id_usuario, u.nombre_completo, r.nombre AS rol, u.id_sucursal FROM usuario u JOIN rol r ON r.id_rol = u.id_rol',
  movimiento: `SELECT m.id_movimiento, d.renglon, DATE(m.fecha_hora) AS fecha, m.id_sucursal, d.id_producto, m.id_usuario, m.tipo,
                      sa.motivo AS motivo_salida, a.causa, a.estado AS estado_ajuste, d.cantidad
                 FROM movimiento m JOIN detalle_movimiento d ON d.id_movimiento = m.id_movimiento
                 LEFT JOIN salida sa ON sa.id_movimiento = m.id_movimiento LEFT JOIN ajuste a ON a.id_movimiento = m.id_movimiento`,
  cita: `SELECT c.id_cita, c.fecha, c.id_sucursal, c.id_usuario, c.id_paciente, c.estado, co.id_consulta
           FROM cita c LEFT JOIN consulta co ON co.id_cita = c.id_cita`,
  aplicacion: `SELECT a.id_aplicacion, DATE(a.fecha_hora) AS fecha, m.id_sucursal, e.id_producto, pr.id_usuario, a.dosis_aplicada_mg, e.unidades_consumidas
                 FROM aplicacion_inyectable a JOIN movimiento m ON m.id_movimiento = a.id_movimiento
                 JOIN protocolo pr ON pr.id_protocolo = a.id_protocolo JOIN equivalencia_dosis e ON e.id_equivalencia = pr.id_equivalencia`,
  recepcion: `SELECT r.id_recepcion, d.renglon, DATE(r.fecha_hora) AS fecha, r.id_sucursal, d.id_producto, r.estado, d.cantidad_esperada, d.cantidad_recibida
                FROM recepcion r JOIN detalle_recepcion d ON d.id_recepcion = r.id_recepcion`,
  conteo: `SELECT c.id_conteo, d.id_producto, c.fecha_cierre, c.id_sucursal, c.estado, d.stock_sistema, d.stock_fisico
             FROM conteo_semanal c JOIN detalle_conteo d ON d.id_conteo = c.id_conteo`,
  existencia: 'SELECT id_sucursal, id_producto, stock_actual, stock_oficial, stock_minimo, punto_critico FROM existencia',
  paciente: `SELECT p.id_paciente, p.sexo, p.es_colaborador, p.activo, v.tipo_paciente, v.edad,
                    (SELECT c.id_sucursal FROM cita c WHERE c.id_paciente = p.id_paciente ORDER BY c.fecha DESC, c.id_cita DESC LIMIT 1) AS id_sucursal
               FROM paciente p JOIN v_tipo_paciente v ON v.id_paciente = p.id_paciente`,
};

async function extraer() {
  const conn = await pool.getConnection();
  try {
    await conn.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ');
    await conn.query('START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY');
    const datos = {};
    for (const [k, sql] of Object.entries(EXTRAER)) [datos[k]] = await conn.query(sql);
    await conn.query('COMMIT');
    return datos;
  } catch (e) {
    try { await conn.query('ROLLBACK'); } catch (_) { /* */ }
    throw e;
  } finally { conn.release(); }
}

const fechaTxt = (f) => (f instanceof Date ? hoy(f) : String(f).slice(0, 10));
function lunesDe(f) { const d = new Date(f + 'T12:00:00'); const w = (d.getDay() + 6) % 7; d.setDate(d.getDate() - w); return hoy(d); }
const semaforo = (e) => (Number(e.stock_minimo) === 0 ? 'sin nivel' : Number(e.stock_actual) <= Number(e.punto_critico) ? 'critico' : Number(e.stock_actual) <= Number(e.stock_minimo) ? 'bajo' : 'normal');

function transformar(x, corte) {
  const t = {};
  t.dim_sucursal = x.sucursal.map((s) => [s.id_sucursal, s.nombre]);
  t.dim_producto = x.producto.map((p) => [p.id_producto, p.nombre, p.tipo_producto, p.unidad_base, p.activo ? 1 : 0]);
  t.dim_usuario = x.usuario.map((u) => [u.id_usuario, u.nombre_completo, u.rol, u.id_sucursal]);
  t.hecho_movimiento = x.movimiento.map((m) => {
    const motivo = m.tipo === 'entrada' ? 'recepcion' : m.tipo === 'salida' ? m.motivo_salida : m.causa;
    const cant = Number(m.cantidad);
    const efecto = m.tipo === 'salida' ? -cant : m.tipo === 'ajuste' && m.estado_ajuste !== 'aprobado' ? 0 : cant;
    return [m.id_movimiento, m.renglon, fechaTxt(m.fecha), m.id_sucursal, m.id_producto, m.id_usuario, m.tipo, motivo, m.estado_ajuste || null, cant, efecto];
  });
  t.hecho_cita = x.cita.map((c) => [c.id_cita, fechaTxt(c.fecha), c.id_sucursal, c.id_usuario, c.id_paciente, c.estado, c.id_consulta ? 1 : 0]);
  t.hecho_aplicacion = x.aplicacion.map((a) => [a.id_aplicacion, fechaTxt(a.fecha), a.id_sucursal, a.id_producto, a.id_usuario, a.dosis_aplicada_mg, a.unidades_consumidas]);
  t.hecho_recepcion = x.recepcion.map((r) => [r.id_recepcion, r.renglon, fechaTxt(r.fecha), r.id_sucursal, r.id_producto, r.estado, r.cantidad_esperada, r.cantidad_recibida, Number(r.cantidad_recibida) - Number(r.cantidad_esperada)]);
  t.hecho_conteo = x.conteo.map((c) => [c.id_conteo, c.id_producto, fechaTxt(c.fecha_cierre), c.id_sucursal, c.estado, c.stock_sistema, c.stock_fisico, Number(c.stock_fisico) - Number(c.stock_sistema)]);
  t.hecho_existencia = x.existencia.map((e) => [e.id_sucursal, e.id_producto, corte, e.stock_actual, e.stock_oficial, e.stock_minimo, e.punto_critico, semaforo(e)]);
  t.hecho_paciente = x.paciente.map((p) => [p.id_paciente, p.id_sucursal || null, p.tipo_paciente, p.sexo, p.edad, p.es_colaborador ? 1 : 0, p.activo ? 1 : 0]);
  // calendario: de la fecha más antigua con datos hasta 30 días adelante
  const todas = [...t.hecho_movimiento.map((f) => f[2]), ...t.hecho_cita.map((f) => f[1]), ...t.hecho_conteo.map((f) => f[2]), hoy()].sort();
  t.dim_fecha = [];
  for (let f = todas[0], fin = sumar(hoy(), 30); f <= fin; f = sumar(f, 1)) {
    const d = new Date(f + 'T12:00:00');
    t.dim_fecha.push([f, d.getFullYear(), d.getMonth() + 1, d.getDate(), lunesDe(f), ((d.getDay() + 6) % 7) + 1, DIAS[d.getDay()]]);
  }
  return t;
}
function sumar(f, n) { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() + n); return hoy(d); }

const COLUMNAS = {
  dim_fecha: ['fecha', 'anio', 'mes', 'dia', 'semana_inicio', 'dia_semana', 'nombre_dia'],
  dim_sucursal: ['id_sucursal', 'sucursal'],
  dim_producto: ['id_producto', 'producto', 'tipo_producto', 'unidad_base', 'activo'],
  dim_usuario: ['id_usuario', 'nombre', 'rol', 'id_sucursal'],
  hecho_movimiento: ['id_movimiento', 'renglon', 'fecha', 'id_sucursal', 'id_producto', 'id_usuario', 'tipo', 'motivo', 'estado_ajuste', 'cantidad', 'efecto_stock'],
  hecho_cita: ['id_cita', 'fecha', 'id_sucursal', 'id_nutriologo', 'id_paciente', 'estado', 'atendida'],
  hecho_aplicacion: ['id_aplicacion', 'fecha', 'id_sucursal', 'id_producto', 'id_nutriologo', 'dosis_mg', 'unidades'],
  hecho_recepcion: ['id_recepcion', 'renglon', 'fecha', 'id_sucursal', 'id_producto', 'estado', 'esperada', 'recibida', 'diferencia'],
  hecho_conteo: ['id_conteo', 'id_producto', 'fecha', 'id_sucursal', 'estado', 'stock_sistema', 'stock_fisico', 'diferencia'],
  hecho_existencia: ['id_sucursal', 'id_producto', 'fecha_corte', 'stock_actual', 'stock_oficial', 'stock_minimo', 'punto_critico', 'semaforo'],
  hecho_paciente: ['id_paciente', 'id_sucursal', 'tipo_paciente', 'sexo', 'edad', 'es_colaborador', 'activo'],
};

async function cargar(c, t) {
  let filas = 0;
  for (const tabla of Object.keys(COLUMNAS)) await c.q(`DELETE FROM ${tabla}`);
  for (const [tabla, cols] of Object.entries(COLUMNAS)) {
    const datos = t[tabla];
    for (let i = 0; i < datos.length; i += 400) {
      const lote = datos.slice(i, i + 400);
      const marcas = lote.map(() => `(${cols.map(() => '?').join(', ')})`).join(', ');
      await c.q(`INSERT INTO ${tabla} (${cols.join(', ')}) VALUES ${marcas}`, lote.flat());
    }
    filas += datos.length;
  }
  return filas;
}

async function ejecutar(origen = 'manual', usuario = null) {
  const b = baseActual();
  if (enCurso[b]) return enCurso[b];      // una sola ejecución a la vez por base
  enCurso[b] = (async () => {
    const base = dw();
    const inicio = ahora();
    const [ins] = await base.query(`INSERT INTO etl_ejecucion (inicio, estado, origen) VALUES (?, 'en curso', ?)`, [inicio, origen]);
    const id = ins.insertId;
    const pasos = [];
    const t0 = Date.now();
    try {
      const x = await extraer();
      const extraidas = Object.values(x).reduce((a, v) => a + v.length, 0);
      pasos.push({ paso: 'Extraer', ms: Date.now() - t0, filas: extraidas, detalle: Object.fromEntries(Object.entries(x).map(([k, v]) => [k, v.length])) });
      const t1 = Date.now();
      const corte = ahora();
      const t = transformar(x, corte);
      pasos.push({ paso: 'Transformar', ms: Date.now() - t1, filas: Object.values(t).reduce((a, v) => a + v.length, 0) });
      const t2 = Date.now();
      const ultimo = x.movimiento.reduce((m, f) => Math.max(m, Number(f.id_movimiento)), 0);
      const cargadas = await transaccion('ETL · carga al esquema de reportes', usuario || { nombre: 'ETL' }, async (c) => {
        const n = await cargar(c, t);
        pasos.push({ paso: 'Cargar', ms: Date.now() - t2, filas: n });
        await c.q(`UPDATE etl_ejecucion SET fin = ?, estado = 'exitosa', filas_extraidas = ?, filas_cargadas = ?, ultimo_movimiento = ?, detalle = ? WHERE id_ejecucion = ?`,
          [ahora(), extraidas, n, ultimo, JSON.stringify({ tablas: Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v.length])), pasos }), id]);
        return n;
      }, base);
      return { id_ejecucion: id, estado: 'exitosa', extraidas, cargadas, pasos };
    } catch (e) {
      await base.query(`UPDATE etl_ejecucion SET fin = ?, estado = 'fallida', detalle = ? WHERE id_ejecucion = ?`, [ahora(), e.message, id]).catch(() => {});
      return { id_ejecucion: id, estado: 'fallida', error: e.message, pasos };
    }
  })();
  try { return await enCurso[b]; } finally { enCurso[b] = null; }
}

let timer = null;
function programar(minutos, bases = ['operacion']) {
  if (timer) clearInterval(timer);
  if (minutos > 0) timer = setInterval(() => { for (const b of bases) conBase(b, () => ejecutar('programado')).catch(() => {}); }, minutos * 60000);
}

module.exports = { ejecutar, programar };
