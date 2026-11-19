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
let servidor = (leer('clidep_servidor') || '').replace(/\/+$/, '');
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
export async function iniciarSesion(datos) {
  const r = await api('POST', '/nucleo/sesion', datos);
  fijarToken(r.token, r.usuario.base || 'operacion');
  return r;
}

export async function api(metodo, ruta, cuerpo, { crudo } = {}) {
  let r;
  try {
    r = await fetch(servidor + '/api' + ruta, {
      method: metodo,
      headers: { ...(crudo ? { 'Content-Type': crudo.type || 'image/jpeg' } : { 'Content-Type': 'application/json' }), 'X-Base': base, ...(token ? { Authorization: 'Bearer ' + token } : {}) },
      body: crudo || (cuerpo !== undefined ? JSON.stringify(cuerpo) : undefined),
    });
  } catch (e) {
    throw new ErrorApi('Sin conexión con el servidor.', 0, { sinRed: true });
  }
  const j = await r.json().catch(() => ({}));
  if (r.status === 401 && ruta !== '/nucleo/sesion') { fijarToken(null); window.dispatchEvent(new Event('clidep:salir')); }
  if (!r.ok) throw new ErrorApi(j.error || 'Error ' + r.status, r.status, j);
  if (metodo !== 'GET') avisar();
  return j;
}
export const get = (r) => api('GET', r);
export const post = (r, c) => api('POST', r, c || {});
export const put = (r, c) => api('PUT', r, c || {});
export const del = (r) => api('DELETE', r);
export const subirFoto = (archivo) => api('POST', '/inventario/fotos', undefined, { crudo: archivo });
export const qs = (o) => { const p = Object.entries(o).filter(([, v]) => v !== '' && v !== null && v !== undefined); return p.length ? '?' + new URLSearchParams(p).toString() : ''; };
