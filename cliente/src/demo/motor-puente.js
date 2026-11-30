// Motor para las pruebas locales de la demostración (no va en la APK): el navegador de pruebas le pasa cada
// sentencia a un SQLite de verdad fuera de la página (window.__sqlitePuente, lo define el script de prueba).
// La APK usa motor-navegador.js (sql.js); la prueba de GitHub revisa ese motor con prueba/demo.js.
const aB64 = (u8) => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode(...u8.subarray(i, i + 0x8000)); return btoa(s); };
const deB64 = (b) => { const s = atob(b); const u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return u; };

export async function crearMotor() {
  const P = (...a) => window.__sqlitePuente(...a);
  if (typeof window.__sqlitePuente !== 'function') throw new Error('Falta el puente de SQLite del entorno de pruebas.');
  return {
    tipo: 'puente',
    abrir: (nombre, datos) => P('abrir', nombre, datos ? aB64(datos) : null),
    borrar: (nombre) => P('borrar', nombre),
    exec: (nombre, sql) => P('exec', nombre, sql),
    correr: (nombre, sql, params = []) => P('correr', nombre, sql, params),
    exportar: async (nombre) => { const b = await P('exportar', nombre); return b ? deB64(b) : null; },
  };
}
