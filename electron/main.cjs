// Aplicación de escritorio del Sistema CLIDEP (Electron). Es lo que se empaqueta como .exe.
//
// La primera vez abre la configuración y pregunta cómo trabajará esta computadora:
//   · «Esta computadora es el servidor»: usa el MySQL de esta computadora, crea las bases (operación y prueba) si
//     hace falta y enciende aquí la API. Las demás computadoras y la App móvil se conectan a ella por la red.
//   · «Conectarse a un servidor»: solo abre el sistema que corre en otra computadora de la clínica o en la nube.
// La configuración se guarda en la carpeta de datos de la aplicación (%APPDATA%\Sistema CLIDEP\config.json).
const { app, BrowserWindow, Menu, ipcMain, dialog, shell, clipboard } = require('electron');
const path = require('path');
// Logotipo de CLIDEP para las ventanas (barra de tareas y esquina de la ventana).
const ICONO = path.join(__dirname, '..', 'recursos', 'icono.png');
const fs = require('fs');
const crypto = require('crypto');

const RAIZ = path.join(__dirname, '..');
const DATOS = () => app.getPath('userData');
const ARCHIVO = () => path.join(DATOS(), 'config.json');
const leerConfig = () => { try { return JSON.parse(fs.readFileSync(ARCHIVO(), 'utf8')); } catch (_) { return null; } };
const guardarConfig = (c) => { fs.mkdirSync(DATOS(), { recursive: true }); fs.writeFileSync(ARCHIVO(), JSON.stringify(c, null, 2)); };

let ventana = null;
let servidorEncendido = null;   // puerto, si esta computadora es el servidor

// Variables de entorno que lee el servidor (servidor/bd.js, auth.js…) a partir de la configuración guardada.
function entornoServidor(c) {
  Object.assign(process.env, {
    DB_HOST: c.conexion.host || 'localhost', DB_PORT: String(c.conexion.port || 3306),
    DB_USER: c.conexion.user || 'root', DB_PASSWORD: c.conexion.password || '',
    DB_SSL: c.conexion.nube ? '1' : '0',
    PORT: String(c.puerto || 3000), JWT_SECRETO: c.jwt, ETL_MINUTOS: '5',
    DIR_FOTOS: path.join(DATOS(), 'fotos'),
  });
}

// ---------------------------------------------------------------- ventana de configuración
function abrirConfiguracion() {
  const w = new BrowserWindow({
    width: 760, height: 760, minWidth: 640, minHeight: 600, title: 'Configuración del Sistema CLIDEP', icon: ICONO, backgroundColor: '#F4F3F7', autoHideMenuBar: true,
    webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, nodeIntegration: false },
  });
  w.loadFile(path.join(__dirname, 'configuracion.html'));
  if (ventana) ventana.close();
  ventana = w;
}

ipcMain.handle('config:leer', () => {
  const c = leerConfig();
  if (!c) return null;
  return { ...c, conexion: c.conexion ? { ...c.conexion, password: c.conexion.password ? '••••••••' : '' } : undefined, jwt: undefined };
});
ipcMain.handle('mysql:probar', async (_, conexion) => {
  try { return { ok: true, ...(await require(path.join(RAIZ, 'scripts', 'instalador.js')).probarConexion(conexionReal(conexion))) }; }
  catch (e) { return { ok: false, error: mensajeMysql(e) }; }
});
ipcMain.handle('mysql:instalar', async (e, { conexion, admin, prueba }) => {
  const lineas = [];
  process.env.DIR_FOTOS = path.join(DATOS(), 'fotos');   // las fotos de ejemplo de la base de prueba van a la carpeta de datos
  try {
    const r = await require(path.join(RAIZ, 'scripts', 'instalador.js')).instalar({
      conexion: conexionReal(conexion), operacion: 'crear-si-falta', prueba, admin,
      log: (t) => { lineas.push(t); e.sender.send('mysql:avance', t); },
    });
    return { ok: true, ...r };
  } catch (x) { return { ok: false, error: mensajeMysql(x), lineas }; }
});
ipcMain.handle('servidor:probar', async (_, url) => {
  try {
    const u = normalizarUrl(url);
    const r = await fetch(u + '/api/servidor', { signal: AbortSignal.timeout(6000) });
    const j = await r.json();
    if (j.sistema !== 'CLIDEP') throw new Error();
    return { ok: true, url: u, prueba: j.prueba };
  } catch (_) { return { ok: false, error: 'No se encontró el Sistema CLIDEP en esa dirección. Revisa la dirección y que el servidor esté encendido.' }; }
});
ipcMain.handle('config:guardar', async (_, c) => {
  const anterior = leerConfig() || {};
  const nueva = { modo: c.modo, puerto: Number(c.puerto) || 3000, jwt: anterior.jwt || crypto.randomBytes(32).toString('hex') };
  if (c.modo === 'servidor') nueva.conexion = conexionReal(c.conexion);
  else nueva.url = normalizarUrl(c.url);
  guardarConfig(nueva);
  app.relaunch(); app.exit(0);
});

// La contraseña de MySQL no regresa a la ventana; si viene enmascarada, se usa la guardada.
function conexionReal(c = {}) {
  const g = (leerConfig() || {}).conexion || {};
  const r = { host: c.host || 'localhost', port: Number(c.port) || 3306, user: c.user || 'root', password: c.password === '••••••••' ? g.password || '' : c.password || '', nube: !!c.nube };
  // Base en la nube: conexión cifrada (con los certificados de AWS si es una base de Amazon).
  if (r.nube) Object.defineProperty(r, 'ssl', { value: require(path.join(RAIZ, 'servidor', 'ssl.js')).opcionesSsl({ DB_SSL: '1', DB_HOST: r.host }).ssl, enumerable: false });
  return r;
}
function normalizarUrl(u) {
  let x = String(u || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//.test(x)) x = 'http://' + x;
  if (x.startsWith('http://') && !/:\d+$/.test(x.replace(/^http:\/\//, ''))) x += ':3000';
  return x;
}
function mensajeMysql(e) {
  const m = e.sqlMessage || e.message || String(e);
  if (e.code === 'ECONNREFUSED') return 'No hay un MySQL encendido en esa dirección y puerto.';
  if (e.code === 'ER_ACCESS_DENIED_ERROR') return 'MySQL rechazó el usuario o la contraseña.';
  if (e.code === 'ETIMEDOUT') return 'La base no respondió. Si está en la nube, revisa que permita conexiones desde esta red.';
  if (/certificate|self.signed/i.test(m)) return 'No se pudo comprobar el certificado de la base en la nube.';
  return m;
}

// ---------------------------------------------------------------- sistema
async function abrirSistema(c) {
  let url = c.url;
  if (c.modo === 'servidor') {
    entornoServidor(c);
    try { servidorEncendido = await require(path.join(RAIZ, 'servidor', 'index.js')).iniciar(); }
    catch (e) {
      const r = dialog.showMessageBoxSync({ type: 'error', title: 'Sistema CLIDEP', message: 'No se pudo encender el servidor.', detail: (e.code === 'EADDRINUSE' ? `El puerto ${c.puerto} ya está ocupado por otro programa.` : mensajeMysql(e)) + '\n\nRevisa que MySQL esté encendido o cambia la configuración.', buttons: ['Abrir configuración', 'Salir'] });
      if (r === 0) abrirConfiguracion(); else app.quit();
      return;
    }
    url = `http://localhost:${servidorEncendido}`;
  }
  const w = new BrowserWindow({ width: 1440, height: 900, minWidth: 1024, minHeight: 680, title: 'Sistema CLIDEP', icon: ICONO, backgroundColor: '#F4F3F7', show: false });
  w.once('ready-to-show', () => { w.maximize(); w.show(); });
  w.webContents.setWindowOpenHandler(({ url: destino }) => {
    // La App móvil se abre en su propia ventana del tamaño de un celular; WhatsApp y las fotos, en el navegador.
    if (destino.startsWith(url + '/movil')) return { action: 'allow', overrideBrowserWindowOptions: { width: 430, height: 900, title: 'App móvil CLIDEP', icon: ICONO, autoHideMenuBar: true } };
    shell.openExternal(destino); return { action: 'deny' };
  });
  w.webContents.on('did-fail-load', (_, codigo, desc, destino) => {
    if (c.modo !== 'cliente' || !destino.startsWith(url)) return;
    const r = dialog.showMessageBoxSync(w, { type: 'warning', title: 'Sistema CLIDEP', message: 'No hay conexión con el servidor.', detail: `${url}\n\nRevisa que el servidor esté encendido y que esta computadora esté en la misma red.`, buttons: ['Reintentar', 'Abrir configuración', 'Salir'] });
    if (r === 0) w.loadURL(url); else if (r === 1) abrirConfiguracion(); else app.quit();
  });
  if (c.modo === 'servidor') {
    // Esta computadora atiende a las demás y a la App móvil: avisar antes de cerrar.
    w.on('close', (e) => {
      const r = dialog.showMessageBoxSync(w, { type: 'question', title: 'Sistema CLIDEP', message: '¿Cerrar el Sistema CLIDEP?', detail: 'Esta computadora es el servidor: si cierras el sistema, las demás computadoras y la App móvil dejan de poder usarlo hasta que lo vuelvas a abrir.', buttons: ['Cerrar', 'Cancelar'], defaultId: 1, cancelId: 1 });
      if (r === 1) e.preventDefault();
    });
  }
  w.loadURL(url);
  ventana = w;
  menu(c, url);
}

function menu(c, url) {
  const direcciones = () => (c.modo === 'servidor' ? require(path.join(RAIZ, 'servidor', 'red.js')).direcciones().map((ip) => `http://${ip}:${servidorEncendido}`) : [url]);
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'Sistema', submenu: [
      { label: 'Recargar', accelerator: 'F5', click: () => ventana && ventana.reload() },
      { label: 'Abrir la App móvil en una ventana', click: () => ventana && ventana.webContents.executeJavaScript(`window.open('${url}/movil')`) },
      { type: 'separator' },
      { label: 'Configuración de conexión…', click: abrirConfiguracion },
      { type: 'separator' },
      { label: 'Salir', role: 'quit' },
    ] },
    { label: 'Ver', submenu: [{ role: 'zoomIn', label: 'Acercar' }, { role: 'zoomOut', label: 'Alejar' }, { role: 'resetZoom', label: 'Tamaño normal' }, { type: 'separator' }, { role: 'togglefullscreen', label: 'Pantalla completa' }] },
    { label: 'Ayuda', submenu: [
      { label: 'Dirección para la App móvil y otras computadoras', click: () => {
        const d = direcciones();
        const r = dialog.showMessageBoxSync(ventana, { type: 'info', title: 'Sistema CLIDEP', message: c.modo === 'servidor' ? 'Esta computadora es el servidor.' : 'Esta computadora se conecta al servidor:', detail: `${d.join('\n')}\n\nEscribe esta dirección en la App móvil (la primera vez que se abre) o en la configuración de las otras computadoras. Deben estar en la misma red.`, buttons: ['Copiar', 'Cerrar'] });
        if (r === 0) clipboard.writeText(d[0] || '');
      } },
      { label: 'Carpeta de datos (fotos y configuración)', click: () => shell.openPath(DATOS()) },
    ] },
  ]));
}

// Una sola copia abierta a la vez (si ya está abierta, se trae al frente).
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (ventana) { if (ventana.isMinimized()) ventana.restore(); ventana.focus(); } });
  app.whenReady().then(() => {
    const c = leerConfig();
    if (!c || !c.modo) abrirConfiguracion();
    else abrirSistema(c);
  });
  app.on('window-all-closed', () => app.quit());
}
