// Sustituto de «mysql2/promise» para la demostración: el servidor del sistema habla MySQL y aquí se traduce a SQLite.
// Es la misma traducción que usa el entorno de pruebas del proyecto (DDL, vistas, variables de los datos de prueba,
// FOR UPDATE, START TRANSACTION), sobre un «motor» de SQLite intercambiable (ver ../estado.js).
// Las transacciones se serializan (una conexión a la vez por base), como en SQLite.
const estado = require('../estado');

const pad = (n) => String(n).padStart(2, '0');
const fechaJS = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const abiertas = new Map();   // nombre → { nombre, cola, enTx }
const motor = () => {
  if (!estado.motor) throw new Error('La base de la demostración no está lista.');
  return estado.motor;
};

async function abrir(nombre) {
  if (abiertas.has(nombre)) return abiertas.get(nombre);
  await motor().abrir(nombre);
  const o = { nombre, cola: Promise.resolve(), enTx: false };
  abiertas.set(nombre, o);
  return o;
}
async function borrar(nombre) { abiertas.delete(nombre); await motor().borrar(nombre); }
// Para guardar la base en el celular sin cortar una transacción: se toma el turno como una conexión más.
async function conTurno(nombre, fn) {
  const o = await abrir(nombre);
  let liberar; const turno = new Promise((ok) => { liberar = ok; });
  const previo = o.cola; o.cola = previo.then(() => turno);
  await previo;
  try { return await fn(); } finally { liberar(); }
}
const avisar = (nombre) => { if (estado.alEscribirBase) estado.alEscribirBase(nombre); };

// ---------- traducción de MySQL a SQLite (igual que el entorno de pruebas del proyecto)
function dividir(sql) {
  const out = []; let cur = ''; let q = false;
  for (let i = 0; i < sql.length; i++) {
    const ch = sql[i];
    if (!q && ch === '-' && sql[i + 1] === '-') { const j = sql.indexOf('\n', i); i = j < 0 ? sql.length : j; cur += '\n'; continue; }
    if (ch === "'") { if (q && sql[i + 1] === "'") { cur += "''"; i++; continue; } q = !q; }
    if (!q && ch === ';') { if (cur.trim()) out.push(cur.trim()); cur = ''; continue; }
    cur += ch;
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}
function ddlTabla(s) {
  s = s.replace(/\)\s*ENGINE=InnoDB(\s+COMMENT\s*=\s*'(?:[^']|'')*')?\s*$/i, ')');
  s = s.replace(/\s+COMMENT\s+'(?:[^']|'')*'/g, '');
  const m = /\n\s*(\w+)\s+(?:BIG|SMALL|TINY)?INT(?:\s+UNSIGNED)?\s+NOT NULL\s+AUTO_INCREMENT/i.exec(s);
  if (m) {
    s = s.replace(m[0], `\n  ${m[1]} INTEGER PRIMARY KEY AUTOINCREMENT`);
    s = s.replace(new RegExp(`\\n\\s*PRIMARY KEY \\(${m[1]}\\),?`), '');
  }
  s = s.replace(/\s+UNSIGNED/gi, '').replace(/ENUM\([^)]*\)/gi, 'TEXT').replace(/\s+ON UPDATE CURRENT_TIMESTAMP/gi, '');
  s = s.replace(/,\s*\n\s*(INDEX|KEY)\s+\w+\s*\([^)]*\)(\s*,\s*(INDEX|KEY)\s+\w+\s*\([^)]*\))*/gi, '');
  s = s.replace(/,(\s*)\)$/, '$1)');
  return s;
}
function funciones(s) {
  s = s.replace(/TIMESTAMPDIFF\(\s*YEAR\s*,\s*([^,]+?)\s*,\s*CURRENT_DATE\s*\)/gi, 'edad_anios($1)');
  s = s.replace(/DATEDIFF\(\s*CURRENT_DATE\s*,\s*([^)]+?)\s*\)/gi, '(julianday(hoy_local()) - julianday($1))');
  s = s.replace(/CURRENT_DATE(?!\w)/g, 'hoy_local()').replace(/CURDATE\(\)/gi, 'hoy_local()');
  return s;
}
function literales(s, vars) {
  for (const [k, v] of Object.entries(vars)) s = s.split('@' + k).join(`'${v}'`);
  let antes;
  do {
    antes = s;
    s = s.replace(/DATE_ADD\('(\d{4}-\d\d-\d\d)',\s*INTERVAL\s+(-?\d+)\s+DAY\)/gi, (_, f, n) => { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() + Number(n)); return `'${fechaJS(d)}'`; });
    s = s.replace(/TIMESTAMP\('(\d{4}-\d\d-\d\d)',\s*'([\d:]+)'\)/gi, "'$1 $2'");
  } while (s !== antes);
  return s;
}
function valorDeSet(expr, vars) {
  if (/CURDATE\(\)/i.test(expr)) return fechaJS(new Date());
  if (/WEEKDAY/i.test(expr)) { const h = new Date(vars.hoy + 'T12:00:00'); const wd = (h.getDay() + 6) % 7; h.setDate(h.getDate() - ((wd + 2) % 7)); return fechaJS(h); }
  throw new Error('SET no soportado en la demostración: ' + expr);
}
function errorMysql(e) {
  const m = e.message || String(e);
  const x = new Error(m); x.sqlMessage = m;
  if (/UNIQUE constraint/i.test(m)) x.errno = 1062;
  else if (/FOREIGN KEY/i.test(m)) x.errno = 1452;
  else if (/CHECK constraint/i.test(m)) x.errno = 3819;
  else if (/database is locked/i.test(m)) x.errno = 1205;
  x.code = 'SQLITE'; return x;
}
const esBytes = (v) => v instanceof Uint8Array || v instanceof ArrayBuffer;
const aParam = (v) => (v === undefined ? null : v === true ? 1 : v === false ? 0 : v instanceof Date ? v.toISOString().slice(0, 19).replace('T', ' ')
  : typeof v === 'object' && v !== null && !esBytes(v) ? JSON.stringify(v) : v);

class Conexion {
  constructor(cfg) { this.cfg = cfg; this.base = cfg.database || null; this.vars = {}; }
  async o() { if (!this.base) throw errorMysql(new Error('No database selected')); return abrir(this.base); }
  async query(sql, params = []) {
    if (typeof sql === 'object') sql = sql.sql;
    const sentencias = this.cfg.multipleStatements ? dividir(sql) : [sql];
    let ultimo;
    for (const s of sentencias) ultimo = await this.una(s, sentencias.length === 1 ? params : []);
    return ultimo;
  }
  async una(s0, params) {
    let s = s0.trim().replace(/;\s*$/, '');
    let m;
    if ((m = /^DROP DATABASE IF EXISTS (\w+)/i.exec(s))) { await borrar(m[1]); return [{ affectedRows: 0 }]; }
    if ((m = /^CREATE DATABASE (\w+)/i.exec(s))) { await abrir(m[1]); return [{ affectedRows: 1 }]; }
    if ((m = /^USE (\w+)/i.exec(s))) { this.base = m[1]; return [{ affectedRows: 0 }]; }
    if ((m = /^SET @(\w+)\s*=\s*([\s\S]+)$/i.exec(s))) { this.vars[m[1]] = valorDeSet(literales(m[2], this.vars), this.vars); return [{ affectedRows: 0 }]; }
    if (/^SET (SESSION )?TRANSACTION/i.test(s) || /^SET (NAMES|FOREIGN_KEY_CHECKS|time_zone)/i.test(s)) return [{ affectedRows: 0 }];
    if (/^SELECT VERSION\(\)/i.test(s)) return [[{ v: 'SQLite (demostración en el celular)' }]];
    if (/^START TRANSACTION/i.test(s)) s = 'BEGIN';
    if (/^CREATE TABLE/i.test(s)) s = ddlTabla(s);
    if (/^CREATE (OR REPLACE )?VIEW/i.test(s)) s = funciones(s.replace(/^CREATE OR REPLACE VIEW/i, 'CREATE VIEW'));
    if (Object.keys(this.vars).length) s = literales(s, this.vars);
    s = s.replace(/\s+FOR UPDATE\s*$/i, '').replace(/\s+FOR UPDATE(?=\s*\))/gi, '').replace(/\bFOR UPDATE\b/gi, '');
    s = funciones(s);
    const o = await this.o();
    try {
      if (/^(BEGIN|COMMIT|ROLLBACK)$/i.test(s)) {
        if (/^ROLLBACK$/i.test(s) && !o.enTx) return [{ affectedRows: 0 }];
        await motor().exec(o.nombre, s);
        o.enTx = /^BEGIN$/i.test(s);
        if (/^COMMIT$/i.test(s)) avisar(o.nombre);
        return [{ affectedRows: 0 }];
      }
      const p = (Array.isArray(params) ? params : [params]).map(aParam);
      const r = await motor().correr(o.nombre, s, p);
      if (r.filas) return [r.filas, []];
      if (!o.enTx) avisar(o.nombre);
      return [{ insertId: Number(r.insertId || 0), affectedRows: Number(r.cambios || 0) }];
    } catch (e) {
      throw errorMysql(new Error((e.message || String(e)) + '  ‹' + s.slice(0, 160).replace(/\s+/g, ' ') + '›'));
    }
  }
  release() { if (this._liberar) { const f = this._liberar; this._liberar = null; f(); } }
  async end() {}
  async beginTransaction() { return this.query('START TRANSACTION'); }
  async commit() { return this.query('COMMIT'); }
  async rollback() { return this.query('ROLLBACK'); }
}

class Pool {
  constructor(cfg) { this.cfg = cfg; }
  async getConnection() {
    const c = new Conexion(this.cfg);
    const o = await abrir(this.cfg.database);
    let liberar; const turno = new Promise((ok) => { liberar = ok; });
    const previo = o.cola; o.cola = previo.then(() => turno);
    await previo;
    c._liberar = liberar;
    return c;
  }
  async query(sql, params) { return new Conexion(this.cfg).query(sql, params); }
  async execute(sql, params) { return this.query(sql, params); }
  async end() {}
}

module.exports = {
  createPool: (cfg) => new Pool(cfg),
  createConnection: async (cfg) => new Conexion(cfg),
  // Solo para la demostración
  conTurno,
  basesAbiertas: () => [...abiertas.keys()],
  olvidarBases: () => abiertas.clear(),
};
