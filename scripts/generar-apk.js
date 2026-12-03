// Genera el APK de la App móvil de CLIDEP con Capacitor (Android).
// Uso:  npm run apk        (o doble clic en generar-apk.bat en Windows)
//
// Requisitos en la computadora donde se genera:
//   · Node.js 20 o más reciente e internet la primera vez (descarga Capacitor y Gradle).
//   · JDK 17 (viene con Android Studio) y el SDK de Android (Android Studio › SDK Manager, Android 14 / API 34).
//     Si no están en JAVA_HOME y ANDROID_HOME, se buscan en las rutas normales de Android Studio.
//
// Resultado: instaladores/CLIDEP-App-movil-<versión>.apk, firmado con la llave de la carpeta movil-android/llave
// (se crea la primera vez; guárdala: las actualizaciones del APK deben firmarse con la misma llave).
//
// npm run apk-demo  (generar-apk.js --demo): App de DEMOSTRACIÓN «CLIDEP Demo». No se conecta al servidor de la clínica:
// trae dentro el servidor del sistema y una base SQLite (sql.js) con los datos de ejemplo. Se instala aparte de la App real
// (otro identificador) y sale en instaladores/CLIDEP-App-demo-<versión>.apk.
//
// CLIDEP_SERVIDOR=https://… npm run apk -- --nube: la App normal que ya trae la dirección del servidor en la nube
// (sale en instaladores/CLIDEP-App-nube-<versión>.apk).
const { execSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const RAIZ = path.join(__dirname, '..');
const DEMO = process.argv.includes('--demo');
// --nube: la App normal con la dirección del servidor en la nube de fábrica (CLIDEP_SERVIDOR=https://…); sale como CLIDEP-App-nube.
const NUBE = !DEMO && process.argv.includes('--nube');
if (NUBE && !/^https:\/\//.test(process.env.CLIDEP_SERVIDOR || '')) throw new Error('Para --nube define CLIDEP_SERVIDOR con la dirección https del servidor.');
const PROY = path.join(RAIZ, DEMO ? 'movil-android-demo' : 'movil-android');
const LLAVES = path.join(RAIZ, 'movil-android', 'llave'); // la misma llave firma las dos Apps
const VERSION = require(path.join(RAIZ, 'package.json')).version;
const WIN = process.platform === 'win32';
const paso = (n, t) => console.log(`\n[${n}/6] ${t}`);
const correr = (cmd, cwd = PROY, env = {}) => execSync(cmd, { cwd, stdio: 'inherit', env: { ...process.env, ...env } });
const existe = (...p) => fs.existsSync(path.join(...p));
const copiarDir = (de, a) => { fs.mkdirSync(a, { recursive: true }); for (const f of fs.readdirSync(de)) { const x = path.join(de, f); const y = path.join(a, f); fs.statSync(x).isDirectory() ? copiarDir(x, y) : fs.copyFileSync(x, y); } };

function buscarSdk() {
  const c = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT,
    WIN && path.join(process.env.LOCALAPPDATA || '', 'Android', 'Sdk'),
    path.join(os.homedir(), 'Library', 'Android', 'sdk'), path.join(os.homedir(), 'Android', 'Sdk')].filter(Boolean);
  return c.find((d) => fs.existsSync(path.join(d, 'platform-tools')) || fs.existsSync(path.join(d, 'platforms')));
}
function buscarJava() {
  if (process.env.JAVA_HOME && fs.existsSync(path.join(process.env.JAVA_HOME, 'bin'))) return process.env.JAVA_HOME;
  const c = [WIN && 'C:\\Program Files\\Android\\Android Studio\\jbr', WIN && 'C:\\Program Files\\Android\\Android Studio\\jre',
    '/Applications/Android Studio.app/Contents/jbr/Contents/Home', '/opt/android-studio/jbr'].filter(Boolean);
  return c.find((d) => fs.existsSync(path.join(d, 'bin')));
}

(async () => {
  paso(1, 'Revisando Java y el SDK de Android');
  const sdk = buscarSdk();
  const java = buscarJava();
  if (!sdk) throw new Error('No se encontró el SDK de Android. Instala Android Studio (https://developer.android.com/studio), ábrelo una vez para que descargue el SDK, o define ANDROID_HOME.');
  console.log('  SDK de Android: ' + sdk);
  console.log('  Java: ' + (java || 'el del sistema (java en PATH)'));
  const entorno = { ANDROID_HOME: sdk, ANDROID_SDK_ROOT: sdk, ...(java ? { JAVA_HOME: java, PATH: path.join(java, 'bin') + path.delimiter + process.env.PATH } : {}) };

  paso(2, 'Compilando la App móvil');
  correr('node scripts/compilar.js', RAIZ);
  const WWW = path.join(RAIZ, 'cliente', 'dist', DEMO ? 'apk-demo' : 'apk');
  if (DEMO && !existe(WWW, 'sql-wasm.wasm')) throw new Error('Falta sql.js (la base SQLite de la demostración). Corre npm install y vuelve a intentar.');

  paso(3, 'Preparando el proyecto Capacitor (movil-android)');
  fs.mkdirSync(PROY, { recursive: true });
  fs.writeFileSync(path.join(PROY, 'package.json'), JSON.stringify({
    name: DEMO ? 'clidep-movil-demo' : 'clidep-movil', version: VERSION, private: true,
    dependencies: { '@capacitor/android': '^6.2.0', '@capacitor/app': '^6.0.0', '@capacitor/core': '^6.2.0' },
    devDependencies: { '@capacitor/cli': '^6.2.0' },
  }, null, 2));
  fs.writeFileSync(path.join(PROY, 'capacitor.config.json'), JSON.stringify({
    appId: DEMO ? 'mx.clidep.demo' : 'mx.clidep.movil', appName: DEMO ? 'CLIDEP Demo' : 'CLIDEP', webDir: 'www',
    // La app habla con el servidor de la clínica por la red local (http): se permite sin cifrado.
    server: { androidScheme: 'http', cleartext: true },
    android: { allowMixedContent: true, backgroundColor: '#F5F4F8' },
  }, null, 2));
  fs.rmSync(path.join(PROY, 'www'), { recursive: true, force: true });
  copiarDir(WWW, path.join(PROY, 'www'));
  if (!existe(PROY, 'node_modules', '@capacitor', 'android')) correr('npm install');
  if (!existe(PROY, 'android')) correr('npx cap add android', PROY, entorno);

  paso(4, 'Ajustando permisos, nombre e ícono');
  const manifest = path.join(PROY, 'android', 'app', 'src', 'main', 'AndroidManifest.xml');
  let m = fs.readFileSync(manifest, 'utf8');
  if (!m.includes('usesCleartextTraffic')) m = m.replace('<application', '<application\n        android:usesCleartextTraffic="true"');
  for (const p of ['android.permission.CAMERA', 'android.permission.ACCESS_NETWORK_STATE']) {
    if (!m.includes(p)) m = m.replace('</manifest>', `    <uses-permission android:name="${p}" />\n</manifest>`);
  }
  // Desde Android 11 la App solo «ve» la app de Cámara si lo declara aquí. Sin esto, «Tomar foto» no encuentra la cámara
  // y abre la galería (el <input capture> de Capacitor cae al selector de archivos).
  if (!m.includes('android.media.action.IMAGE_CAPTURE')) {
    m = m.replace('</manifest>', '    <queries>\n        <intent>\n            <action android:name="android.media.action.IMAGE_CAPTURE" />\n        </intent>\n    </queries>\n</manifest>');
  }
  if (!m.includes('android.media.action.IMAGE_CAPTURE') || !m.includes('android.permission.CAMERA')) throw new Error('El AndroidManifest no quedó con la cámara declarada.');
  fs.writeFileSync(manifest, m);
  const res = path.join(PROY, 'android', 'app', 'src', 'main', 'res');
  copiarDir(path.join(RAIZ, 'recursos', 'android'), res);
  const fondo = path.join(res, 'values', 'ic_launcher_background.xml');
  if (fs.existsSync(fondo)) fs.writeFileSync(fondo, '<?xml version="1.0" encoding="utf-8"?>\n<resources>\n    <color name="ic_launcher_background">#2A0559</color>\n</resources>\n');
  // Versión del APK = versión del sistema (3.0.0 → código 30000).
  const gradle = path.join(PROY, 'android', 'app', 'build.gradle');
  const [a, b, c] = VERSION.split('.').map(Number);
  fs.writeFileSync(gradle, fs.readFileSync(gradle, 'utf8').replace(/versionCode \d+/, `versionCode ${a * 10000 + b * 100 + c}`).replace(/versionName "[^"]*"/, `versionName "${VERSION}"`));
  correr('npx cap sync android', PROY, entorno);

  paso(5, 'Llave de firma');
  const llaveDir = LLAVES;
  const llave = path.join(llaveDir, 'clidep-movil.jks');
  const claveLlave = process.env.CLIDEP_LLAVE_CONTRASENA || 'clidep-movil';
  if (!fs.existsSync(llave) && process.env.CLIDEP_LLAVE_BASE64) {
    // En GitHub Actions la llave llega como secreto, para que cada APK se instale encima del anterior.
    fs.mkdirSync(llaveDir, { recursive: true });
    fs.writeFileSync(llave, Buffer.from(process.env.CLIDEP_LLAVE_BASE64, 'base64'));
    console.log('  Se usa la llave guardada en los secretos del repositorio.');
  } else if (!fs.existsSync(llave)) {
    fs.mkdirSync(llaveDir, { recursive: true });
    const keytool = java ? `"${path.join(java, 'bin', WIN ? 'keytool.exe' : 'keytool')}"` : 'keytool';
    correr(`${keytool} -genkeypair -v -keystore "${llave}" -alias clidep -keyalg RSA -keysize 2048 -validity 10000 -storepass ${claveLlave} -keypass ${claveLlave} -dname "CN=CLIDEP, O=CLIDEP, L=Monterrey, ST=Nuevo Leon, C=MX"`, PROY, entorno);
    console.log('  Se creó la llave movil-android/llave/clidep-movil.jks. Guárdala junto con su contraseña.');
  } else console.log('  Se usa la llave existente.');

  paso(6, 'Compilando el APK (la primera vez descarga Gradle y tarda varios minutos)');
  const gradlew = WIN ? 'gradlew.bat' : './gradlew';
  if (!WIN) fs.chmodSync(path.join(PROY, 'android', 'gradlew'), 0o755);
  correr(`${gradlew} assembleRelease -Pandroid.injected.signing.store.file="${llave}" -Pandroid.injected.signing.store.password=${claveLlave} -Pandroid.injected.signing.key.alias=clidep -Pandroid.injected.signing.key.password=${claveLlave}`, path.join(PROY, 'android'), entorno);
  const salida = path.join(PROY, 'android', 'app', 'build', 'outputs', 'apk', 'release', 'app-release.apk');
  const destino = path.join(RAIZ, 'instaladores', `CLIDEP-App-${DEMO ? 'demo' : NUBE ? 'nube' : 'movil'}-${VERSION}.apk`);
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  fs.copyFileSync(salida, destino);
  console.log(`\nListo: ${path.relative(RAIZ, destino)}\nCópialo al celular y ábrelo para instalarlo (Android pedirá permitir instalar apps de este origen).\n`);
})().catch((e) => { console.error('\nNo se pudo generar el APK: ' + (e.message || e) + '\n'); process.exit(1); });
