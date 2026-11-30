// App móvil · En segundo plano · Envío y sincronización (DFD 3.0 · 5.0).
//   · Guardado sin señal: lo capturado se guarda en el celular con su uuid_cliente y su estado de envío.
//     Las fotos se guardan aparte, en IndexedDB (fotos.js), porque no caben muchas en localStorage.
//   · Reenvío automático: cada pocos segundos y al volver la señal, se reenvía lo pendiente; el número de intentos
//     es local del celular (no va a la base). El servidor reconoce el uuid_cliente y no duplica el registro.
//   · Si la sesión venció, lo pendiente espera a que se vuelva a iniciar sesión; no se marca como error.
import { api, subirFoto, baseActual, servidorInalcanzable, alCambiarRed, hayToken, usuarioRecordado } from '../api.js';
import { guardarFoto, leerFoto, borrarFotos, esLocal, limpiar } from './fotos.js';

// Cada base (operación o prueba) tiene su propia cola en el celular.
const CLAVE = () => 'clidep_movil_cola' + (baseActual() === 'prueba' ? '_prueba' : '');
const CLAVE_SENAL = 'clidep_movil_sin_senal';
const oyentes = new Set();
const avisar = (e) => oyentes.forEach((f) => f(e));
const todo = () => { try { return JSON.parse(localStorage.getItem(CLAVE()) || '[]'); } catch (_) { return []; } };
// Cada captura es de quien la hizo: si otra persona entra en el mismo celular, no se envía con su cuenta.
const yo = () => (usuarioRecordado() || {}).id_usuario || null;
const mio = (x) => !x.id_usuario || x.id_usuario === yo();
const leer = () => todo().filter(mio);
function guardar(c) {
  const otros = todo().filter((x) => !mio(x));
  try { localStorage.setItem(CLAVE(), JSON.stringify([...otros, ...c])); }
  catch (_) { throw new Error('No hay espacio en el celular para guardar la captura. Libera espacio o envía lo pendiente con señal.'); }
  avisar();
}
export const cola = () => leer();
export const escuchar = (f) => { oyentes.add(f); return () => oyentes.delete(f); };
// «Simular sin señal» solo existe en la base de prueba; en la de operación cuenta la señal real.
export const puedeSimular = () => baseActual() === 'prueba';
export const simulada = () => { try { return puedeSimular() && localStorage.getItem(CLAVE_SENAL) === '1'; } catch (_) { return false; } };
// En la App de demostración todo corre dentro del celular: la red del teléfono no cuenta, solo «Simular sin señal».
const sinRed = () => typeof navigator !== 'undefined' && !navigator.onLine && !(typeof window !== 'undefined' && window.__CLIDEP_DEMO__);
export const sinSenal = () => simulada() || sinRed() || servidorInalcanzable();
export function simularSinSenal(si) { try { localStorage.setItem(CLAVE_SENAL, si ? '1' : '0'); } catch (_) { /* */ } avisar(); if (!si) sincronizar(true); }

// Fotos de una captura (evidencias y fotos por renglón).
const fotosDe = (c) => [...(c.evidencias || []), ...((c.renglones || []).map((r) => r.foto).filter(Boolean))];
async function subir(ref) {
  if (esLocal(ref)) return (await subirFoto(await leerFoto(ref))).url;
  if (String(ref).startsWith('data:')) return (await subirFoto(await (await fetch(ref)).blob())).url;
  return ref;
}
async function prepararFotos(cuerpo) {
  const c = JSON.parse(JSON.stringify(cuerpo));
  if (c.evidencias) c.evidencias = await Promise.all(c.evidencias.map(subir));
  if (c.renglones) for (const r of c.renglones) if (r.foto) r.foto = await subir(r.foto);
  return c;
}

// Agrega a la cola (Guardado sin señal) y trata de enviar de inmediato. Lanza un error si no se pudo guardar.
export async function encolar({ uuid_cliente, metodo = 'POST', ruta, cuerpo, titulo, clave }) {
  if (leer().some((x) => x.uuid_cliente === uuid_cliente)) return sincronizar();
  guardar([...leer(), { uuid_cliente, metodo, ruta, cuerpo, titulo, clave: clave || null, id_usuario: yo(), intentos: 0, estado: 'por enviar', creado: new Date().toISOString() }]);
  return sincronizar();
}
// ¿Hay algo pendiente con esta clave? (por ejemplo «recepcion:12» para no capturar dos veces la misma entrega)
export const pendiente = (clave) => leer().find((x) => x.clave === clave) || null;

let enviando = false;
export async function sincronizar(forzar) {
  if (enviando || simulada() || sinRed() || !hayToken()) return { enviados: 0 };
  if (servidorInalcanzable() && !forzar && leer().every((x) => x.estado !== 'por enviar')) return { enviados: 0 };
  enviando = true;
  let enviados = 0;
  try {
    for (const item of leer().filter((x) => x.estado === 'por enviar')) {
      const actual = () => leer().find((x) => x.uuid_cliente === item.uuid_cliente);
      try {
        const c = await prepararFotos(item.cuerpo);
        const r = await api(item.metodo, item.ruta, c);
        guardar(leer().filter((x) => x.uuid_cliente !== item.uuid_cliente));
        borrarFotos(fotosDe(item.cuerpo));
        enviados++;
        avisar({ enviado: item, respuesta: r });
      } catch (e) {
        const a = actual(); if (!a) continue;
        if (e.estado === 401) break;   // sesión vencida: espera al nuevo inicio de sesión
        a.intentos += 1;
        if (!e.sinRed) { a.estado = 'error'; a.error = e.message; }
        try { guardar(leer().map((x) => (x.uuid_cliente === a.uuid_cliente ? a : x))); } catch (_) { /* */ }
        if (e.sinRed) break;
      }
    }
  } finally { enviando = false; }
  return { enviados };
}
export function quitar(uuid_cliente) { const x = leer().find((y) => y.uuid_cliente === uuid_cliente); guardar(leer().filter((y) => y.uuid_cliente !== uuid_cliente)); if (x) borrarFotos(fotosDe(x.cuerpo)); }
export function reintentar(uuid_cliente) { guardar(leer().map((x) => (x.uuid_cliente === uuid_cliente ? { ...x, estado: 'por enviar', error: null } : x))); return sincronizar(true); }

// Fotos que siguen en uso (cola y borradores): las demás se limpian al abrir la app.
export function limpiarFotos(borradores) {
  const enUso = [...leer().flatMap((x) => fotosDe(x.cuerpo)), ...borradores.flatMap((b) => (b ? [...(b.evidencias || []), ...Object.values(b.renglones || {}).map((r) => r.foto).filter(Boolean)] : []))];
  limpiar(enUso);
}

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => { avisar(); sincronizar(true); });
  window.addEventListener('offline', () => avisar());
  alCambiarRed(() => avisar());
  setInterval(() => {
    if (servidorInalcanzable() && hayToken() && !leer().some((x) => x.estado === 'por enviar')) api('GET', '/servidor').catch(() => {});   // ¿ya volvió el servidor?
    sincronizar(true);
  }, 8000);
}

// Reduce una foto a 1280 px como máximo y la guarda en el celular. Devuelve su referencia («local:…»),
// o la foto en texto si el celular no tiene IndexedDB.
export function reducir(archivo) {
  return new Promise((ok, mal) => {
    const img = new Image();
    const src = URL.createObjectURL(archivo);
    img.onerror = () => { URL.revokeObjectURL(src); mal(new Error('No se pudo leer la foto. Vuelve a tomarla.')); };
    img.onload = () => {
      URL.revokeObjectURL(src);
      const f = Math.min(1, 1280 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * f); c.height = Math.round(img.height * f);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      c.toBlob((b) => {
        if (!b) return ok(c.toDataURL('image/jpeg', 0.8));
        guardarFoto(b).then(ok).catch(() => ok(c.toDataURL('image/jpeg', 0.75)));
      }, 'image/jpeg', 0.82);
    };
    img.src = src;
  });
}
