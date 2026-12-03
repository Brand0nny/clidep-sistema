// Conexión a MySQL y manejo de transacciones.
// Toda operación que escribe pasa por transaccion(): START TRANSACTION, COMMIT si todo salió bien
// y ROLLBACK ante cualquier error, de modo que la base nunca queda a medias.
const mysql = require('mysql2/promise');
const monitor = require('./monitor');
const { opcionesSsl } = require('./ssl');

const cfg = {
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  waitForConnections: true,
  connectionLimit: 10,
  dateStrings: true,        // DATE y DATETIME llegan como texto, sin conversión de zona horaria
  decimalNumbers: true,     // DECIMAL llega como número
  supportBigNumbers: true,
  timezone: 'local',
  ...opcionesSsl(),         // DB_SSL=1: conexión cifrada para una base administrada en la nube
  connectTimeout: 60000,    // una base en la nube (Amazon RDS) lejana o recién encendida puede tardar en responder
};
// Dos bases en el mismo servidor: la de OPERACIÓN (datos reales de la clínica) y la de PRUEBA (datos ficticios para
// practicar y hacer demostraciones). Cada petición trae la base con la que inició sesión el usuario y todo lo que
// hace esa petición (lecturas, transacciones y ETL) usa solo esa base.
const { AsyncLocalStorage } = require('async_hooks');
const contexto = new AsyncLocalStorage();
const BASES = {
  operacion: { oltp: process.env.DB_NAME || 'clidep', dw: process.env.DW_NAME || 'clidep_dw' },
  prueba: { oltp: process.env.DB_NAME_PRUEBA || 'clidep_prueba', dw: process.env.DW_NAME_PRUEBA || 'clidep_prueba_dw' },
};
const pools = {};
function poolDe(base, cual) {
  const k = base + '/' + cual;
  return pools[k] || (pools[k] = mysql.createPool({ ...cfg, database: BASES[base][cual] }));
}
const baseActual = () => (contexto.getStore() || {}).base || 'operacion';
const esPrueba = () => baseActual() === 'prueba';
const conBase = (base, fn) => contexto.run({ base: BASES[base] ? base : 'operacion' }, fn);
// pool y dw() apuntan siempre a la base de la petición en curso.
const enlazar = (cual) => new Proxy({}, { get(_, k) { const p = poolDe(baseActual(), cual); const v = p[k]; return typeof v === 'function' ? v.bind(p) : v; } });
const pool = enlazar('oltp');
const poolDw = enlazar('dw');
function dw() { return poolDw; }
// La base de prueba es opcional: solo se ofrece si existe en el servidor.
let hayPruebaCache = null;
async function hayPrueba() {
  if (process.env.BASE_PRUEBA === '0') return false;
  if (hayPruebaCache !== null) return hayPruebaCache;
  try { await poolDe('prueba', 'oltp').query('SELECT 1 FROM usuario LIMIT 1'); hayPruebaCache = true; }
  catch (_) { hayPruebaCache = false; setTimeout(() => { hayPruebaCache = null; }, 60000); }
  return hayPruebaCache;
}

class ErrorNegocio extends Error {
  constructor(mensaje, estado = 400) { super(mensaje); this.estado = estado; this.negocio = true; }
}

// Lectura simple (fuera de transacción).
async function q(sql, params = []) { const [r] = await pool.query(sql, params); return r; }
async function uno(sql, params = []) { const r = await q(sql, params); return r[0] || null; }

const REINTENTABLES = new Set([1213, 1205]);   // interbloqueo y espera de bloqueo agotada

/**
 * Ejecuta fn(c) dentro de una transacción. c.q / c.uno ejecutan sentencias en la misma conexión.
 * - Aislamiento READ COMMITTED + bloqueo explícito de filas (SELECT ... FOR UPDATE) en existencias,
 *   así dos operaciones sobre el mismo producto y sucursal se ejecutan una tras otra.
 * - Si MySQL detecta un interbloqueo, la transacción completa se repite (hasta 3 veces).
 * - Cada transacción queda registrada en el monitor con su resultado (COMMIT o ROLLBACK).
 */
async function transaccion(nombre, usuario, fn, base = pool) {
  for (let intento = 1; ; intento++) {
    const conn = await base.getConnection();
    const reg = monitor.iniciar(nombre, usuario, intento);
    const c = {
      async q(sql, params = []) { reg.sentencias++; const [r] = await conn.query(sql, params); return r; },
      async uno(sql, params = []) { const r = await c.q(sql, params); return r[0] || null; },
      async insertar(tabla, datos) {
        const k = Object.keys(datos);
        const r = await c.q(`INSERT INTO ${tabla} (${k.join(', ')}) VALUES (${k.map(() => '?').join(', ')})`, k.map((x) => datos[x]));
        return r.insertId;
      },
    };
    try {
      await conn.query('SET TRANSACTION ISOLATION LEVEL READ COMMITTED');
      await conn.query('START TRANSACTION');
      const resultado = await fn(c);
      monitor.puntoDeFalla(reg);          // solo en la base de prueba puede forzarse una falla justo antes del COMMIT
      await conn.query('COMMIT');
      monitor.terminar(reg, 'COMMIT');
      return resultado;
    } catch (e) {
      try { await conn.query('ROLLBACK'); } catch (_) { /* la conexión pudo cerrarse */ }
      monitor.terminar(reg, 'ROLLBACK', e.message);
      if (REINTENTABLES.has(e.errno) && intento < 3) continue;
      throw traducir(e);
    } finally {
      conn.release();
    }
  }
}

// Convierte los errores de MySQL en mensajes que entiende el usuario.
function traducir(e) {
  if (e.negocio) return e;
  const m = e.sqlMessage || e.message || '';
  if (e.errno === 1062 || /UNIQUE/i.test(m)) return new ErrorNegocio('Ese registro ya existe.', 409);
  if (e.errno === 1451 || /FOREIGN KEY.*(delete|update)/i.test(m)) return new ErrorNegocio('No se puede borrar: otros registros lo usan. Dalo de baja en su lugar.', 409);
  if (e.errno === 1452 || /FOREIGN KEY/i.test(m)) return new ErrorNegocio('Se hace referencia a un registro que no existe.', 400);
  if (e.errno === 3819 || /CHECK constraint/i.test(m)) return new ErrorNegocio('Revisa los datos: alguno no tiene un valor válido.', 400);
  return e;
}

// Fechas en hora local, en el formato que guarda MySQL.
const dos = (n) => String(n).padStart(2, '0');
function hoy(d = new Date()) { return `${d.getFullYear()}-${dos(d.getMonth() + 1)}-${dos(d.getDate())}`; }
function ahora(d = new Date()) { return `${hoy(d)} ${dos(d.getHours())}:${dos(d.getMinutes())}:${dos(d.getSeconds())}`; }
function sumarDias(fecha, n) { const d = new Date(fecha + 'T12:00:00'); d.setDate(d.getDate() + n); return hoy(d); }

module.exports = { pool, dw, q, uno, transaccion, ErrorNegocio, hoy, ahora, sumarDias, BASES, contexto, conBase, baseActual, esPrueba, hayPrueba };
