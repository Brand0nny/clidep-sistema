// Sistema CLIDEP · servidor local: API REST única (Express) + cliente de escritorio y App móvil compilados.
// Las rutas siguen el diagrama de modularidad: /api/nucleo, /api/recepcion, /api/nutriologos, /api/inventario, /api/app.
require('./env');
const express = require('express');
const path = require('path');
const { autenticado } = require('./auth');
const nucleo = require('./modulos/nucleo');
const recepcion = require('./modulos/recepcion');
const nutriologos = require('./modulos/nutriologos');
const inventario = require('./modulos/inventario');
const appMovil = require('./modulos/app_movil');
const demo = require('./demo');
const etl = require('./etl/etl');
const { pool, conBase, hayPrueba } = require('./bd');
const { actualizarEsquema } = require('./actualizar-esquema');

const app = express();
// En la nube el sistema queda detrás de Caddy (HTTPS): se confía solo en el proxy de la misma máquina.
app.set('trust proxy', 'loopback');
// La App móvil instalada (APK) llama a la API desde otro origen: se permite con el token en el encabezado (sin cookies).
function cors(req, res, next) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Headers', 'Authorization, Content-Type, X-Base');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  if (req.method === 'OPTIONS') return res.sendStatus(204);
  next();
}
app.use('/api', cors);
app.use('/fotos', cors);
app.use(express.json({ limit: '2mb' }));

// Base de cada petición: la de operación, salvo que la sesión sea en la base de prueba.
app.use('/api', async (req, res, next) => {
  req.base = req.get('X-Base') === 'prueba' ? 'prueba' : 'operacion';
  if (req.base === 'prueba' && !(await hayPrueba())) {
    // Iniciar sesión no depende de la base que recuerde el equipo (el servidor busca la cuenta): así un equipo que antes
    // usó la base de prueba puede entrar a un servidor que ya no la tiene (por ejemplo, al cambiar a la base en la nube).
    if (req.method === 'POST' && req.path === '/nucleo/sesion') req.base = 'operacion';
    else return res.status(400).json({ error: 'La base de prueba no está instalada en este servidor.' });
  }
  conBase(req.base, next);
});
// Datos públicos del servidor: si tiene base de prueba y en qué direcciones lo encuentra la App móvil.
app.get('/api/servidor', (req, res) => hayPrueba().then((prueba) => res.json({
  sistema: 'CLIDEP', prueba,
  direcciones: process.env.URL_PUBLICA ? [process.env.URL_PUBLICA] : require('./red').direcciones().map((ip) => `http://${ip}:${process.env.PORT || 3000}`),
})));
app.use('/api/nucleo', nucleo.publico);
app.use('/api', autenticado);
app.use('/api/nucleo', nucleo.api);
app.use('/api/recepcion', recepcion.api);
app.use('/api/nutriologos', nutriologos.api);
app.use('/api/inventario', inventario.api);
app.use('/api/app', appMovil.api);
app.use('/api/demo', demo.api);
app.use('/api', (req, res) => res.status(404).json({ error: 'Ruta no encontrada.' }));

// Manejador central de errores: los de negocio llegan como mensaje claro; los demás, como error interno.
app.use((err, req, res, next) => {   // eslint-disable-line no-unused-vars
  if (err.negocio) return res.status(err.estado || 400).json({ error: err.message, simulada: !!err.simulada });
  console.error(err);
  res.status(500).json({ error: 'Ocurrió un error inesperado. Intenta de nuevo.' });
});

app.use('/fotos', express.static(process.env.DIR_FOTOS || path.join(__dirname, '..', 'datos', 'fotos')));
const PUBLICO = path.join(__dirname, '..', 'cliente', 'dist');
app.get(/^\/movil(\/.*)?$/, (req, res) => res.sendFile(path.join(PUBLICO, 'movil.html')));
app.use(express.static(PUBLICO));
app.get(/^\/(?!api|fotos).*/, (req, res) => res.sendFile(path.join(PUBLICO, 'index.html')));

async function iniciar() {
  const PUERTO = Number(process.env.PORT || 3000);
  try { await conBase('operacion', () => pool.query('SELECT 1')); }
  catch (e) {
    console.error('\nNo se pudo conectar a MySQL:', e.message, '\nRevisa el archivo .env (DB_HOST, DB_USER, DB_PASSWORD) y que el servicio de MySQL esté encendido.\n');
    throw e;
  }
  await new Promise((ok, mal) => { const srv = app.listen(PUERTO, ok); srv.on('error', mal); });
  const prueba = await hayPrueba();
  const ips = require('./red').direcciones();
  console.log(`\n  Sistema CLIDEP listo:\n    Escritorio  http://localhost:${PUERTO}\n    App móvil   http://localhost:${PUERTO}/movil`);
  for (const ip of ips) console.log(`    En la red   http://${ip}:${PUERTO}   (dirección para la App móvil del celular)`);
  console.log(`    Base de prueba: ${prueba ? 'instalada' : 'no instalada'}\n`);
  const bases = prueba ? ['operacion', 'prueba'] : ['operacion'];
  for (const b of bases) {
    try { const h = await actualizarEsquema(b); if (h.length) console.log(`  Base ${b === 'prueba' ? 'de prueba' : 'de la clínica'} actualizada: ${h.join(', ')}`); }
    catch (e) { console.error(`  No se pudo actualizar la base ${b === 'prueba' ? 'de prueba' : 'de la clínica'}: ${e.message}`); }
  }
  etl.programar(Number(process.env.ETL_MINUTOS ?? 5), bases);
  for (const b of bases) conBase(b, () => etl.ejecutar('inicio')).then((r) => console.log(`  ETL inicial (${b === 'prueba' ? 'prueba' : 'operación'}): ${r.estado}${r.cargadas ? ` (${r.cargadas} filas)` : r.error ? ' — ' + r.error : ''}`));
  return PUERTO;
}
if (require.main === module) iniciar().catch(() => process.exit(1));
module.exports = { app, iniciar };
