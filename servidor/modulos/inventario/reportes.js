// MÓDULO INVENTARIO · bloque REPORTES Y DASHBOARD (proceso 7.0)
// Submódulos: Reportes (Reporte de movimientos · Exportar a PDF o Excel) y Dashboard (Indicadores para el propietario ·
// Recepciones por sucursal · Discrepancias detectadas · Relación semanal de citas, aplicaciones y ventas · Pacientes por tipo).
// El Dashboard lee SOLO el esquema de reportes clidep_dw, que llena el ETL (servidor/etl/etl.js); Power BI lee el mismo esquema.
const express = require('express');
const { q, dw, ErrorNegocio, hoy, sumarDias } = require('../../bd');
const { permiso } = require('../../auth');
const { r, sucursalDe } = require('../../util');
const etl = require('../../etl/etl');

const api = express.Router();
const DASH = permiso('inventario.dashboard');
const REP = permiso('inventario.reportes');

// =========================================================== Reportes · Reporte de movimientos
// Filtros: paciente, producto, usuario y rango de fechas. Derivados: entradas, salidas y stock por producto.
api.get('/reportes/movimientos', REP, r(async (req) => {
  const f = req.query; const w = []; const v = [];
  const suc = sucursalDe(req, f.id_sucursal);
  if (suc) { w.push('m.id_sucursal = ?'); v.push(suc); }
  if (f.id_producto) { w.push('d.id_producto = ?'); v.push(f.id_producto); }
  if (f.id_usuario) { w.push('m.id_usuario = ?'); v.push(f.id_usuario); }
  if (f.id_paciente) { w.push(`(sa.id_paciente = ? OR m.id_movimiento IN (SELECT ai.id_movimiento FROM aplicacion_inyectable ai JOIN protocolo pr ON pr.id_protocolo = ai.id_protocolo WHERE pr.id_paciente = ?))`); v.push(f.id_paciente, f.id_paciente); }
  if (f.desde) { w.push('m.fecha_hora >= ?'); v.push(f.desde + ' 00:00:00'); }
  if (f.hasta) { w.push('m.fecha_hora <= ?'); v.push(f.hasta + ' 23:59:59'); }
  const W = w.length ? 'WHERE ' + w.join(' AND ') : '';
  const DE = `FROM movimiento m JOIN detalle_movimiento d ON d.id_movimiento = m.id_movimiento JOIN producto p ON p.id_producto = d.id_producto
              JOIN usuario u ON u.id_usuario = m.id_usuario JOIN sucursal s ON s.id_sucursal = m.id_sucursal LEFT JOIN lote l ON l.id_lote = d.id_lote
              LEFT JOIN salida sa ON sa.id_movimiento = m.id_movimiento LEFT JOIN ajuste a ON a.id_movimiento = m.id_movimiento`;
  const renglones = await q(`SELECT m.id_movimiento, m.fecha_hora, m.tipo, s.nombre AS sucursal, u.nombre_completo AS usuario, p.nombre AS producto, p.unidad_base,
                                    l.codigo AS lote, d.cantidad, COALESCE(sa.motivo, a.causa, CASE WHEN m.tipo = 'entrada' THEN 'recepcion' END) AS motivo, a.estado AS estado_ajuste
                               ${DE} ${W} ORDER BY m.fecha_hora DESC, m.id_movimiento DESC LIMIT 1500`, v);
  const resumen = await q(`SELECT d.id_producto, p.nombre AS producto, p.unidad_base,
                                  SUM(CASE WHEN m.tipo = 'entrada' THEN d.cantidad WHEN m.tipo = 'ajuste' AND a.estado = 'aprobado' AND d.cantidad > 0 THEN d.cantidad ELSE 0 END) AS entradas,
                                  SUM(CASE WHEN m.tipo = 'salida' THEN d.cantidad WHEN m.tipo = 'ajuste' AND a.estado = 'aprobado' AND d.cantidad < 0 THEN -d.cantidad ELSE 0 END) AS salidas,
                                  (SELECT SUM(e.stock_actual) FROM existencia e WHERE e.id_producto = d.id_producto ${suc ? 'AND e.id_sucursal = ' + Number(suc) : ''}) AS stock
                             ${DE} ${W} GROUP BY d.id_producto, p.nombre, p.unidad_base ORDER BY p.nombre`, v);
  return { renglones, resumen };
}));

async function d(sql, params = []) { const [rows] = await dw().query(sql, params); return rows; }

api.get('/dashboard', DASH, r(async (req) => {
  const suc = req.query.id_sucursal ? Number(req.query.id_sucursal) : null;
  const hasta = req.query.hasta || hoy();
  const desde = req.query.desde || sumarDias(hasta, -41);
  const S = (alias) => (suc ? ` AND ${alias}.id_sucursal = ${suc}` : '');
  const rango = [desde, hasta];
  const n = async (sql, p) => Number(((await d(sql, p))[0] || {}).n || 0);

  const ultima = (await d(`SELECT * FROM etl_ejecucion WHERE estado = 'exitosa' ORDER BY id_ejecucion DESC LIMIT 1`))[0] || null;
  if (!ultima) return { sinDatos: true };

  const tarjetas = {
    citas: await n(`SELECT COUNT(*) AS n FROM hecho_cita h WHERE h.estado <> 'cancelada' AND h.fecha BETWEEN ? AND ?${S('h')}`, rango),
    atendidas: await n(`SELECT COALESCE(SUM(h.atendida),0) AS n FROM hecho_cita h WHERE h.fecha BETWEEN ? AND ?${S('h')}`, rango),
    no_asistio: await n(`SELECT COUNT(*) AS n FROM hecho_cita h WHERE h.estado = 'no_asistio' AND h.fecha BETWEEN ? AND ?${S('h')}`, rango),
    aplicaciones: await n(`SELECT COUNT(*) AS n FROM hecho_aplicacion h WHERE h.fecha BETWEEN ? AND ?${S('h')}`, rango),
    ventas: await n(`SELECT COUNT(DISTINCT h.id_movimiento) AS n FROM hecho_movimiento h WHERE h.motivo = 'venta' AND h.fecha BETWEEN ? AND ?${S('h')}`, rango),
    piezas_vendidas: await n(`SELECT COALESCE(SUM(h.cantidad),0) AS n FROM hecho_movimiento h WHERE h.motivo = 'venta' AND h.fecha BETWEEN ? AND ?${S('h')}`, rango),
    mermas: await n(`SELECT COUNT(DISTINCT h.id_movimiento) AS n FROM hecho_movimiento h WHERE h.motivo IN ('merma','dano') AND h.fecha BETWEEN ? AND ?${S('h')}`, rango),
    criticos: await n(`SELECT COUNT(*) AS n FROM hecho_existencia h WHERE h.semaforo = 'critico'${S('h')}`),
    bajos: await n(`SELECT COUNT(*) AS n FROM hecho_existencia h WHERE h.semaforo = 'bajo'${S('h')}`),
    recepciones: await n(`SELECT COUNT(DISTINCT h.id_recepcion) AS n FROM hecho_recepcion h WHERE h.fecha BETWEEN ? AND ?${S('h')}`, rango),
    discrepancias: await n(`SELECT COUNT(DISTINCT h.id_recepcion) AS n FROM hecho_recepcion h WHERE h.diferencia <> 0 AND h.fecha BETWEEN ? AND ?${S('h')}`, rango),
    dif_conteo: await n(`SELECT COUNT(*) AS n FROM hecho_conteo h WHERE h.diferencia <> 0 AND h.fecha BETWEEN ? AND ?${S('h')}`, rango),
  };

  // Relación semanal de citas, aplicaciones y ventas (lunes de cada semana, desde dim_fecha)
  const sem = {};
  const add = (rows, k) => rows.forEach((x) => { (sem[x.semana] = sem[x.semana] || { semana: x.semana, citas: 0, aplicaciones: 0, ventas: 0 })[k] = Number(x.n); });
  add(await d(`SELECT f.semana_inicio AS semana, COUNT(*) AS n FROM hecho_cita h JOIN dim_fecha f ON f.fecha = h.fecha WHERE h.estado <> 'cancelada' AND h.fecha BETWEEN ? AND ?${S('h')} GROUP BY f.semana_inicio`, rango), 'citas');
  add(await d(`SELECT f.semana_inicio AS semana, COUNT(*) AS n FROM hecho_aplicacion h JOIN dim_fecha f ON f.fecha = h.fecha WHERE h.fecha BETWEEN ? AND ?${S('h')} GROUP BY f.semana_inicio`, rango), 'aplicaciones');
  add(await d(`SELECT f.semana_inicio AS semana, COUNT(DISTINCT h.id_movimiento) AS n FROM hecho_movimiento h JOIN dim_fecha f ON f.fecha = h.fecha WHERE h.motivo = 'venta' AND h.fecha BETWEEN ? AND ?${S('h')} GROUP BY f.semana_inicio`, rango), 'ventas');
  const semanal = Object.values(sem).sort((a, b) => String(a.semana).localeCompare(String(b.semana)));

  return {
    desde, hasta, ultima, tarjetas, semanal,
    alertas: await d(`SELECT h.*, p.producto, p.unidad_base, s.sucursal FROM hecho_existencia h JOIN dim_producto p ON p.id_producto = h.id_producto
                       JOIN dim_sucursal s ON s.id_sucursal = h.id_sucursal WHERE h.semaforo IN ('critico','bajo')${S('h')} ORDER BY h.semaforo, p.producto`),
    recepciones: await d(`SELECT s.sucursal, COUNT(DISTINCT h.id_recepcion) AS total, COUNT(DISTINCT CASE WHEN h.diferencia <> 0 THEN h.id_recepcion END) AS con_diferencia,
                                 COALESCE(SUM(CASE WHEN h.diferencia < 0 THEN -h.diferencia END),0) AS faltantes, COALESCE(SUM(CASE WHEN h.diferencia > 0 THEN h.diferencia END),0) AS sobrantes
                            FROM hecho_recepcion h JOIN dim_sucursal s ON s.id_sucursal = h.id_sucursal WHERE h.fecha BETWEEN ? AND ?${S('h')} GROUP BY s.sucursal ORDER BY s.sucursal`, rango),
    discrepancias: await d(`SELECT h.id_recepcion, h.fecha, s.sucursal, p.producto, p.unidad_base, h.esperada, h.recibida, h.diferencia FROM hecho_recepcion h
                      JOIN dim_producto p ON p.id_producto = h.id_producto JOIN dim_sucursal s ON s.id_sucursal = h.id_sucursal
                     WHERE h.diferencia <> 0 AND h.fecha BETWEEN ? AND ?${S('h')} ORDER BY h.fecha DESC, h.id_recepcion DESC LIMIT 60`, rango),
    conteo: await d(`SELECT p.producto, s.sucursal, h.fecha, h.stock_sistema, h.stock_fisico, h.diferencia FROM hecho_conteo h
                      JOIN dim_producto p ON p.id_producto = h.id_producto JOIN dim_sucursal s ON s.id_sucursal = h.id_sucursal
                     WHERE h.diferencia <> 0 AND h.fecha BETWEEN ? AND ?${S('h')} ORDER BY h.fecha DESC, ABS(h.diferencia) DESC LIMIT 12`, rango),
    pacientes: await d(`SELECT h.tipo_paciente, COUNT(*) AS n FROM hecho_paciente h WHERE h.activo = 1${S('h')} GROUP BY h.tipo_paciente ORDER BY n DESC`),
    consumo: await d(`SELECT p.producto, p.unidad_base, SUM(-h.efecto_stock) AS salidas FROM hecho_movimiento h JOIN dim_producto p ON p.id_producto = h.id_producto
                       WHERE h.tipo = 'salida' AND h.fecha BETWEEN ? AND ?${S('h')} GROUP BY p.producto, p.unidad_base ORDER BY salidas DESC LIMIT 8`, rango),
  };
}));

// Estado del flujo de datos: almacenes del DFD en la base de operación → tablas del esquema de reportes.
api.get('/dashboard/etl', DASH, r(async () => {
  const ejecuciones = await d('SELECT * FROM etl_ejecucion ORDER BY id_ejecucion DESC LIMIT 12');
  const ultima = ejecuciones.find((e) => e.estado === 'exitosa') || null;
  const cuenta = async (sql) => Number((await q(sql))[0].n);
  const almacenes = [
    { clave: 'D1', nombre: 'Pacientes', filas: await cuenta('SELECT COUNT(*) AS n FROM paciente'), destino: 'hecho_paciente' },
    { clave: 'D2', nombre: 'Citas y recordatorios', filas: await cuenta('SELECT COUNT(*) AS n FROM cita'), destino: 'hecho_cita' },
    { clave: 'D3', nombre: 'Expediente clínico', filas: await cuenta('SELECT COUNT(*) AS n FROM aplicacion_inyectable'), destino: 'hecho_aplicacion' },
    { clave: 'D4', nombre: 'Catálogo de productos', filas: await cuenta('SELECT COUNT(*) AS n FROM producto'), destino: 'dim_producto' },
    { clave: 'D5', nombre: 'Existencias y lotes', filas: await cuenta('SELECT COUNT(*) AS n FROM existencia'), destino: 'hecho_existencia' },
    { clave: 'D6', nombre: 'Recepciones y evidencias', filas: await cuenta('SELECT COUNT(*) AS n FROM detalle_recepcion'), destino: 'hecho_recepcion' },
    { clave: 'D7', nombre: 'Movimientos', filas: await cuenta('SELECT COUNT(*) AS n FROM detalle_movimiento'), destino: 'hecho_movimiento' },
    { clave: 'D8', nombre: 'Conteos semanales', filas: await cuenta('SELECT COUNT(*) AS n FROM detalle_conteo'), destino: 'hecho_conteo' },
  ];
  const tablas = ultima && ultima.detalle ? (JSON.parse(ultima.detalle).tablas || {}) : {};
  const maxMov = await cuenta('SELECT COALESCE(MAX(id_movimiento),0) AS n FROM movimiento');
  const pendientes = ultima ? await cuenta(`SELECT COUNT(*) AS n FROM movimiento WHERE id_movimiento > ${Number(ultima.ultimo_movimiento || 0)}`) : maxMov;
  return {
    ejecuciones: ejecuciones.map((e) => ({ ...e, detalle: e.estado === 'fallida' ? e.detalle : undefined, pasos: e.estado === 'exitosa' && e.detalle ? JSON.parse(e.detalle).pasos : undefined })),
    almacenes: almacenes.map((a) => ({ ...a, cargadas: tablas[a.destino] ?? null })),
    movimientos_sin_cargar: pendientes,
    programado_cada_min: Number(process.env.ETL_MINUTOS ?? 5),
  };
}));
api.post('/dashboard/etl/ejecutar', DASH, r(async (req) => {
  const res = await etl.ejecutar('manual', req.usuario);
  if (res.estado === 'fallida') throw new ErrorNegocio('El ETL falló y la carga se revirtió: ' + res.error, 500);
  return res;
}));

module.exports = { api };
