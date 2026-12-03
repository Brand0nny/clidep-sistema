// Cliente de la API REST única. El token de la sesión se guarda en el equipo; la App móvil guarda el suyo aparte.
// __APP__ lo fija el compilador: 'escritorio' o 'movil'.
const MOVIL = __APP__ === 'movil';
const CLAVE = MOVIL ? 'clidep_token_movil' : 'clidep_token';
const leer = (k) => { try { return localStorage.getItem(k); } catch (_) { return null; } };
const escribir = (k, v) => { try { v ? localStorage.setItem(k, v) : localStorage.removeItem(k); } catch (_) { /* sin almacenamiento */ } };
let token = leer(CLAVE);
// Base de datos con la que se trabaja: 'operacion' (la real) o 'prueba' (datos ficticios para practicar).
let base = leer(CLAVE + '_base') || 'operacion';
// Dirección del servidor. Vacía = el mismo servidor que abrió la página (escritorio y navegador).
// La app instalada en el celular (APK) la pide la primera vez.
export const esApk = () => typeof window !== 'undefined' && !!(window.Capacitor && window.Capacitor.isNativePlatform && window.Capacitor.isNativePlatform());
// El APK «nube» trae de fábrica la dirección del servidor en la nube (__SERVIDOR__, la fija el compilador con CLIDEP_SERVIDOR);
// así entra directo sin pedirla. Se puede cambiar después desde la App, como en el APK normal.
const SERVIDOR_FABRICA = typeof __SERVIDOR__ === 'string' ? __SERVIDOR__ : '';
let servidor = (leer('clidep_servidor') || (esApk() ? SERVIDOR_FABRICA : '') || '').replace(/\/+$/, '');
const oyentes = new Set();

export function fijarToken(t, b) {
  token = t;
  escribir(CLAVE, t);
  if (b) { base = b; escribir(CLAVE + '_base', b); }
}
export const hayToken = () => !!token;
export const baseActual = () => base;
export const servidorActual = () => servidor;
export function fijarServidor(url) { servidor = String(url || '').trim().replace(/\/+$/, ''); escribir('clidep_servidor', servidor); }
// Dirección completa de un archivo del servidor (fotos).
export const urlDe = (p) => (p && p.startsWith('/') ? servidor + p : p);
export function alCambiar(fn) { oyentes.add(fn); return () => oyentes.delete(fn); }   // para refrescar vistas tras escribir
const avisar = () => oyentes.forEach((f) => f());

export class ErrorApi extends Error { constructor(m, s, extra) { super(m); this.estado = s; Object.assign(this, extra); } }

// El servidor busca la cuenta y responde con la base a la que pertenece (clínica o prueba).
// La App pide una sesión larga (no se vuelve a escribir la contraseña cada día) y guarda los datos del usuario
// para poder abrirse sin señal.
export async function iniciarSesion(datos) {
  base = 'operacion';   // la base la decide el servidor según la cuenta; no se usa la que recordaba el equipo
  const r = await api('POST', '/nucleo/sesion', { ...datos, ...(MOVIL ? { dispositivo: 'movil' } : {}) });
  fijarToken(r.token, r.usuario.base || 'operacion');
  if (MOVIL) recordarUsuario(r.usuario);
  return r;
}
const CLAVE_USUARIO = 'clidep_usuario_movil';
export function usuarioRecordado() { try { return JSON.parse(leer(CLAVE_USUARIO) || 'null'); } catch (_) { return null; } }
let dueno = (usuarioRecordado() || {}).id_usuario || 0;   // las copias locales son de cada usuario
export function recordarUsuario(u) { escribir(CLAVE_USUARIO, u ? JSON.stringify(u) : null); dueno = (u && u.id_usuario) || 0; }

// ---- Señal con el servidor: además de navigator.onLine, cuenta si el servidor dejó de responder
// (el celular puede tener Wi-Fi sin internet, o el servidor estar apagado).
let servidorCaido = false;
const oyentesRed = new Set();
export const servidorInalcanzable = () => servidorCaido;
export function alCambiarRed(fn) { oyentesRed.add(fn); return () => oyentesRed.delete(fn); }
function marcarRed(caido) { if (caido !== servidorCaido) { servidorCaido = caido; oyentesRed.forEach((f) => f(caido)); } }

// ---- Copia local (solo App): lo último que se leyó de cada consulta, para trabajar sin señal.
const CACHE = 'clidep_cache_';
const cacheable = (ruta) => MOVIL && !/^\/(recepcion\/pacientes\?|nucleo\/avisos)/.test(ruta);
function guardarCopia(ruta, j) { try { localStorage.setItem(CACHE + base + dueno + ruta, JSON.stringify({ t: Date.now(), d: j })); } catch (_) { /* sin espacio: no pasa nada */ } }
function leerCopia(ruta) { try { const x = JSON.parse(localStorage.getItem(CACHE + base + dueno + ruta) || 'null'); return x; } catch (_) { return null; } }
export function borrarCopias() { try { Object.keys(localStorage).filter((k) => k.startsWith(CACHE)).forEach((k) => localStorage.removeItem(k)); } catch (_) { /* */ } }

export async function api(metodo, ruta, cuerpo, { crudo } = {}) {
  let r;
  // Sin respuesta en un tiempo razonable se trata como falta de señal (en el celular una conexión mala puede colgarse minutos).
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const reloj = ctrl ? setTimeout(() => ctrl.abort(), crudo ? 90000 : 25000) : null;
  try {
    r = await fetch(servidor + '/api' + ruta, {
      method: metodo,
      headers: { ...(crudo ? { 'Content-Type': crudo.type || 'image/jpeg' } : { 'Content-Type': 'application/json' }), 'X-Base': base, ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: crudo || (cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined),
      ...(ctrl ? { signal: ctrl.signal } : {}),
    });
  } catch (e) {
    marcarRed(true);
    if (metodo === 'GET' && cacheable(ruta)) {
      const c = leerCopia(ruta);
      if (c) { const d = c.d; if (d && typeof d === 'object') Object.defineProperty(d, '__copia', { value: c.t, enumerable: false }); return d; }
    }
    throw new ErrorApi(MOVIL ? 'Sin señal: no se pudo conectar con el servidor.' : 'Sin conexión con el servidor.', 0, { sinRed: true });
  } finally { if (reloj) clearTimeout(reloj); }
  marcarRed(false);
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && ruta !== '/nucleo/sesion') { fijarToken(null); window.dispatchEvent(new Event('clidep:salir')); }
  if (!r.ok) throw new ErrorApi(j.error || 'Error ' + r.status, r.status, j);
  if (metodo === 'GET' && cacheable(ruta)) guardarCopia(ruta, j);
  if (metodo !== 'GET') avisar();
  return j;
}
export const get = (r) => api('GET', r);
export const post = (r, c) => api('POST', r, c || {});
export const put = (r, c) => api('PUT', r, c || {});
export const del = (r) => api('DELETE', r);
export const subirFoto = (archivo) => api('POST', '/inventario/fotos', undefined, { crudo: archivo });
export const qs = (o) => { const p = Object.entries(o).filter(([, v]) => v !== '' && v !== null && v !== undefined); return p.length ? '?' + new URLSearchParams(p).toString() : ''; };
