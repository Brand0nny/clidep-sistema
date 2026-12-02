// Conexión cifrada a MySQL (DB_SSL), la que exige una base administrada en la nube.
// En GitHub, MySQL 8 trae un certificado propio (no firmado por una autoridad): sirve para comprobar las tres cosas.
//   node prueba/ssl.js
const { opcionesSsl } = require('../servidor/ssl');
const mysql = require('mysql2/promise');
let fallas = 0;
const ok = (c, t) => { console.log((c ? '  ✓ ' : '  ✗ ') + t); if (!c) fallas++; };
const base = { host: process.env.DB_HOST || '127.0.0.1', port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER || 'root', password: process.env.DB_PASSWORD || '' };
const cifrado = async (c) => { const [[r]] = await c.query("SHOW SESSION STATUS LIKE 'Ssl_cipher'"); return r.Value; };

(async () => {
  ok(Object.keys(opcionesSsl({})).length === 0, 'sin DB_SSL la conexión queda como siempre');
  let c = await mysql.createConnection({ ...base, ...opcionesSsl({ DB_SSL: '1', DB_SSL_VERIFICAR: '0' }) });
  const cif = await cifrado(c); await c.end();
  ok(!!cif, `con DB_SSL=1 la conexión va cifrada (${cif || 'sin cifrar'})`);
  let rechazo = false;
  try { c = await mysql.createConnection({ ...base, ...opcionesSsl({ DB_SSL: '1' }) }); await c.end(); } catch (e) { rechazo = /certificate|self.signed|CERT/i.test(e.message); }
  ok(rechazo, 'y con la comprobación activa rechaza un certificado que no es de confianza');
  let sinCa = false;
  try { opcionesSsl({ DB_SSL: '1', DB_SSL_CA: '/no/existe/ca.pem' }); } catch (e) { sinCa = /no existe/.test(e.message); }
  ok(sinCa, 'avisa si el certificado del proveedor (DB_SSL_CA) no está');
  // El sistema completo sobre la conexión cifrada: la misma consulta que usa el servidor.
  process.env.DB_SSL = '1'; process.env.DB_SSL_VERIFICAR = '0';
  delete require.cache[require.resolve('../servidor/bd')];
  const bd = require('../servidor/bd');
  const [[s]] = await bd.conBase('prueba', () => bd.pool.query("SHOW SESSION STATUS LIKE 'Ssl_cipher'"));
  const [[u]] = await bd.conBase('prueba', () => bd.pool.query('SELECT COUNT(*) AS n FROM usuario'));
  ok(!!s.Value && u.n > 0, `el servidor del sistema lee la base de prueba por la conexión cifrada (${u.n} usuarios)`);
  console.log(fallas ? `\n${fallas} revisiones fallaron.` : '\nLa conexión cifrada funciona.');
  process.exit(fallas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
