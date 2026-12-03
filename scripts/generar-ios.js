// Genera la App de iPhone (iOS) de CLIDEP con Capacitor: la misma App móvil del APK, conectada de fábrica al servidor
// en la nube (CLIDEP_SERVIDOR=https://…).
//
// Uso (solo en macOS con Xcode y CocoaPods; en GitHub se corre en una máquina Mac, ver .github/workflows/ios.yml):
//   CLIDEP_SERVIDOR=https://… node scripts/generar-ios.js
//
// Resultado:
//   · movil-ios/ios/App/App.xcworkspace — el proyecto de Xcode, listo para firmarlo con una cuenta de Apple Developer
//     y subirlo a TestFlight o a la App Store (Product › Archive).
//   · instaladores/CLIDEP-iOS-simulador-<versión>.zip — la App compilada para el simulador de iPhone de Xcode
//     (no necesita firma). En un iPhone real solo se instala firmada: eso requiere la cuenta de Apple Developer.
const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const RAIZ = path.join(__dirname, '..');
const PROY = path.join(RAIZ, 'movil-ios');
const VERSION = require(path.join(RAIZ, 'package.json')).version;
const correr = (cmd, cwd = PROY) => execSync(cmd, { cwd, stdio: 'inherit', env: process.env });
const copiarDir = (de, a) => { fs.mkdirSync(a, { recursive: true }); for (const f of fs.readdirSync(de)) { const x = path.join(de, f); const y = path.join(a, f); fs.statSync(x).isDirectory() ? copiarDir(x, y) : fs.copyFileSync(x, y); } };
const paso = (n, t) => console.log(`\n[${n}/5] ${t}`);

if (process.platform !== 'darwin') throw new Error('La App de iPhone solo se compila en macOS con Xcode (en GitHub: el flujo «App de iPhone»).');
if (!/^https:\/\//.test(process.env.CLIDEP_SERVIDOR || '')) throw new Error('Define CLIDEP_SERVIDOR con la dirección https del servidor (iOS no permite servidores sin cifrar).');

paso(1, 'Compilando la App móvil');
correr('node scripts/compilar.js', RAIZ);
const WWW = path.join(RAIZ, 'cliente', 'dist', 'apk');

paso(2, 'Preparando el proyecto Capacitor (movil-ios)');
fs.mkdirSync(PROY, { recursive: true });
fs.writeFileSync(path.join(PROY, 'package.json'), JSON.stringify({
  name: 'clidep-ios', version: VERSION, private: true,
  dependencies: { '@capacitor/ios': '^6.2.0', '@capacitor/app': '^6.0.0', '@capacitor/core': '^6.2.0' },
  devDependencies: { '@capacitor/cli': '^6.2.0' },
}, null, 2));
fs.writeFileSync(path.join(PROY, 'capacitor.config.json'), JSON.stringify({
  appId: 'mx.clidep.movil', appName: 'CLIDEP', webDir: 'www',
  ios: { contentInset: 'automatic', backgroundColor: '#F5F4F8' },
}, null, 2));
fs.rmSync(path.join(PROY, 'www'), { recursive: true, force: true });
copiarDir(WWW, path.join(PROY, 'www'));
if (!fs.existsSync(path.join(PROY, 'node_modules', '@capacitor', 'ios'))) correr('npm install --no-audit --no-fund');
if (!fs.existsSync(path.join(PROY, 'ios'))) correr('npx cap add ios');

paso(3, 'Permisos de cámara y fotos, nombre, versión e ícono');
const plist = path.join(PROY, 'ios', 'App', 'App', 'Info.plist');
let p = fs.readFileSync(plist, 'utf8');
const clave = (k, v) => { if (!p.includes(`<key>${k}</key>`)) p = p.replace(/<dict>\n/, `<dict>\n\t<key>${k}</key>\n\t<string>${v}</string>\n`); };
clave('NSCameraUsageDescription', 'CLIDEP usa la cámara para tomar la foto de la mercancía recibida y de los conteos.');
clave('NSPhotoLibraryUsageDescription', 'CLIDEP abre tus fotos para adjuntar la imagen de la mercancía o del conteo.');
p = p.replace(/(<key>CFBundleDisplayName<\/key>\s*<string>)[^<]*(<\/string>)/, '$1CLIDEP$2');
fs.writeFileSync(plist, p);
const pbx = path.join(PROY, 'ios', 'App', 'App.xcodeproj', 'project.pbxproj');
const [a, b, c] = VERSION.split('.').map(Number);
fs.writeFileSync(pbx, fs.readFileSync(pbx, 'utf8').replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${VERSION};`).replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${a * 10000 + b * 100 + c};`));
const iconos = path.join(PROY, 'ios', 'App', 'App', 'Assets.xcassets', 'AppIcon.appiconset');
fs.copyFileSync(path.join(RAIZ, 'recursos', 'ios', 'AppIcon-512@2x.png'), path.join(iconos, 'AppIcon-512@2x.png'));
correr('npx cap sync ios');

paso(4, 'Compilando para el simulador de iPhone (sin firma)');
const derivados = path.join(PROY, 'build');
correr(`xcodebuild -workspace ios/App/App.xcworkspace -scheme App -configuration Release -sdk iphonesimulator -destination "generic/platform=iOS Simulator" -derivedDataPath "${derivados}" CODE_SIGNING_ALLOWED=NO build`);

paso(5, 'Empaquetando');
const app = path.join(derivados, 'Build', 'Products', 'Release-iphonesimulator', 'App.app');
if (!fs.existsSync(app)) throw new Error('No se encontró App.app después de compilar.');
fs.mkdirSync(path.join(RAIZ, 'instaladores'), { recursive: true });
const zip = path.join(RAIZ, 'instaladores', `CLIDEP-iOS-simulador-${VERSION}.zip`);
fs.rmSync(zip, { force: true });
correr(`ditto -c -k --keepParent "${app}" "${zip}"`);
console.log(`\nListo: ${path.relative(RAIZ, zip)} y el proyecto de Xcode en movil-ios/ios/App/App.xcworkspace`);
