// Motor SQLite de la demostración: sql.js (SQLite compilado a WebAssembly), corre dentro del celular.
// Recibe el módulo SQL ya inicializado (en la App, initSqlJs; en la prueba de GitHub, require('sql.js')).
const pad = (n) => String(n).padStart(2, '0');
const hoy = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
function edad(f) {
  if (!f) return null;
  const n = new Date(String(f).slice(0, 10) + 'T12:00:00'); const h = new Date();
  let e = h.getFullYear() - n.getFullYear();
  if (h.getMonth() < n.getMonth() || (h.getMonth() === n.getMonth() && h.getDate() < n.getDate())) e--;
  return e;
}

function crearMotorSqljs(SQL) {
  const bases = new Map();
  // Al exportar, sql.js cierra y vuelve a abrir la base: se reponen las funciones y las llaves foráneas.
  const preparar = (db) => { db.run('PRAGMA foreign_keys = ON'); db.create_function('hoy_local', hoy); db.create_function('edad_anios', edad); };
  const base = (n) => { const db = bases.get(n); if (!db) throw new Error('no such database: ' + n); return db; };
  return {
    tipo: 'sql.js',
    async abrir(nombre, datos) {
      if (bases.has(nombre) && !datos) return;
      if (bases.has(nombre)) bases.get(nombre).close();
      const db = datos ? new SQL.Database(datos) : new SQL.Database();
      preparar(db); bases.set(nombre, db);
    },
    async borrar(nombre) { const db = bases.get(nombre); if (db) db.close(); bases.delete(nombre); },
    async exec(nombre, sql) { base(nombre).run(sql); },
    async correr(nombre, sql, params = []) {
      const db = base(nombre);
      const st = db.prepare(sql);
      try {
        if (params.length) st.bind(params.map((v) => (v instanceof ArrayBuffer ? new Uint8Array(v) : v)));
        if (st.getColumnNames().length) { const filas = []; while (st.step()) filas.push(st.getAsObject()); return { filas }; }
        st.step();
      } finally { st.free(); }
      const r = db.exec('SELECT last_insert_rowid()');
      return { filas: null, insertId: r.length ? Number(r[0].values[0][0]) : 0, cambios: db.getRowsModified() };
    },
    async exportar(nombre) { const db = bases.get(nombre); if (!db) return null; const d = db.export(); preparar(db); return d; },
    nombres: () => [...bases.keys()],
  };
}
module.exports = { crearMotorSqljs };
