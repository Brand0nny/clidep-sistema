// Compila los dos clientes (React) con esbuild en cliente/dist:
//   · escritorio → app.js / app.css   (index.html)
//   · App móvil  → movil.js / movil.css (movil.html, servido en /movil)
const esbuild = require('esbuild');
const fs = require('fs');
const path = require('path');
const raiz = path.join(__dirname, '..', 'cliente');
const dist = path.join(raiz, 'dist');
fs.rmSync(dist, { recursive: true, force: true });
fs.mkdirSync(dist, { recursive: true });
for (const f of ['index.html', 'movil.html', 'movil.webmanifest', 'marca.svg', 'icono-180.png', 'icono-192.png', 'icono-512.png']) if (fs.existsSync(path.join(raiz, f))) fs.copyFileSync(path.join(raiz, f), path.join(dist, f));
// Letra Atkinson Hyperlegible Next (Braille Institute, licencia OFL): va dentro del sistema, funciona sin internet.
const copiarFuentes = (destino) => { fs.mkdirSync(destino, { recursive: true }); for (const f of fs.readdirSync(path.join(raiz, 'fuentes'))) fs.copyFileSync(path.join(raiz, 'fuentes', f), path.join(destino, f)); };
const comun = {
  external: ['/fuentes/*'],
  bundle: true,
  minify: true,
  sourcemap: false,
  outdir: dist,
  loader: { '.jsx': 'jsx' },
  jsx: 'automatic',
  target: ['chrome100', 'edge110', 'firefox110', 'safari15'],
  nodePaths: process.env.NODE_PATH ? process.env.NODE_PATH.split(path.delimiter) : [],
  logLevel: 'warning',
};
// CLIDEP_SERVIDOR: dirección del servidor que el APK «nube» trae de fábrica (vacía en los demás).
const define = (app) => ({ 'process.env.NODE_ENV': '"production"', __APP__: JSON.stringify(app), __SERVIDOR__: JSON.stringify(process.env.CLIDEP_SERVIDOR || '') });
// ---- App de DEMOSTRACIÓN (APK aparte): la App móvil con el servidor del sistema dentro y su propia base SQLite.
// El servidor (servidor/) se compila para el celular cambiando lo que depende de Node por cliente/src/demo/shims
// (MySQL → SQLite, Express → un enrutador mínimo, archivos → guardados en el celular). El SQLite es sql.js;
// si no está instalado, la demostración no se compila (en las pruebas locales se usa DEMO_MOTOR=puente).
const DEMO = path.join(raiz, 'src', 'demo');
const SHIMS = { express: 'express.js', 'mysql2/promise': 'mysql2.js', jsonwebtoken: 'jsonwebtoken.js', bcryptjs: 'bcryptjs.js', async_hooks: 'async_hooks.js', fs: 'fs.js', path: 'path.js', crypto: 'crypto.js', os: 'os.js' };
const buscar = (m) => { try { return require.resolve(m, { paths: [path.join(__dirname, '..'), ...(comun.nodePaths || [])] }); } catch (_) { return null; } };
const WASM = buscar('sql.js/dist/sql-wasm.wasm');
const MOTOR = process.env.DEMO_MOTOR === 'puente' ? 'motor-puente.js' : WASM ? 'motor-navegador.js' : null;
const aliasDemo = (motor) => ({
  name: 'demostracion',
  setup(b) {
    b.onResolve({ filter: /^(node:)?(express|mysql2\/promise|jsonwebtoken|bcryptjs|async_hooks|fs|path|crypto|os)$/ }, (a) => ({ path: path.join(DEMO, 'shims', SHIMS[a.path.replace(/^node:/, '')]) }));
    if (motor) b.onResolve({ filter: /^clidep-motor-demo$/ }, () => ({ path: path.join(DEMO, motor) }));
  },
});
const demoComun = { loader: { '.jsx': 'jsx', '.sql': 'text', '.jpg': 'binary' }, define: { ...define('movil'), __dirname: '"/srv"' } };
const construirDemo = () => (MOTOR ? Promise.all([
  esbuild.build({ ...comun, ...demoComun, entryPoints: { 'movil-demo': path.join(raiz, 'src', 'movil', 'demo-main.jsx') }, plugins: [aliasDemo(MOTOR)] }),
  // El mismo servidor de la demostración para Node: con él, prueba/demo.js revisa la demostración con sql.js en GitHub.
  esbuild.build({ ...comun, ...demoComun, minify: false, platform: 'node', format: 'cjs', entryPoints: { 'demo-servidor': path.join(DEMO, 'servidor.js') }, outExtension: { '.js': '.cjs' }, plugins: [aliasDemo(null)] }),
]) : Promise.resolve(console.log('  (Sin sql.js: no se compiló la App de demostración. Se instala con «npm install».)')));

Promise.all([
  esbuild.build({ ...comun, entryPoints: { app: path.join(raiz, 'src', 'main.jsx') }, define: define('escritorio') }),
  esbuild.build({ ...comun, entryPoints: { movil: path.join(raiz, 'src', 'movil', 'main.jsx') }, define: define('movil') }),
  construirDemo(),
]).then(() => {
  // Copia de la App móvil para el APK (Capacitor): movil.html como página de inicio, con rutas relativas.
  const apk = path.join(dist, 'apk');
  fs.mkdirSync(apk, { recursive: true });
  copiarFuentes(path.join(dist, 'fuentes'));
  copiarFuentes(path.join(apk, 'fuentes'));
  for (const f of ['movil.js', 'movil.css', 'movil.webmanifest', 'marca.svg', 'icono-180.png', 'icono-192.png', 'icono-512.png']) if (fs.existsSync(path.join(dist, f))) fs.copyFileSync(path.join(dist, f), path.join(apk, f));
  const html = fs.readFileSync(path.join(dist, 'movil.html'), 'utf8').replace(/(href|src)="\/(?!\/)/g, '$1="./');
  fs.writeFileSync(path.join(apk, 'index.html'), html);
  // Copia de la App de demostración para su APK (y en /demo/ del servidor, para verla en el navegador).
  if (MOTOR) {
    for (const carpeta of ['apk-demo', 'demo']) {
      const d = path.join(dist, carpeta);
      fs.mkdirSync(d, { recursive: true });
      copiarFuentes(path.join(d, 'fuentes'));
      for (const f of ['movil-demo.js', 'movil-demo.css', 'marca.svg']) if (fs.existsSync(path.join(dist, f))) fs.copyFileSync(path.join(dist, f), path.join(d, f));
      if (WASM && MOTOR === 'motor-navegador.js') fs.copyFileSync(WASM, path.join(d, 'sql-wasm.wasm'));
      const pagina = fs.readFileSync(path.join(dist, 'movil.html'), 'utf8')
        .replace('<title>CLIDEP</title>', '<title>CLIDEP Demo</title>').replace(/\s*<link rel="manifest"[^>]*>/, '')
        .replace(/movil\.(js|css)/g, 'movil-demo.$1').replace(/(href|src)="\/(?!\/)/g, '$1="./');
      fs.writeFileSync(path.join(d, 'index.html'), pagina);
    }
  }
  console.log('Cliente compilado en cliente/dist (escritorio y App móvil).');
}).catch(() => process.exit(1));
