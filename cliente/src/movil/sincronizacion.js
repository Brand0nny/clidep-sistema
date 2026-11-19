// App móvil · En segundo plano · Envío y sincronización (DFD 3.0 · 5.0).
//   · Guardado sin señal: lo capturado se guarda en el celular con su uuid_cliente y su estado de envío.
//   · Reenvío automático: cada pocos segundos y al volver la señal, se reenvía lo pendiente; el número de intentos
//     es local del celular (no va a la base). El servidor reconoce el uuid_cliente y no duplica el registro.
import { api, subirFoto, baseActual } from '../api.js';

// Cada base (operación o prueba) tiene su propia cola en el celular.
const CLAVE = () => 'clidep_movil_cola' + (baseActual() === 'prueba' ? '_prueba' : '');
const CLAVE_SENAL = 'clidep_movil_sin_senal';
const oyentes = new Set();
const leer = () => { try { return JSON.parse(localStorage.getItem(CLAVE()) || '[]'); } catch (_) { return []; } };
const guardar = (c) => { try { localStorage.setItem(CLAVE(), JSON.stringify(c)); } catch (_) { /* almacenamiento lleno */ } oyentes.forEach((f) => f()); };
export const cola = () => leer();
export const escuchar = (f) => { oyentes.add(f); return () => oyentes.delete(f); };
// «Simular sin señal» solo existe en la base de prueba; en la de operación cuenta la señal real.
export const puedeSimular = () => baseActual() === 'prueba';
export const sinSenal = () => { try { return (puedeSimular() && localStorage.getItem(CLAVE_SENAL) === '1') || !navigator.onLine; } catch (_) { return false; } };
export function simularSinSenal(si) { try { localStorage.setItem(CLAVE_SENAL, si ? '1' : '0'); } catch (_) { /* */ } oyentes.forEach((f) => f()); if (!si) sincronizar(); }

async function subirDataUrl(d) { const b = await (await fetch(d)).blob(); return (await subirFoto(b)).url; }
async function prepararFotos(cuerpo) {
  const c = JSON.parse(JSON.stringify(cuerpo));
  if (c.evidencias) c.evidencias = await Promise.all(c.evidencias.map((f) => (String(f).startsWith('data:') ? subirDataUrl(f) : f)));
  if (c.renglones) for (const r of c.renglones) if (r.foto && String(r.foto).startsWith('data:')) r.foto = await subirDataUrl(r.foto);
  return c;
}

// Agrega a la cola (Guardado sin señal) y trata de enviar de inmediato.
export async function encolar({ uuid_cliente, metodo = 'POST', ruta, cuerpo, titulo }) {
  guardar([...leer(), { uuid_cliente, metodo, ruta, cuerpo, titulo, intentos: 0, estado: 'por enviar', creado: new Date().toISOString() }]);
  return sincronizar();
}

let enviando = false;
export async function sincronizar() {
  if (enviando || sinSenal()) return { enviados: 0 };
  enviando = true;
  let enviados = 0;
  try {
    for (const item of leer().filter((x) => x.estado === 'por enviar')) {
      const actual = () => leer().find((x) => x.uuid_cliente === item.uuid_cliente);
      try {
        const c = await prepararFotos(item.cuerpo);
        const r = await api(item.metodo, item.ruta, c);
        guardar(leer().filter((x) => x.uuid_cliente !== item.uuid_cliente));
        enviados++;
        oyentes.forEach((f) => f({ enviado: item, respuesta: r }));
      } catch (e) {
        const a = actual(); if (!a) continue;
        a.intentos += 1;
        if (!e.sinRed) { a.estado = 'error'; a.error = e.message; }
        guardar(leer().map((x) => (x.uuid_cliente === a.uuid_cliente ? a : x)));
        if (e.sinRed) break;
      }
    }
  } finally { enviando = false; }
  return { enviados };
}
export function quitar(uuid_cliente) { guardar(leer().filter((x) => x.uuid_cliente !== uuid_cliente)); }
export function reintentar(uuid_cliente) { guardar(leer().map((x) => (x.uuid_cliente === uuid_cliente ? { ...x, estado: 'por enviar', error: null } : x))); return sincronizar(); }

if (typeof window !== 'undefined') {
  window.addEventListener('online', () => sincronizar());
  setInterval(() => sincronizar(), 8000);
}

// Reduce una foto a 1000 px como máximo antes de guardarla en el celular.
export function reducir(archivo) {
  return new Promise((ok) => {
    const img = new Image();
    img.onload = () => {
      const f = Math.min(1, 1000 / Math.max(img.width, img.height));
      const c = document.createElement('canvas'); c.width = Math.round(img.width * f); c.height = Math.round(img.height * f);
      c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
      ok(c.toDataURL('image/jpeg', 0.8));
    };
    img.src = URL.createObjectURL(archivo);
  });
}
