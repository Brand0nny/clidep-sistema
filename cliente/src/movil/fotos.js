// Fotos tomadas en el celular, guardadas en IndexedDB mientras no se envían.
// localStorage tiene poco espacio (unos 5 MB) y unas cuantas fotos lo llenan; IndexedDB guarda cientos.
// Una foto guardada se referencia como «local:<id>»; si IndexedDB no existe, se usa la foto en texto (data:).
import { useEffect, useState } from 'react';
import { esApk, servidorActual } from '../api.js';

const BD = 'clidep_fotos';
let bd = null;
function abrir() {
  if (bd) return bd;
  bd = new Promise((ok, mal) => {
    if (typeof indexedDB === 'undefined') return mal(new Error('sin IndexedDB'));
    const r = indexedDB.open(BD, 1);
    r.onupgradeneeded = () => r.result.createObjectStore('fotos');
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error);
  });
  bd.catch(() => { bd = null; });
  return bd;
}
function tx(modo, hacer) {
  return abrir().then((db) => new Promise((ok, mal) => {
    const t = db.transaction('fotos', modo);
    const s = t.objectStore('fotos');
    const r = hacer(s);
    t.oncomplete = () => ok(r && r.result);
    t.onerror = () => mal(t.error);
    t.onabort = () => mal(t.error || new Error('No hay espacio en el celular para guardar la foto.'));
  }));
}

export const esLocal = (ref) => String(ref || '').startsWith('local:');

// Guarda la foto (Blob) y devuelve su referencia.
export async function guardarFoto(blob) {
  const id = (crypto.randomUUID ? crypto.randomUUID() : String(Date.now()) + Math.random().toString(16).slice(2));
  await tx('readwrite', (s) => s.put({ blob, creada: Date.now() }, id));
  return 'local:' + id;
}
export async function leerFoto(ref) {
  const x = await tx('readonly', (s) => s.get(ref.slice(6)));
  if (!x) throw new Error('La foto ya no está en el celular.');
  return x.blob;
}
export function borrarFotos(refs) { const ids = refs.filter(esLocal).map((r) => r.slice(6)); if (ids.length) tx('readwrite', (s) => ids.forEach((id) => s.delete(id))).catch(() => {}); }

// Limpia las fotos que ya no usa ningún borrador ni nada pendiente de enviar (más de 3 días sin uso).
export async function limpiar(enUso) {
  try {
    const usadas = new Set(enUso.filter(esLocal).map((r) => r.slice(6)));
    const db = await abrir();
    await new Promise((ok) => {
      const t = db.transaction('fotos', 'readwrite'); const s = t.objectStore('fotos');
      const c = s.openCursor();
      c.onsuccess = () => { const k = c.result; if (!k) return; if (!usadas.has(k.key) && Date.now() - (k.value.creada || 0) > 3 * 864e5) k.delete(); k.continue(); };
      t.oncomplete = ok; t.onerror = ok;
    });
  } catch (_) { /* */ }
}

// <img> para una foto local o normal.
// Una foto que ya está en el servidor («/fotos/…»): en la App instalada hay que pedirla a la dirección del servidor.
// En la App de demostración las fotos del «servidor» están guardadas en el mismo celular.
const completa = (ref) => {
  if (typeof ref === 'string' && ref.startsWith('/fotos/') && typeof window !== 'undefined' && window.__CLIDEP_DEMO_FOTO__) return window.__CLIDEP_DEMO_FOTO__(ref);
  return typeof ref === 'string' && ref.startsWith('/') && esApk() ? servidorActual() + ref : ref;
};
export function useFoto(ref) {
  const [src, setSrc] = useState(esLocal(ref) ? '' : completa(ref));
  useEffect(() => {
    if (!esLocal(ref)) { setSrc(completa(ref)); return undefined; }
    let url = ''; let vivo = true;
    leerFoto(ref).then((b) => { if (vivo) { url = URL.createObjectURL(b); setSrc(url); } }).catch(() => {});
    return () => { vivo = false; if (url) URL.revokeObjectURL(url); };
  }, [ref]);
  return src;
}
