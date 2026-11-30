// APK de DEMOSTRACIÓN de la App móvil: no necesita el servidor de la clínica ni internet.
// Trae dentro el mismo servidor del sistema (cliente/src/demo/servidor.js) con su propia base SQLite:
//   · al abrirla por primera vez en el día crea la base con los datos de prueba (citas de hoy y de mañana);
//   · lo que se captura se guarda en el celular (IndexedDB) y sigue ahí al cerrar y abrir la App ese día;
//   · cada petición de la App a /api la contesta ese servidor interno, sin red.
import './demo-preparar.js';
import React, { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { crearMotor } from 'clidep-motor-demo';
import servidor from '../demo/servidor.js';
import App from './App.jsx';
import { Marca } from '../marca.jsx';
import './movil.css';

// ---------- guardado en el celular (IndexedDB)
const IDB = 'clidep_demo';
const ALMACENES = ['bases', 'fotos', 'meta'];
let idb = null;
function abrirIdb() {
  if (idb) return idb;
  idb = new Promise((ok, mal) => {
    const r = indexedDB.open(IDB, 1);
    r.onupgradeneeded = () => { for (const a of ALMACENES) if (!r.result.objectStoreNames.contains(a)) r.result.createObjectStore(a); };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => mal(r.error);
  });
  return idb;
}
async function op(almacen, modo, fn) {
  const db = await abrirIdb();
  return new Promise((ok, mal) => {
    const t = db.transaction(almacen, modo); const s = t.objectStore(almacen);
    const r = fn(s);
    t.oncomplete = () => ok(r && 'result' in r ? r.result : undefined);
    t.onerror = () => mal(t.error);
  });
}
const leer = (a, k) => op(a, 'readonly', (s) => s.get(k));
const escribir = (a, k, v) => op(a, 'readwrite', (s) => s.put(v, k));
const llaves = (a) => op(a, 'readonly', (s) => s.getAllKeys());
const vaciar = () => Promise.all(ALMACENES.map((a) => op(a, 'readwrite', (s) => s.clear())));

const pad = (n) => String(n).padStart(2, '0');
const hoy = () => { const d = new Date(); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };

// La App guarda en el celular su sesión, su cola de envíos, copias y borradores: al empezar una demostración
// nueva se borran (la dirección del «servidor» se conserva).
function limpiarApp() {
  try { for (const k of Object.keys(localStorage)) if (k.startsWith('clidep_') && k !== 'clidep_servidor') localStorage.removeItem(k); } catch (_) { /* */ }
  try { indexedDB.deleteDatabase('clidep_fotos'); } catch (_) { /* */ }
}

// Guardar la base poco después del último cambio (no en cada sentencia).
const porGuardar = new Set();
let temporizador = null;
async function guardarYa() {
  clearTimeout(temporizador); temporizador = null;
  for (const n of [...porGuardar]) { porGuardar.delete(n); const d = await servidor.exportar(n); if (d) await escribir('bases', n, d); }
}
function programarGuardado(nombre) {
  porGuardar.add(nombre);
  clearTimeout(temporizador);
  temporizador = setTimeout(guardarYa, 150);
}
// Si la App pasa a segundo plano (otra app, pantalla apagada), se guarda en ese momento.
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && porGuardar.size) guardarYa(); });

// ---------- fotos «del servidor» guardadas en el celular → dirección para <img>
const urls = new Map();
window.__CLIDEP_DEMO_FOTO__ = (ref) => {
  const k = String(ref).replace(/^.*?\/fotos\//, '');
  if (urls.has(k)) return urls.get(k);
  const f = servidor.estado.fotos.get(k);
  if (!f) return '';
  const u = URL.createObjectURL(new Blob([f.datos], { type: f.tipo }));
  urls.set(k, u);
  return u;
};
window.__CLIDEP_DEMO_REINICIAR__ = async () => { await vaciar(); limpiarApp(); location.reload(); };

// ---------- peticiones de la App: /api se contesta dentro del celular
function instalarFetch() {
  const original = window.fetch.bind(window);
  window.fetch = async (entrada, init = {}) => {
    const url = typeof entrada === 'string' ? entrada : entrada.url;
    let u;
    try { u = new URL(url, location.href); } catch (_) { return original(entrada, init); }
    if (!u.pathname.startsWith('/api/')) return original(entrada, init);
    if (init.signal && init.signal.aborted) throw new DOMException('Se canceló la petición.', 'AbortError');
    const cabeceras = {};
    new Headers(init.headers || {}).forEach((v, k) => { cabeceras[k] = v; });
    let cuerpo = init.body;
    if (typeof cuerpo === 'string') { try { cuerpo = JSON.parse(cuerpo); } catch (_) { /* texto */ } }
    else if (cuerpo instanceof Blob) cuerpo = new Uint8Array(await cuerpo.arrayBuffer());
    const r = await servidor.atender({ metodo: init.method || 'GET', url: u.pathname + u.search, cabeceras, cuerpo });
    const vacio = r.cuerpo === null || r.cuerpo === undefined || r.estado === 204;
    return new Response(vacio ? null : JSON.stringify(r.cuerpo), { status: r.estado, headers: { 'Content-Type': 'application/json' } });
  };
}

// ---------- arranque
async function arrancar(avance) {
  servidor.estado.motor = await crearMotor();
  let lista = false;
  if ((await leer('meta', 'fecha')) === hoy()) {
    for (const n of servidor.BASES) { const d = await leer('bases', n); if (d) await servidor.estado.motor.abrir(n, d); }
    for (const k of await llaves('fotos')) servidor.estado.fotos.set(k, await leer('fotos', k));
    lista = await servidor.hayBase();
  }
  if (!lista) {
    avance('Preparando los datos de la demostración de hoy…');
    await vaciar();
    limpiarApp();
    servidor.estado.fotos.clear();
    await servidor.sembrar();
    for (const n of servidor.BASES) { const d = await servidor.exportar(n); if (d) await escribir('bases', n, d); }
    for (const [k, f] of servidor.estado.fotos) await escribir('fotos', k, f);
    await escribir('meta', 'fecha', hoy());
  }
  servidor.estado.alEscribirBase = programarGuardado;
  servidor.estado.alEscribirFoto = (k, f) => { escribir('fotos', k, f); };
  instalarFetch();
}

function Inicio() {
  const [estado, setEstado] = useState({ listo: false, texto: 'Abriendo la demostración…', error: null });
  useEffect(() => {
    arrancar((texto) => setEstado((e) => ({ ...e, texto })))
      .then(() => setEstado({ listo: true }))
      .catch((e) => { console.error(e); setEstado({ listo: false, texto: '', error: e.message || String(e) }); });
  }, []);
  if (estado.listo) return <App />;
  return (
    <div className="celular">
      <div className="m-demo-cargando" role="status">
        <Marca tam={64} />
        <b>CLIDEP</b>
        {estado.error ? <><p className="m-error">No se pudo preparar la demostración: {estado.error}</p><button className="m-btn" onClick={() => window.__CLIDEP_DEMO_REINICIAR__()}>Empezar de nuevo</button></> : <p>{estado.texto}</p>}
      </div>
    </div>
  );
}

createRoot(document.getElementById('raiz')).render(<Inicio />);
