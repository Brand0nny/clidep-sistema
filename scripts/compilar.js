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
for (const f of ['index.html', 'movil.html', 'movil.webmanifest', 'marca.svg']) if (fs.existsSync(path.join(raiz, f))) fs.copyFileSync(path.join(raiz, f), path.join(dist, f));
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
const define = (app) => ({ 'process.env.NODE_ENV': '"production"', __APP__: JSON.stringify(app) });
Promise.all([
  esbuild.build({ ...comun, entryPoints: { app: path.join(raiz, 'src', 'main.jsx') }, define: define('escritorio') }),
  esbuild.build({ ...comun, entryPoints: { movil: path.join(raiz, 'src', 'movil', 'main.jsx') }, define: define('movil') }),
]).then(() => {
  // Copia de la App móvil para el APK (Capacitor): movil.html como página de inicio, con rutas relativas.
  const apk = path.join(dist, 'apk');
  fs.mkdirSync(apk, { recursive: true });
  copiarFuentes(path.join(dist, 'fuentes'));
  copiarFuentes(path.join(apk, 'fuentes'));
  for (const f of ['movil.js', 'movil.css', 'movil.webmanifest', 'marca.svg']) if (fs.existsSync(path.join(dist, f))) fs.copyFileSync(path.join(dist, f), path.join(apk, f));
  const html = fs.readFileSync(path.join(dist, 'movil.html'), 'utf8').replace(/(href|src)="\/(?!\/)/g, '$1="./');
  fs.writeFileSync(path.join(apk, 'index.html'), html);
  console.log('Cliente compilado en cliente/dist (escritorio y App móvil).');
}).catch(() => process.exit(1));
