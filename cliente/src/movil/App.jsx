// MÓDULO APP MÓVIL (cliente aparte, /movil). Sigue su diagrama de modularidad:
// bloques Todos los roles → Recepcionista → Nutriólogo → En segundo plano; el menú cambia según el rol
// (cada rol ve solo su bloque). No tiene tablas propias: usa las rutas de Núcleo común, Recepción e Inventario.
import React, { useEffect, useMemo, useState } from 'react';
import { get, post, put, qs, fijarToken, hayToken, iniciarSesion, baseActual, esApk, servidorActual, fijarServidor, usuarioRecordado, recordarUsuario, borrarCopias, servidorInalcanzable } from '../api.js';
import { ProveedorToast, useDatos, useAccion, useToast, fechaCorta, fechaHora, fechaLarga, hoyTxt, sumarDias, hhmm, nombreP, uuid, Estado, UNIDAD, EstadoCita as EtiquetaCita, cuenta } from '../ui.jsx';
import { APP_MOVIL, ROLES } from '../mapa.js';
import * as S from './sincronizacion.js';
import { useFoto } from './fotos.js';
import { Atras, Flecha, Auto, Nube } from '../iconos.jsx';

export default function App() { return <ProveedorToast><Raiz /></ProveedorToast>; }

function Raiz() {
  const [usuario, setUsuario] = useState(null);
  const [listo, setListo] = useState(!hayToken());
  useEffect(() => {
    // Sin señal se abre con el usuario guardado en el celular; solo una sesión vencida (401) lleva al inicio de sesión.
    if (hayToken()) get('/nucleo/sesion').then((u) => { recordarUsuario(u); setUsuario(u); })
      .catch((e) => { const u = usuarioRecordado(); if (e.sinRed && u) setUsuario(u); else fijarToken(null); })
      .finally(() => setListo(true));
    const f = () => setUsuario(null);
    window.addEventListener('clidep:salir', f);
    return () => window.removeEventListener('clidep:salir', f);
  }, []);
  const [servidor, setServidor] = useState(servidorActual());
  const [cambiarServidor, setCambiarServidor] = useState(false);
  if (!listo) return null;
  // La app instalada (APK) necesita saber la dirección del servidor de la clínica.
  if (esApk() && (!servidor || cambiarServidor)) return <div className="celular"><Servidor listo={(u) => { setServidor(u); setCambiarServidor(false); }} cancelar={servidor ? () => setCambiarServidor(false) : null} /></div>;
  return <div className="celular">{usuario ? <Inicio usuario={usuario} salir={() => { fijarToken(null); recordarUsuario(null); borrarCopias(); setUsuario(null); }} /> : <IniciarSesion entrar={setUsuario} cambiarServidor={esApk() ? () => setCambiarServidor(true) : null} />}</div>;
}

// Dirección del servidor (solo en la app instalada en el celular).
function Servidor({ listo, cancelar }) {
  const [url, setUrl] = useState(servidorActual() || 'http://');
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  async function probar(e) {
    e.preventDefault(); setOcupado(true); setError('');
    let u = url.trim().replace(/\/+$/, '');
    if (!/^https?:\/\//.test(u)) u = 'http://' + u;
    if (!/:\d+$/.test(u.replace(/^https?:\/\//, '')) && u.startsWith('http://')) u += ':3000';
    try {
      const r = await fetch(u + '/api/servidor', { signal: AbortSignal.timeout ? AbortSignal.timeout(8000) : undefined });
      const j = await r.json();
      if (j.sistema !== 'CLIDEP') throw new Error();
      fijarServidor(u); listo(u);
    } catch (_) { setError('No se encontró el Sistema CLIDEP en esa dirección. Revisa que el celular esté en la misma red que el servidor y que la dirección sea correcta.'); }
    finally { setOcupado(false); }
  }
  return (
    <div className="m-ingreso">
      <div className="m-marca"><i>C</i><b>CLIDEP</b><span>App móvil</span></div>
      <form onSubmit={probar}>
        <p className="m-ruta">Conectar con el servidor de la clínica</p>
        <label className="m-campo">dirección del servidor<input type="text" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="http://192.168.1.50:3000" autoCapitalize="off" autoCorrect="off" required /></label>
        <p className="m-nota">En el sistema de escritorio aparece en el menú de tu usuario, en «Dirección para la App móvil». Si el servidor está en la nube, usa su dirección.</p>
        {error && <p className="m-error" role="alert">{error}</p>}
        <button className="m-btn prim" disabled={ocupado}>{ocupado ? 'Conectando…' : 'Conectar'}</button>
        {cancelar && <button type="button" className="m-btn" onClick={cancelar}>Cancelar</button>}
      </form>
    </div>
  );
}

// ----------------------------------------------------------------- Todos los roles · Inicio de sesión · Iniciar sesión
function IniciarSesion({ entrar, cambiarServidor }) {
  const [v, setV] = useState({ correo: '', contrasena: '' });
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  async function ir(e) {
    e.preventDefault();
    setOcupado(true); setError('');
    try { const r = await iniciarSesion(v); entrar(r.usuario); } catch (x) { setError(x.message); } finally { setOcupado(false); }
  }
  return (
    <div className="m-ingreso">
      <div className="m-marca"><i>C</i><b>CLIDEP</b><span>App móvil</span></div>
      <form onSubmit={ir}>
        <p className="m-ruta">Iniciar sesión</p>
        <label className="m-campo">correo<input type="email" value={v.correo} onChange={(e) => setV({ ...v, correo: e.target.value })} autoComplete="username" required /></label>
        <label className="m-campo">contraseña<input type="password" value={v.contrasena} onChange={(e) => setV({ ...v, contrasena: e.target.value })} autoComplete="current-password" required /></label>
        {error && <p className="m-error" role="alert">{error}</p>}
        <button className="m-btn prim" disabled={ocupado}>{ocupado ? 'Entrando…' : 'Entrar'}</button>
        {cambiarServidor && <button type="button" className="m-enlace" onClick={cambiarServidor}>Servidor: {servidorActual().replace(/^https?:\/\//, '')} · Cambiar</button>}
      </form>
    </div>
  );
}

// ----------------------------------------------------------------- navegación: bloque → submódulo → submenú
function Inicio({ usuario, salir }) {
  const p = new Set(usuario.permisos);
  // En el inicio solo van las tareas del trabajo diario: el inicio de sesión y el envío en segundo plano no son tareas.
  const bloques = useMemo(() => APP_MOVIL.filter((b) => !OCULTOS_INICIO.includes(b.bloque)).map((b) => ({ ...b, submodulos: b.submodulos.filter((s) => p.has(s.clave)) })).filter((b) => b.submodulos.length), [usuario]);   // eslint-disable-line react-hooks/exhaustive-deps
  const sync = APP_MOVIL.flatMap((b) => b.submodulos).find((s) => s.clave === 'app.envio_y_sincronizacion' && p.has(s.clave));
  const [pila, setPila] = useState([]);   // [{ sub }, { sub, menu }]
  // Botón «atrás» de Android (app instalada): regresa un nivel; en el inicio, minimiza la app.
  useEffect(() => {
    const P = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
    if (!P) return undefined;
    const h = P.addListener('backButton', () => setPila((x) => { if (x.length) return x.slice(0, -1); P.minimizeApp(); return x; }));
    return () => { Promise.resolve(h).then((x) => x && x.remove && x.remove()); };
  }, []);
  const [sel, setSel] = useState({});
  const elegir = (k, v) => setSel((o) => ({ ...o, [k]: v }));
  const actual = pila[pila.length - 1];
  // Ir directo a un submenú de otro submódulo (por ejemplo, de la agenda a «Agendar cita»), si el rol lo tiene.
  const ir = (clave, id) => { const s = APP_MOVIL.flatMap((b) => b.submodulos).find((x) => x.clave === clave); if (s && p.has(clave)) setPila([{ sub: s }, { sub: s, menu: s.submenus.find((y) => y.id === id) }]); };
  const puede = (clave) => p.has(clave);
  // Con señal, se dejan guardadas en el celular las listas que usan las capturas, para poder trabajar sin señal después.
  useEffect(() => {
    if (p.has('app.conteo_semanal_y_solicitud')) get('/inventario/conteos/plantilla').catch(() => {});
    if (p.has('app.recepcion_de_mercancia')) get('/inventario/esperado').catch(() => {});
    if (p.has('app.agenda_de_citas')) get('/nucleo/listas').catch(() => {});
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { S.limpiarFotos([BORRADOR_R, BORRADOR_C].map((k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (_) { return null; } })); }, []);
  const cerrar = APP_MOVIL.flatMap((b) => b.submodulos).find((x) => x.clave === 'app.inicio_de_sesion');
  // Si hay capturas sin enviar, «Salir» primero explica qué pasa con ellas.
  const pedirSalida = () => (S.cola().length && cerrar ? setPila([{ sub: cerrar }, { sub: cerrar, menu: cerrar.submenus.find((y) => y.id === 'cerrar_sesion') }]) : salir());
  const ctx = { usuario, sel, elegir, salir, ir, puede, sub: actual ? actual.sub : null, abrir: (sub, menu) => setPila(menu ? [{ sub }, { sub, menu }] : [{ sub }]) };
  const titulo = actual ? (actual.menu ? actual.menu.t : actual.sub.t) : 'CLIDEP';
  return (
    <>
      <header className="m-barra">
        {actual && <button className="m-atras" onClick={() => setPila(pila.slice(0, -1))} aria-label="Atrás"><Atras tam={22} /></button>}
        {actual
          ? <div><span>{actual.menu ? actual.sub.t : 'Inicio'}</span><b>{titulo}</b></div>
          : <div><span>{fechaLarga(hoyTxt()).replace(/^./, (x) => x.toUpperCase())}{usuario.sucursal ? ' · ' + usuario.sucursal : ''}</span><b>Hola, {primerNombre(usuario.nombre)}</b></div>}
        {!actual && <button className="m-salir" onClick={pedirSalida}>Salir</button>}
      </header>
      <Senal abrir={sync ? () => setPila([{ sub: sync }, { sub: sync, menu: sync.submenus[0] }]) : null} />
      <main className="m-cuerpo">
        {!actual && (
          <div>
            {bloques.map((b) => (
              <section key={b.bloque} className="m-bloque">
                {bloques.length > 1 && <h2>{TITULO_BLOQUE[b.bloque] || b.bloque}</h2>}
                {[...b.submodulos].sort((x, y) => ORDEN_INICIO.indexOf(x.clave) - ORDEN_INICIO.indexOf(y.clave)).map((s) => <Tarea key={s.clave} sub={s} abrir={(id) => setPila(id ? [{ sub: s }, { sub: s, menu: s.submenus.find((y) => y.id === id) }] : [{ sub: s }])} />)}
              </section>
            ))}
            {!bloques.length && <p className="m-nota">Tu trabajo se hace en el sistema de escritorio; aquí no tienes tareas.</p>}
          </div>
        )}
        {actual && !actual.menu && (
          <ul className="m-ramas">
            {actual.sub.submenus.map((x) => <li key={x.id} className={x.sis ? 'sis' : ''}><button className={'m-rama' + (x.sis ? ' sis' : '')} onClick={() => setPila([...pila, { sub: actual.sub, menu: x }])}><span>{x.t}</span>{x.sis ? <Auto tam={16} /> : <Flecha tam={16} />}</button></li>)}
          </ul>
        )}
        {actual && actual.menu && <Pantalla ctx={ctx} sub={actual.sub} menu={actual.menu} />}
      </main>
    </>
  );
}

function Senal({ abrir }) {
  const [, set] = useState(0);
  const toast = useToast();
  useEffect(() => S.escuchar((e) => { set((x) => x + 1); if (e && e.enviado) toast(`${e.enviado.titulo}: ${e.respuesta && e.respuesta.duplicado ? 'ya se había enviado' : 'enviado'}`); }), [toast]);
  const c = S.cola();
  const n = c.length;
  const errores = c.filter((x) => x.estado === 'error').length;
  const sin = S.sinSenal();
  const estado = S.simulada() ? 'Sin señal (simulada)' : !navigator.onLine ? 'Sin señal' : servidorInalcanzable() ? 'Sin conexión con el servidor' : 'En línea';
  const Tag = abrir ? 'button' : 'div';
  return <Tag type={abrir ? 'button' : undefined} onClick={abrir || undefined} className={'m-senal' + (sin ? ' sin' : '') + (errores ? ' error' : '')}><span className="m-senal-estado"><Nube tam={15} />{estado}{baseActual() === 'prueba' && <em className="m-prueba">Prueba</em>}</span><span>{errores ? `${errores} sin poder enviar · revisar` : n ? `${n} por enviar` : 'Nada por enviar'}</span></Tag>;
}

const primerNombre = (n) => String(n || '').replace(/^(Lic\.|Dra?\.|Ing\.)\s*/i, '').split(/\s+/)[0];

// Tarjeta de una tarea en el inicio: dice cómo va (lo que llegó, lo que falta) y su botón lleva directo al paso que toca.
// «Más opciones» abre el submódulo completo, con todos sus submenús.
function Tarea({ sub, abrir }) {
  const k = sub.clave;
  const [, setV] = useState(0);
  useEffect(() => S.escuchar(() => setV((x) => x + 1)), []);
  const esp = useDatos(() => (k === 'app.recepcion_de_mercancia' ? get('/inventario/esperado') : Promise.resolve(null)), [k]);
  const rec = useDatos(() => (k === 'app.recepcion_de_mercancia' ? get('/inventario/recepciones') : Promise.resolve(null)), [k]);
  const con = useDatos(() => (k === 'app.conteo_semanal_y_solicitud' ? get('/inventario/conteos') : Promise.resolve(null)), [k]);
  const cit = useDatos(() => (k === 'app.agenda_de_citas' ? get('/recepcion/citas' + qs({ fecha: hoyTxt() })) : Promise.resolve(null)), [k]);
  const rcd = useDatos(() => (k === 'app.recordatorios_y_recuperacion' ? get('/recepcion/recordatorios' + qs({ fecha: sumarDias(hoyTxt(), 1), estado: 'pendiente' })) : Promise.resolve(null)), [k]);
  let t = { titulo: sub.t, texto: QUE_ES[k] || '', boton: 'Abrir', ir: null, fuerte: false };
  if (k === 'app.recepcion_de_mercancia') {
    const devuelta = (rec.datos || []).find((x) => x.estado === 'devuelta');
    const e = esp.datos;
    if (devuelta) t = { titulo: 'Te devolvieron una entrega', texto: `Motivo: ${devuelta.motivo_devolucion}. Corrígela y vuelve a enviarla.`, boton: 'Corregir la entrega', ir: 'corregir_recepcion', fuerte: true };
    else if (e && e.solicitud && S.pendiente('recepcion:' + e.solicitud.id_solicitud)) t = { titulo: 'Entrega guardada en el celular', texto: 'Ya la capturaste. Se enviará sola a la coordinadora en cuanto haya señal.', boton: 'Ver mis recepciones', ir: 'mis_recepciones' };
    else if (e && e.solicitud) t = { titulo: 'Llegó mercancía', texto: `La coordinadora autorizó ${cuenta(e.renglones.length, 'producto', 'productos')}. Revisa la caja y regístrala.`, boton: 'Recibir la entrega', ir: 'capturar_productos', fuerte: true };
    else if (e) t = { titulo: 'Recepción de mercancía', texto: 'No hay entregas por recibir.', boton: 'Ver mis recepciones', ir: 'mis_recepciones' };
  }
  if (k === 'app.conteo_semanal_y_solicitud' && con.datos) {
    const devuelto = con.datos.find((x) => x.estado === 'devuelto');
    const ult = con.datos[0];
    const enCola = S.cola().some((x) => x.ruta === '/inventario/conteos' && x.metodo === 'POST');
    if (devuelto) t = { titulo: 'Te devolvieron un conteo', texto: `Motivo: ${devuelto.motivo_devolucion}. Corrígelo y vuelve a enviarlo.`, boton: 'Corregir el conteo', ir: 'corregir_conteo', fuerte: true };
    else if (enCola) t = { titulo: 'Conteo guardado en el celular', texto: 'Ya lo capturaste. Se enviará solo a la coordinadora en cuanto haya señal.', boton: 'Ver mis conteos', ir: 'mis_conteos' };
    else if (ult && String(ult.fecha_cierre).slice(0, 10) === hoyTxt()) t = { titulo: 'Conteo de hoy enviado', texto: `Tuvo ${Number(ult.diferencias) ? cuenta(ult.diferencias, 'diferencia', 'diferencias') : 'todo cuadrado'}. Si te equivocaste, la coordinadora te lo puede devolver para corregirlo.`, boton: 'Ver mis conteos', ir: 'mis_conteos' };
    else t = { titulo: 'Conteo del sábado', texto: ult ? `El último fue el ${fechaCorta(ult.fecha_cierre)}${Number(ult.diferencias) ? ` y tuvo ${cuenta(ult.diferencias, 'diferencia', 'diferencias')}` : ' y cuadró completo'}.` : 'Todavía no has enviado ningún conteo.', boton: 'Empezar a contar', ir: 'registrar_conteo' };
  }
  if (k === 'app.agenda_de_citas' && cit.datos) {
    const vivas = cit.datos.filter((c) => c.estado !== 'cancelada');
    const sin = vivas.filter((c) => c.estado === 'pendiente').length;
    t = { titulo: 'Agenda de hoy', texto: `${cuenta(vivas.length, 'cita', 'citas')}${sin ? `, ${sin} sin confirmar` : ''}.`, boton: 'Ver la agenda', ir: 'agenda_dia', fuerte: sin > 0 };
  }
  if (k === 'app.recordatorios_y_recuperacion' && rcd.datos) {
    const n = rcd.datos.length;
    t = { titulo: 'Recordatorios', texto: n ? `${cuenta(n, 'recordatorio', 'recordatorios')} por enviar para mañana.` : 'Los recordatorios de mañana ya se enviaron.', boton: n ? 'Enviar recordatorios' : 'Ver recordatorios', ir: 'consultar_recordatorios' };
  }
  if (k === 'app.pacientes') t = { titulo: 'Pacientes', texto: QUE_ES[k], boton: 'Buscar paciente', ir: 'consultar_pacientes' };
  return (
    <div className={'m-tarea' + (t.fuerte ? ' fuerte' : '')}>
      <b>{t.titulo}</b>
      <p>{t.texto}</p>
      <button className="m-btn prim" onClick={() => abrir(t.ir)}>{t.boton}</button>
      <button className="m-mas" onClick={() => abrir(null)}>Más opciones de {sub.t.toLowerCase()}</button>
    </div>
  );
}

// Inicio de la app: qué es cada tarea, en palabras de quien la usa.
const OCULTOS_INICIO = ['Todos los roles', 'En segundo plano'];
// Lo que más se usa va primero en el inicio (en «Más opciones» cada submódulo conserva sus submenús del diagrama).
const ORDEN_INICIO = ['app.agenda_de_citas', 'app.recordatorios_y_recuperacion', 'app.pacientes', 'app.recepcion_de_mercancia', 'app.conteo_semanal_y_solicitud'];
const TITULO_BLOQUE = { Recepcionista: 'Recepción', 'Nutriólogo': 'Inventario de la sucursal' };
const QUE_ES = {
  'app.pacientes': 'Busca, registra o corrige a un paciente',
  'app.agenda_de_citas': 'Citas del día, agendar y confirmar',
  'app.recordatorios_y_recuperacion': 'Recordatorios por WhatsApp y pacientes que dejaron de venir',
  'app.recepcion_de_mercancia': 'Lo que llega el lunes: cantidades, lote y fotos',
  'app.conteo_semanal_y_solicitud': 'El sábado: cuenta el anaquel y pide mercancía',
};

const PANTALLAS = {};
function Pantalla({ ctx, sub, menu }) {
  const C = (PANTALLAS[sub.clave] || {})[menu.id];
  return <div className="m-pantalla">{C ? <C ctx={ctx} /> : <p className="m-nota">Sin pantalla.</p>}</div>;
}

// ----------------------------------------------------------------- piezas
// Mientras carga, o si no se pudo cargar (sin señal y sin copia guardada, o un error del servidor).
function espera(d) {
  if (d && d.error) return <div className="m-revision"><p className="m-error">{d.error}</p><button className="m-btn" onClick={d.recargar}>Volver a intentar</button></div>;
  return <p className="m-nota">Cargando…</p>;
}
function Lista({ filas, clave, render, elegido, onElegir, vacio = 'Sin registros.', d }) {
  if (!filas) return espera(d);
  if (!filas.length) return <p className="m-nota">{vacio}</p>;
  return <div className="m-lista">{filas.map((f) => <button key={clave(f)} className={'m-fila' + (elegido === clave(f) ? ' elegida' : '')} onClick={onElegir ? () => onElegir(f) : undefined}>{render(f)}</button>)}</div>;
}
function Campo({ t, children, nota }) { return <label className="m-campo">{t}{children}{nota && <small>{nota}</small>}</label>; }
function Boton({ texto, hacer, exito, despues, peligro }) {
  const [ejecutar, ocupado] = useAccion();
  return <button className={'m-btn ' + (peligro ? 'peligro' : 'prim')} disabled={ocupado} onClick={async () => { const r = await ejecutar(hacer, exito); if (r !== undefined && despues) despues(r); }}>{ocupado ? 'Guardando…' : texto}</button>;
}
const Ident = ({ k, v }) => <span className="m-ident"><span>{k}</span>{v}</span>;
function NecesitaPaciente({ ctx }) { return <p className="m-nota">Primero elige un paciente en Pacientes › Consultar pacientes.</p>; }

// ================================================================= RECEPCIONISTA (usa Recepción)
function ConsultarPacientes({ ctx }) {
  const [t, setT] = useState('');
  const d = useDatos(() => get('/recepcion/pacientes' + qs({ texto: t })), [t]);
  const p = ctx.sel.paciente;
  return (<div>
    <Campo t="folio, nombre completo o teléfono"><input value={t} onChange={(e) => setT(e.target.value)} placeholder="CLD-00045 o nombre y apellidos" /></Campo>
    <Lista d={d} filas={d.datos} vacio={t.trim() ? `Nadie coincide con «${t.trim()}».` : 'Todavía no hay pacientes.'} clave={(x) => x.id_paciente} elegido={p && p.id_paciente} onElegir={(x) => ctx.elegir('paciente', x)} render={(x) => <><b>{nombreP(x)}</b><span>{x.folio} · {x.telefono} · {x.tipo_paciente && <Estado e={x.tipo_paciente} />}</span></>} />
    {!p && <button className="m-btn" onClick={() => ctx.ir('app.pacientes', 'alta_paciente')}>Paciente nuevo: darlo de alta</button>}
    {p && <AccionesPaciente ctx={ctx} p={p} />}
  </div>);
}
// Lo que se puede hacer con el paciente elegido, sin regresar al menú.
function AccionesPaciente({ ctx, p }) {
  return (<div className="m-acciones">
    <span>{nombreP(p)}{p.folio ? ` · ${p.folio}` : ''}</span>
    {ctx.puede('app.agenda_de_citas') && <button className="m-btn prim" onClick={() => { ctx.elegir('cita', null); ctx.ir('app.agenda_de_citas', 'agendar'); }}>Agendar cita</button>}
    <button className="m-btn" onClick={() => ctx.ir('app.pacientes', 'modificar_contacto')}>Modificar contacto</button>
  </div>);
}
function AltaPaciente({ ctx }) {
  const [v, setV] = useState({});
  const [nuevo, setNuevo] = useState(null);
  const c = (k) => ({ value: v[k] || '', onChange: (e) => setV({ ...v, [k]: e.target.value }) });
  return (<div>
    <Campo t="nombre(s)"><input {...c('nombre')} /></Campo><Campo t="apellido paterno"><input {...c('apellido_paterno')} /></Campo><Campo t="apellido materno (opcional)"><input {...c('apellido_materno')} /></Campo>
    <Campo t="fecha de nacimiento"><input type="date" {...c('fecha_nacimiento')} /></Campo>
    <Campo t="sexo"><select {...c('sexo')}><option value="">Elige…</option><option value="F">Femenino</option><option value="M">Masculino</option></select></Campo>
    <Campo t="teléfono (WhatsApp)"><input type="tel" {...c('telefono')} /></Campo><Campo t="correo (opcional)"><input type="email" {...c('correo')} /></Campo>
    <Boton texto="Dar de alta paciente" exito={(r) => `Paciente dado de alta con el folio ${r.folio}.`} hacer={() => post('/recepcion/pacientes', Object.fromEntries(Object.entries(v).filter(([, x]) => x)))} despues={(r) => { ctx.elegir('paciente', { ...v, id_paciente: r.id_paciente, folio: r.folio }); setNuevo({ ...v, id_paciente: r.id_paciente, folio: r.folio }); setV({}); }} />
    {nuevo && <AccionesPaciente ctx={ctx} p={nuevo} />}
  </div>);
}
function ModificarContacto({ ctx }) {
  const p = ctx.sel.paciente;
  const [v, setV] = useState({ telefono: p ? p.telefono || '' : '', correo: p ? p.correo || '' : '' });
  useEffect(() => { if (p) setV({ telefono: p.telefono || '', correo: p.correo || '' }); }, [p && p.id_paciente]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!p) return <NecesitaPaciente />;
  return (<div>
    <Ident k="Paciente" v={nombreP(p) + (p.folio ? ` (${p.folio})` : "")} />
    <Campo t="teléfono"><input type="tel" value={v.telefono} onChange={(e) => setV({ ...v, telefono: e.target.value })} /></Campo>
    <Campo t="correo"><input type="email" value={v.correo} onChange={(e) => setV({ ...v, correo: e.target.value })} /></Campo>
    <Boton texto="Guardar contacto" exito="Contacto modificado." hacer={() => put(`/recepcion/pacientes/${p.id_paciente}`, v)} despues={() => ctx.elegir('paciente', { ...p, ...v })} />
  </div>);
}
function AgendaDia({ ctx }) {
  const [fecha, setFecha] = useState(hoyTxt());
  const d = useDatos(() => get('/recepcion/citas' + qs({ fecha })), [fecha]);
  const c = ctx.sel.cita;
  return (<div>
    <Campo t="fecha"><input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></Campo>
    <p className="m-nota">{fechaLarga(fecha).replace(/^./, (x) => x.toUpperCase())}</p>
    <Lista d={d} filas={d.datos} clave={(x) => x.id_cita} elegido={c && c.id_cita} onElegir={(x) => { ctx.elegir('cita', x); ctx.elegir('paciente', x); }} vacio="Sin citas ese día."
      render={(x) => <><b>{hhmm(x.hora)} · {nombreP(x)}</b><span>{x.nutriologo} · {x.id_consulta ? <Estado e="atendida" texto="Atendida" /> : <EtiquetaCita e={x.estado} />}</span></>} />
    {c && d.datos && d.datos.some((x) => x.id_cita === c.id_cita) && <AccionesCita ctx={ctx} c={d.datos.find((x) => x.id_cita === c.id_cita)} />}
  </div>);
}
// Confirmar, cancelar, marcar no asistió o reagendar la cita elegida, ahí mismo.
function AccionesCita({ ctx, c }) {
  if (c.id_consulta) return <div className="m-acciones"><span>{nombreP(c)} · {hhmm(c.hora)}</span><p className="m-nota">Ya se atendió; no se puede cambiar.</p></div>;
  if (!['pendiente', 'confirmada'].includes(c.estado)) return <div className="m-acciones"><span>{nombreP(c)} · {hhmm(c.hora)}</span><p className="m-nota">La cita está <EtiquetaCita e={c.estado} />.</p></div>;
  const cambia = (estado, texto, peligro, exito) => <Boton peligro={peligro} texto={texto} exito={exito} hacer={() => post(`/recepcion/citas/${c.id_cita}/estado`, { estado })} despues={() => ctx.elegir('cita', { ...c, estado })} />;
  return (<div className="m-acciones">
    <span>{nombreP(c)} · {hhmm(c.hora)} · <EtiquetaCita e={c.estado} /></span>
    {c.estado === 'pendiente' && cambia('confirmada', 'Confirmar cita', false, 'Cita confirmada.')}
    <button className="m-btn" onClick={() => ctx.ir('app.agenda_de_citas', 'agendar')}>Reagendar</button>
    <div className="m-columna">{cambia('cancelada', 'Cancelar', true, 'Cita cancelada.')}{cambia('no_asistio', 'No asistió', true, 'Marcada como no asistió.')}</div>
  </div>);
}
function AgendarCita({ ctx }) {
  const { usuario } = ctx;
  const l = useDatos(() => get('/nucleo/listas'), []);
  const c = ctx.sel.cita;
  const p = ctx.sel.paciente;
  const reagendar = c && !c.id_consulta && ['pendiente', 'confirmada'].includes(c.estado);
  const [v, setV] = useState({ fecha: reagendar ? c.fecha : hoyTxt(), hora: reagendar ? hhmm(c.hora) : '', id_usuario: reagendar ? c.id_usuario : '' });
  if (!p && !reagendar) return <NecesitaPaciente />;
  const s = l.datos && l.datos.sucursales.find((x) => x.id_sucursal === usuario.id_sucursal);
  const horas = [];
  if (s) { const a = (h) => { const [x, y] = String(h).split(':'); return Number(x) * 60 + Number(y); }; for (let m = a(s.hora_apertura); m + s.duracion_cita_min <= a(s.hora_cierre); m += s.duracion_cita_min) horas.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`); }
  return (<div>
    {reagendar ? <Ident k="Reagendar cita de" v={nombreP(c)} /> : <Ident k="Paciente" v={nombreP(p) + (p.folio ? ` (${p.folio})` : "")} />}
    <Campo t="nutriólogo"><select value={v.id_usuario} onChange={(e) => setV({ ...v, id_usuario: e.target.value })}><option value="">Elige…</option>{(l.datos ? l.datos.nutriologos.filter((n) => n.id_sucursal === usuario.id_sucursal) : []).map((n) => <option key={n.id_usuario} value={n.id_usuario}>{n.nombre_completo}</option>)}</select></Campo>
    <Campo t="fecha"><input type="date" min={hoyTxt()} value={v.fecha} onChange={(e) => setV({ ...v, fecha: e.target.value })} /></Campo>
    <Campo t="hora (según el horario de la sucursal)"><select value={v.hora} onChange={(e) => setV({ ...v, hora: e.target.value })}><option value="">Elige…</option>{horas.map((h) => <option key={h}>{h}</option>)}</select></Campo>
    {reagendar ? <Boton texto="Reagendar cita" exito="Cita reagendada." hacer={() => put(`/recepcion/citas/${c.id_cita}`, v)} despues={() => ctx.elegir('cita', { ...c, ...v, estado: 'pendiente' })} />
      : <Boton texto="Agendar cita" exito="Cita agendada; su recordatorio quedó pendiente." hacer={() => post('/recepcion/citas', { ...v, id_paciente: p.id_paciente })} despues={(r) => ctx.elegir('cita', { ...p, ...v, id_cita: r.id_cita, estado: 'pendiente' })} />}
  </div>);
}
function EstadoCita({ ctx }) {
  const c = ctx.sel.cita;
  if (!c) return <p className="m-nota">Primero elige una cita en Agenda del día.</p>;
  const cambia = (estado, texto, peligro) => <Boton peligro={peligro} texto={texto} exito={{ confirmada: 'Cita confirmada.', cancelada: 'Cita cancelada.', no_asistio: 'Marcada como no asistió.' }[estado]} hacer={() => post(`/recepcion/citas/${c.id_cita}/estado`, { estado })} despues={() => ctx.elegir('cita', { ...c, estado })} />;
  return (<div>
    <Ident k="Cita" v={`${nombreP(c)}, ${hhmm(c.hora)}`} />
    <p className="m-nota">Estado actual: <EtiquetaCita e={c.estado} /></p>
    <div className="m-columna">{cambia('confirmada', 'Confirmar cita')}{cambia('cancelada', 'Cancelar cita', true)}{cambia('no_asistio', 'Marcar no asistió', true)}</div>
  </div>);
}
function ConsultarRecordatorios({ ctx }) {
  const [fecha, setFecha] = useState(sumarDias(hoyTxt(), 1));
  const d = useDatos(() => get('/recepcion/recordatorios' + qs({ fecha })), [fecha]);
  const r = ctx.sel.recordatorio;
  return (<div>
    <Campo t="fecha de la cita"><input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></Campo>
    <Lista d={d} filas={d.datos} clave={(x) => x.id_recordatorio} elegido={r && r.id_recordatorio} onElegir={(x) => ctx.elegir('recordatorio', x)} vacio="Sin recordatorios ese día."
      render={(x) => <><b>{hhmm(x.hora)} · {nombreP(x)}</b><span>{x.telefono} · <EtiquetaCita e={x.estado} /></span></>} />
    {r && <AccionesRecordatorio ctx={ctx} r={r} recargar={d.recargar} />}
  </div>);
}
function AccionesRecordatorio({ ctx, r, recargar }) {
  const w = useDatos(() => get(`/recepcion/recordatorios/${r.id_recordatorio}/whatsapp`), [r.id_recordatorio]);
  return (<div className="m-acciones">
    <span>{nombreP(r)} · {hhmm(r.hora)}</span>
    {w.datos ? <a className="m-btn prim" href={w.datos.enlace} target="_blank" rel="noreferrer">Enviar por WhatsApp</a> : espera(w)}
    {r.estado === 'pendiente' && <Boton texto="Ya lo envié" exito="Recordatorio marcado como enviado." hacer={() => post(`/recepcion/recordatorios/${r.id_recordatorio}/enviado`)} despues={() => { ctx.elegir('recordatorio', { ...r, estado: 'enviado' }); recargar(); }} />}
  </div>);
}
function EnviarWhatsapp({ ctx }) {
  const r = ctx.sel.recordatorio;
  const d = useDatos(() => (r ? get(`/recepcion/recordatorios/${r.id_recordatorio}/whatsapp`) : Promise.resolve(null)), [r && r.id_recordatorio]);
  if (!r) return <p className="m-nota">Primero elige un recordatorio en Consultar recordatorios.</p>;
  return (<div>
    <Ident k="Paciente" v={nombreP(r)} />
    {d.datos && <><p className="m-mensaje">{d.datos.mensaje}</p><a className="m-btn prim" href={d.datos.enlace} target="_blank" rel="noreferrer">Abrir WhatsApp</a></>}
    <p className="m-nota">Abre WhatsApp con el mensaje prellenado; después, Confirmar envío.</p>
  </div>);
}
function ConfirmarEnvio({ ctx }) {
  const r = ctx.sel.recordatorio;
  if (!r) return <p className="m-nota">Primero elige un recordatorio en Consultar recordatorios.</p>;
  return (<div>
    <Ident k="Paciente" v={nombreP(r)} />
    <p className="m-nota">{r.estado === 'pendiente' ? 'Márcalo después de mandarlo por WhatsApp.' : 'Este recordatorio ya está marcado como enviado.'}</p>
    <Boton texto="Confirmar envío" exito="Recordatorio enviado." hacer={() => post(`/recepcion/recordatorios/${r.id_recordatorio}/enviado`)} despues={() => ctx.elegir('recordatorio', { ...r, estado: 'enviado' })} />
  </div>);
}
function Abandono({ ctx }) {
  const d = useDatos(() => get('/recepcion/abandono'), []);
  const p = ctx.sel.paciente;
  return (<div>
    <Lista d={d} filas={d.datos} clave={(x) => x.id_paciente} elegido={p && p.id_paciente} onElegir={(x) => ctx.elegir('paciente', x)} vacio="Sin pacientes en abandono."
      render={(x) => <><b>{nombreP(x)}</b><span>{x.telefono} · última cita {fechaCorta(x.ultima_cita)} · {cuenta(x.intentos, 'intento', 'intentos')}</span></>} />
    {p && d.datos && d.datos.some((x) => x.id_paciente === p.id_paciente) && <div className="m-acciones"><span>{nombreP(p)}</span>
      <a className="m-btn" href={`tel:${p.telefono}`}>Llamar</a>
      <button className="m-btn prim" onClick={() => ctx.ir('app.recordatorios_y_recuperacion', 'registrar_intento')}>Registrar intento</button>
      {ctx.puede('app.agenda_de_citas') && <button className="m-btn" onClick={() => { ctx.elegir('cita', null); ctx.ir('app.agenda_de_citas', 'agendar'); }}>Agendar cita</button>}</div>}
  </div>);
}
function RegistrarIntento({ ctx }) {
  const p = ctx.sel.paciente;
  const [v, setV] = useState({ resultado: '', motivo: '' });
  if (!p) return <p className="m-nota">Primero elige un paciente en Pacientes en abandono.</p>;
  return (<div>
    <Ident k="Paciente" v={nombreP(p) + (p.folio ? ` (${p.folio})` : "")} />
    <Campo t="resultado"><select value={v.resultado} onChange={(e) => setV({ ...v, resultado: e.target.value })}><option value="">Elige…</option><option value="agendo_cita">Agendó cita</option><option value="no_contesto">No contestó</option><option value="no_le_interesa">No le interesa</option><option value="otro">Otro</option></select></Campo>
    <Campo t="motivo (obligatorio si es otro)"><textarea value={v.motivo} onChange={(e) => setV({ ...v, motivo: e.target.value })} /></Campo>
    <Boton texto="Registrar intento" exito="Intento registrado." hacer={() => post(`/recepcion/pacientes/${p.id_paciente}/intentos`, v)} despues={() => setV({ resultado: '', motivo: '' })} />
  </div>);
}

// ================================================================= NUTRIÓLOGO · Recepción de mercancía (usa Inventario)
const BORRADOR_R = 'clidep_movil_borrador_recepcion';
const BORRADOR_C = 'clidep_movil_borrador_conteo';
function useBorrador(clave, inicial) {
  const [b, setB] = useState(() => { try { return JSON.parse(localStorage.getItem(clave)) || inicial; } catch (_) { return inicial; } });
  const guardar = (n) => { setB(n); try { n ? localStorage.setItem(clave, JSON.stringify(n)) : localStorage.removeItem(clave); } catch (_) { /* */ } };
  return [b, guardar];
}
// Pasos de una captura que se envía junta (recepción del lunes o conteo del sábado): se puede ir y volver
// entre los submenús; el envío se hace en el último paso, con un resumen de lo que falta.
const PASOS_R = [['capturar_productos', 'Cantidades'], ['capturar_lote', 'Lote y caducidad'], ['evidencia', 'Fotos de la entrega']];
const PASOS_C = [['registrar_conteo', 'Conteo'], ['foto_producto', 'Fotos'], ['armar_solicitud', 'Solicitud']];
function Pasos({ ctx, pasos, actual }) {
  if (!ctx || !ctx.sub) return null;
  const i = pasos.findIndex(([id]) => id === actual);
  const ir = (id) => ctx.abrir(ctx.sub, ctx.sub.submenus.find((y) => y.id === id));
  return (
    <ol className="m-pasos">
      {pasos.map(([id, t], j) => <li key={id} className={j === i ? 'actual' : j < i ? 'hecho' : ''}><button type="button" onClick={() => ir(id)}><i>{j + 1}</i>{t}</button></li>)}
    </ol>
  );
}
function Siguiente({ ctx, pasos, actual }) {
  if (!ctx || !ctx.sub) return null;
  const i = pasos.findIndex(([id]) => id === actual);
  const sig = pasos[i + 1];
  if (!sig) return null;
  return <div className="m-envio"><button className="m-btn prim" onClick={() => ctx.abrir(ctx.sub, ctx.sub.submenus.find((y) => y.id === sig[0]))}>Siguiente: {sig[1]}</button><small>Lo que capturas se guarda en el celular aunque salgas.</small></div>;
}
const Revision = ({ errores, avisos }) => (errores.length || avisos.length ? (
  <div className="m-revision">
    {errores.map((t) => <p key={t} className="m-error">{t}</p>)}
    {avisos.map((t) => <p key={t} className="m-aviso">{t}</p>)}
  </div>
) : <p className="m-listo">Todo listo para enviar.</p>);

function useEsperado() { return useDatos(() => get('/inventario/esperado'), []); }
function CantidadEsperada() {
  const d = useEsperado();
  const x = d.datos;
  if (!x) return espera(d);
  if (!x.solicitud) return <p className="m-nota">No hay una solicitud confirmada esperando entrega para tu sucursal.</p>;
  return (<div>
    <Ident k="Solicitud" v={`#${x.solicitud.id_solicitud}`} />
    <Lista filas={x.renglones} clave={(r) => r.id_producto} render={(r) => <><b>{r.nombre}</b><span>esperado: <b className="mono">{r.cantidad_esperada}</b> {UNIDAD[r.unidad_base]}</span></>} />
    <p className="m-nota">Lo que la coordinadora autorizó para tu sucursal.</p>
  </div>);
}
function EnviarRecepcion({ b, setB, esperado }) {
  const toast = useToast();
  if (!b || !esperado || !esperado.solicitud) return null;
  const ren = (r) => b.renglones[r.id_producto] || {};
  const sinCantidad = esperado.renglones.filter((r) => ren(r).cantidad_recibida === undefined || ren(r).cantidad_recibida === '');
  const sinLote = esperado.renglones.filter((r) => r.tipo_producto === 'medicamento' && Number(ren(r).cantidad_recibida) > 0 && (!ren(r).lote_codigo || !ren(r).fecha_caducidad));
  const errores = [
    ...(sinLote.length ? [`Falta lote o caducidad de: ${sinLote.map((r) => r.nombre).join(', ')}.`] : []),
    ...(!b.evidencias.length ? ['Toma al menos una foto de la mercancía recibida.'] : []),
  ];
  const avisos = sinCantidad.length ? [`${sinCantidad.length} ${sinCantidad.length === 1 ? 'producto' : 'productos'} sin cantidad: se enviarán como «no llegó» (0).`] : [];
  async function enviar() {
    const u = b.uuid_cliente || uuid();
    try { await S.encolar({ uuid_cliente: u, ruta: '/inventario/recepciones', titulo: 'Recepción de mercancía', clave: 'recepcion:' + esperado.solicitud.id_solicitud, cuerpo: { uuid_cliente: u, id_solicitud: esperado.solicitud.id_solicitud, fecha_hora: b.fecha_hora, renglones: esperado.renglones.map((r) => ({ id_producto: r.id_producto, ...(b.renglones[r.id_producto] || {}), cantidad_recibida: (b.renglones[r.id_producto] || {}).cantidad_recibida ?? 0 })), evidencias: b.evidencias } }); } catch (e) { toast(e.message, 'error'); return; }
    const p = S.pendiente('recepcion:' + esperado.solicitud.id_solicitud);
    toast(p ? (p.estado === 'error' ? 'No se pudo enviar: ' + p.error : 'Sin señal: la recepción quedó guardada en el celular y se enviará sola.') : 'Recepción enviada a la coordinadora.', p && p.estado === 'error' ? 'error' : 'bien');
    setB(null);
  }
  return (<>
    <Revision errores={errores} avisos={avisos} />
    <div className="m-envio"><button className="m-btn prim" disabled={errores.length > 0} onClick={enviar}>Enviar recepción</button><small>Se envía ahora o en cuanto haya señal.</small></div>
  </>);
}
const ahoraLocal = () => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return `${hoyTxt()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };
function nuevoBorradorR(esperado) { return { uuid_cliente: uuid(), id_solicitud: esperado.solicitud.id_solicitud, fecha_hora: ahoraLocal(), renglones: {}, evidencias: [] }; }
function CapturarProductos({ ctx }) {
  const d = useEsperado();
  const [b, setB] = useBorrador(BORRADOR_R, null);
  const x = d.datos;
  if (!x) return espera(d);
  if (!x.solicitud) return <p className="m-nota">No hay entrega esperada.</p>;
  if (S.pendiente('recepcion:' + x.solicitud.id_solicitud)) return <YaGuardada />;
  const bb = b && b.id_solicitud === x.solicitud.id_solicitud ? b : nuevoBorradorR(x);
  const cambia = (id, k, v) => setB({ ...bb, renglones: { ...bb.renglones, [id]: { ...(bb.renglones[id] || {}), [k]: v } } });
  const todoCompleto = () => setB({ ...bb, renglones: Object.fromEntries(x.renglones.map((r) => [r.id_producto, { ...(bb.renglones[r.id_producto] || {}), cantidad_recibida: String(r.cantidad_esperada) }])) });
  return (<div>
    <Pasos ctx={ctx} pasos={PASOS_R} actual="capturar_productos" />
    <button type="button" className="m-btn" onClick={todoCompleto}>Llegó todo lo esperado</button>
    <p className="m-nota">Después corrige solo lo que llegó diferente.</p>
    {x.renglones.map((r) => (
      <div key={r.id_producto} className="m-renglon"><b>{r.nombre}</b><span>esperado {r.cantidad_esperada}</span>
        <input type="number" min="0" inputMode="numeric" placeholder="—" value={(bb.renglones[r.id_producto] || {}).cantidad_recibida ?? ''} onChange={(e) => cambia(r.id_producto, 'cantidad_recibida', e.target.value)} /></div>
    ))}
    <Siguiente ctx={ctx} pasos={PASOS_R} actual="capturar_productos" />
  </div>);
}
function CapturarLote({ ctx }) {
  const d = useEsperado();
  const [b, setB] = useBorrador(BORRADOR_R, null);
  const x = d.datos;
  if (!x) return espera(d);
  if (!x.solicitud) return <p className="m-nota">No hay entrega esperada.</p>;
  if (S.pendiente('recepcion:' + x.solicitud.id_solicitud)) return <YaGuardada />;
  const bb = b && b.id_solicitud === x.solicitud.id_solicitud ? b : nuevoBorradorR(x);
  const cambia = (id, k, v) => setB({ ...bb, renglones: { ...bb.renglones, [id]: { ...(bb.renglones[id] || {}), [k]: v } } });
  const lista = [...x.renglones].sort((p, q) => (p.tipo_producto === 'medicamento' ? 0 : 1) - (q.tipo_producto === 'medicamento' ? 0 : 1));
  return (<div>
    <Pasos ctx={ctx} pasos={PASOS_R} actual="capturar_lote" />
    {lista.map((r) => (
      <div key={r.id_producto} className="m-tarjeta"><b>{r.nombre}{r.tipo_producto === 'medicamento' && <em className="m-obligatorio">obligatorio</em>}</b>
        <Campo t="código de lote"><input value={(bb.renglones[r.id_producto] || {}).lote_codigo || ''} onChange={(e) => cambia(r.id_producto, 'lote_codigo', e.target.value)} /></Campo>
        <Campo t="fecha de caducidad"><input type="date" value={(bb.renglones[r.id_producto] || {}).fecha_caducidad || ''} onChange={(e) => cambia(r.id_producto, 'fecha_caducidad', e.target.value)} /></Campo>
      </div>
    ))}
    <p className="m-nota">En medicamentos el lote y la caducidad son obligatorios; en lo demás, captúralos si vienen en la caja.</p>
    <Siguiente ctx={ctx} pasos={PASOS_R} actual="capturar_lote" />
  </div>);
}
function Foto({ f, alt, className }) { const src = useFoto(f); return src ? <img className={className} src={src} alt={alt} /> : <span className={className} />; }
function Evidencia({ ctx }) {
  const toast = useToast();
  const d = useEsperado();
  const [b, setB] = useBorrador(BORRADOR_R, null);
  const x = d.datos;
  if (!x) return espera(d);
  if (!x.solicitud) return <p className="m-nota">No hay entrega esperada.</p>;
  if (S.pendiente('recepcion:' + x.solicitud.id_solicitud)) return <YaGuardada />;
  const bb = b && b.id_solicitud === x.solicitud.id_solicitud ? b : nuevoBorradorR(x);
  return (<div>
    <Pasos ctx={ctx} pasos={PASOS_R} actual="evidencia" />
    <p className="m-nota">Toma fotos de la mercancía recibida y de las etiquetas con lote y caducidad.</p>
    <label className="m-btn">Tomar foto<input type="file" accept="image/*" capture="environment" hidden onChange={async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { const ref = await S.reducir(f); setB({ ...bb, evidencias: [...bb.evidencias, ref] }); } catch (x) { toast(x.message, 'error'); } }} /></label>
    <div className="m-fotos">{bb.evidencias.map((f, i) => <figure key={f.slice(0, 60) + i}><Foto f={f} alt={`Evidencia ${i + 1}`} /><button onClick={() => setB({ ...bb, evidencias: bb.evidencias.filter((_, j) => j !== i) })}>Quitar</button></figure>)}</div>
    <EnviarRecepcion b={bb} setB={setB} esperado={x} />
  </div>);
}
function YaGuardada() { return <div className="m-revision"><p className="m-aviso">Esta entrega ya la capturaste y está guardada en el celular. Se enviará sola a la coordinadora en cuanto haya señal.</p></div>; }
function Pendientes({ tipo }) {
  const [, set] = useState(0);
  useEffect(() => S.escuchar(() => set((x) => x + 1)), []);
  const p = S.cola().filter((x) => x.ruta.includes(tipo));
  return p.map((x) => <div key={x.uuid_cliente} className="m-fila local"><b>{x.titulo}</b><span>{x.error ? 'No se pudo enviar: ' + x.error : 'Guardado en el celular, se enviará al haber señal'}</span></div>);
}
function MisRecepciones({ ctx }) {
  const d = useDatos(() => get('/inventario/recepciones'), []);
  const r = ctx.sel.recepcion;
  return (<div>
    <Pendientes tipo="recepciones" />
    <Lista d={d} filas={d.datos} clave={(x) => x.id_recepcion} elegido={r && r.id_recepcion} onElegir={(x) => ctx.elegir('recepcion', x)}
      render={(x) => <><b>{fechaHora(x.fecha_hora)} · <Estado e={x.estado} texto={{ capturada: 'Capturada', devuelta: 'Devuelta', validada: 'Validada' }[x.estado]} /></b><span>{cuenta(x.diferencias, 'diferencia', 'diferencias')} · {cuenta(x.fotos, 'foto', 'fotos')}{x.motivo_devolucion ? ' · motivo: ' + x.motivo_devolucion : ''}</span></>} />
  </div>);
}
function CorregirRecepcion({ ctx }) {
  const lista = useDatos(() => get('/inventario/recepciones?estado=devuelta'), []);
  const [r, setR] = useState(null);
  const det = useDatos(() => (r ? get('/inventario/recepciones/' + r.id_recepcion) : Promise.resolve(null)), [r && r.id_recepcion]);
  const [ren, setRen] = useState({});
  const toast = useToast();
  if (!r) return <div><Lista d={lista} filas={lista.datos} clave={(x) => x.id_recepcion} onElegir={setR} vacio="No tienes recepciones devueltas." render={(x) => <><b>{fechaHora(x.fecha_hora)}</b><span>motivo de la devolución: {x.motivo_devolucion}</span></>} /><p className="m-nota">Llega devuelta por la coordinadora; se corrige sobre la misma recepción.</p></div>;
  if (!det.datos) return espera(det);
  const valor = (dd, k) => (ren[dd.id_producto] && ren[dd.id_producto][k] !== undefined ? ren[dd.id_producto][k] : k === 'cantidad_recibida' ? dd.cantidad_recibida : k === 'lote_codigo' ? dd.lote || '' : dd.fecha_caducidad ? String(dd.fecha_caducidad).slice(0, 10) : '');
  const cambia = (id, k, v) => setRen({ ...ren, [id]: { ...(ren[id] || {}), [k]: v } });
  return (<div>
    <Ident k="Recepción" v={`#${r.id_recepcion}`} />
    <p className="m-mensaje">Motivo de la devolución: {r.motivo_devolucion}</p>
    {det.datos.detalle.map((dd) => (
      <div key={dd.renglon} className="m-tarjeta"><b>{dd.producto}</b><span className="m-nota">esperado {dd.cantidad_esperada}</span>
        <Campo t="cantidad recibida"><input type="number" min="0" value={valor(dd, 'cantidad_recibida')} onChange={(e) => cambia(dd.id_producto, 'cantidad_recibida', e.target.value)} /></Campo>
        <Campo t="código de lote"><input value={valor(dd, 'lote_codigo')} onChange={(e) => cambia(dd.id_producto, 'lote_codigo', e.target.value)} /></Campo>
        <Campo t="fecha de caducidad"><input type="date" value={valor(dd, 'fecha_caducidad')} onChange={(e) => cambia(dd.id_producto, 'fecha_caducidad', e.target.value)} /></Campo>
      </div>
    ))}
    <button className="m-btn prim" onClick={async () => {
      try { await S.encolar({ uuid_cliente: uuid(), metodo: 'PUT', ruta: '/inventario/recepciones/' + r.id_recepcion, titulo: 'Corrección de recepción', cuerpo: { renglones: det.datos.detalle.map((dd) => ({ id_producto: dd.id_producto, cantidad_recibida: valor(dd, 'cantidad_recibida'), lote_codigo: valor(dd, 'lote_codigo') || null, fecha_caducidad: valor(dd, 'fecha_caducidad') || null, observaciones: dd.observaciones })) } }); } catch (e) { toast(e.message, 'error'); return; }
      toast(S.sinSenal() ? 'Sin señal: la corrección quedó guardada y se enviará sola.' : 'Corrección enviada a la coordinadora.'); setR(null); lista.recargar();
    }}>Corregir y reenviar</button>
  </div>);
}

// ================================================================= NUTRIÓLOGO · Conteo semanal y solicitud (usa Inventario)
function usePlantilla() { return useDatos(() => get('/inventario/conteos/plantilla'), []); }
function nuevoBorradorC() { return { uuid_cliente: uuid(), fecha_cierre: hoyTxt(), renglones: {}, solicitud: {} }; }
function EnviarConteo({ b, setB, plantilla }) {
  const toast = useToast();
  if (!b || !plantilla) return null;
  const contado = (p) => b.renglones[p.id_producto] && b.renglones[p.id_producto].stock_fisico !== '' && b.renglones[p.id_producto].stock_fisico !== undefined;
  const contados = plantilla.filter(contado).length;
  const sinFoto = plantilla.filter((p) => contado(p) && !b.renglones[p.id_producto].foto).length;
  const faltan = plantilla.length - contados;
  const errores = contados ? [] : ['Cuenta al menos un producto en el paso 1.'];
  const avisos = [
    ...(contados && faltan ? [`Faltan ${faltan} ${faltan === 1 ? 'producto' : 'productos'} por contar; solo se envían los contados.`] : []),
    ...(sinFoto ? [`${sinFoto} ${sinFoto === 1 ? 'producto contado no tiene' : 'productos contados no tienen'} foto. La foto es la evidencia con la que la coordinadora aprueba las diferencias.`] : []),
  ];
  async function enviar() {
    try { await S.encolar({ uuid_cliente: b.uuid_cliente, ruta: '/inventario/conteos', titulo: 'Conteo semanal y solicitud', clave: 'conteo:' + b.uuid_cliente,
      cuerpo: { uuid_cliente: b.uuid_cliente, fecha_cierre: b.fecha_cierre, renglones: plantilla.filter((p) => b.renglones[p.id_producto] && b.renglones[p.id_producto].stock_fisico !== '' && b.renglones[p.id_producto].stock_fisico !== undefined).map((p) => ({ id_producto: p.id_producto, stock_fisico: b.renglones[p.id_producto].stock_fisico, foto: b.renglones[p.id_producto].foto || null })),
        solicitud: Object.entries(b.solicitud).filter(([, c]) => Number(c) > 0).map(([id, c]) => ({ id_producto: Number(id), cantidad: c })) } }); } catch (e) { toast(e.message, 'error'); return; }
    const p = S.pendiente('conteo:' + b.uuid_cliente);
    toast(p ? (p.estado === 'error' ? 'No se pudo enviar: ' + p.error : 'Sin señal: el conteo quedó guardado en el celular y se enviará solo.') : 'Conteo y solicitud enviados a la coordinadora.', p && p.estado === 'error' ? 'error' : 'bien');
    setB(null);
  }
  return (<>
    <Revision errores={errores} avisos={avisos} />
    <div className="m-envio"><button className="m-btn prim" disabled={!contados} onClick={enviar}>Enviar conteo{Object.values(b.solicitud).some((c) => Number(c) > 0) ? ' y solicitud' : ''} ({contados} de {plantilla.length})</button><small>Se envía ahora o en cuanto haya señal.</small></div>
  </>);
}
function MisConteos({ ctx }) {
  const c = useDatos(() => get('/inventario/conteos'), []);
  const s = useDatos(() => get('/inventario/solicitudes'), []);
  return (<div>
    <Pendientes tipo="conteos" />
    <h3 className="m-h3">Conteos</h3>
    <Lista d={c} filas={c.datos} clave={(x) => x.id_conteo} onElegir={(x) => ctx.elegir('conteo', x)} elegido={ctx.sel.conteo && ctx.sel.conteo.id_conteo}
      render={(x) => <><b>{fechaCorta(x.fecha_cierre)} · <Estado e={x.estado} /></b><span>{cuenta(x.diferencias, 'diferencia', 'diferencias')}{x.motivo_devolucion ? ' · ' + x.motivo_devolucion : ''}</span></>} />
    <h3 className="m-h3">Solicitudes</h3>
    <Lista d={s} filas={s.datos} clave={(x) => x.id_solicitud} onElegir={(x) => ctx.elegir('solicitud', x)} elegido={ctx.sel.solicitud && ctx.sel.solicitud.id_solicitud}
      render={(x) => <><b>{fechaHora(x.fecha_hora)} · <Estado e={x.estado} texto={{ enviada: 'Enviada', cancelada: 'Cancelada', confirmada: 'Confirmada', surtida: 'Surtida' }[x.estado]} /></b><span>{cuenta(x.productos, 'producto', 'productos')} · {cuenta(x.piezas, 'pieza', 'piezas')}</span></>} />
  </div>);
}
function RegistrarConteo({ ctx }) {
  const pl = usePlantilla();
  const hechos = useDatos(() => get('/inventario/conteos'), []);
  const [b, setB] = useBorrador(BORRADOR_C, null);
  if (!pl.datos) return espera(pl);
  if (!b && hechos.datos && hechos.datos.some((x) => String(x.fecha_cierre).slice(0, 10) === hoyTxt())) return <div className="m-revision"><p className="m-aviso">El conteo de hoy ya se envió. Si hay que corregirlo, pide a la coordinadora que te lo devuelva; te llegará en «Corregir y reenviar conteo».</p></div>;
  const bb = b || nuevoBorradorC();
  const cambia = (id, v) => setB({ ...bb, renglones: { ...bb.renglones, [id]: { ...(bb.renglones[id] || {}), stock_fisico: v } } });
  return (<div>
    <Pasos ctx={ctx} pasos={PASOS_C} actual="registrar_conteo" />
    <p className="m-nota">Cuenta lo que hay físicamente en el anaquel.</p>
    {pl.datos.map((p) => <div key={p.id_producto} className="m-renglon"><b>{p.nombre}</b><span>{UNIDAD[p.unidad_base]}</span><input type="number" min="0" inputMode="numeric" placeholder="—" value={(bb.renglones[p.id_producto] || {}).stock_fisico ?? ''} onChange={(e) => cambia(p.id_producto, e.target.value)} /></div>)}
    <Siguiente ctx={ctx} pasos={PASOS_C} actual="registrar_conteo" />
  </div>);
}
function FotoProducto({ ctx }) {
  const toast = useToast();
  const pl = usePlantilla();
  const [b, setB] = useBorrador(BORRADOR_C, null);
  if (!pl.datos) return espera(pl);
  const bb = b || nuevoBorradorC();
  return (<div>
    <Pasos ctx={ctx} pasos={PASOS_C} actual="foto_producto" />
    <p className="m-nota">Una foto por producto, donde se vea cuántas piezas hay.</p>
    {pl.datos.map((p) => {
      const f = (bb.renglones[p.id_producto] || {}).foto;
      return <div key={p.id_producto} className="m-renglon"><b>{p.nombre}</b>{f ? <Foto className="m-mini" f={f} alt="" /> : <span />}
        <label className="m-btn chico">{f ? 'Otra' : 'Foto'}<input type="file" accept="image/*" capture="environment" hidden onChange={async (e) => { const a = e.target.files[0]; e.target.value = ''; if (!a) return; try { const d = await S.reducir(a); setB({ ...bb, renglones: { ...bb.renglones, [p.id_producto]: { ...(bb.renglones[p.id_producto] || {}), foto: d } } }); } catch (x) { toast(x.message, 'error'); } }} /></label></div>;
    })}
    <Siguiente ctx={ctx} pasos={PASOS_C} actual="foto_producto" />
  </div>);
}
function ArmarSolicitud({ ctx }) {
  const pl = usePlantilla();
  const [b, setB] = useBorrador(BORRADOR_C, null);
  if (!pl.datos) return espera(pl);
  const bb = b || nuevoBorradorC();
  const sugerida = (p) => { const f = (bb.renglones[p.id_producto] || {}).stock_fisico; return f === undefined || f === '' ? null : Math.max(0, Number(p.stock_oficial) - Number(f)); };
  const usarSugeridas = () => setB({ ...bb, solicitud: Object.fromEntries(pl.datos.map((p) => [p.id_producto, sugerida(p) ? String(sugerida(p)) : (bb.solicitud[p.id_producto] ?? '')])) });
  return (<div>
    <Pasos ctx={ctx} pasos={PASOS_C} actual="armar_solicitud" />
    <button type="button" className="m-btn" onClick={usarSugeridas}>Pedir las cantidades sugeridas</button>
    {pl.datos.map((p) => <div key={p.id_producto} className="m-renglon"><b>{p.nombre}</b><span>sugerido: {sugerida(p) ?? '—'}</span>
      <input type="number" min="0" inputMode="numeric" placeholder={sugerida(p) ? String(sugerida(p)) : 'cantidad'} value={bb.solicitud[p.id_producto] ?? ''} onChange={(e) => setB({ ...bb, solicitud: { ...bb.solicitud, [p.id_producto]: e.target.value } })} /></div>)}
    <p className="m-nota">Lo sugerido es lo que falta para llegar al stock oficial de la sucursal, según lo que contaste. Puedes cambiarlo.</p>
    <EnviarConteo b={bb} setB={setB} plantilla={pl.datos} />
  </div>);
}
function ModificarSolicitud({ ctx }) {
  const lista = useDatos(() => get('/inventario/solicitudes?estado=enviada'), []);
  const [s, setS] = useState(null);
  const det = useDatos(() => (s ? get('/inventario/solicitudes/' + s.id_solicitud) : Promise.resolve(null)), [s && s.id_solicitud]);
  const [c, setC] = useState({});
  if (!s) return <div><Lista d={lista} filas={lista.datos} clave={(x) => x.id_solicitud} onElegir={setS} vacio="No tienes solicitudes sin confirmar." render={(x) => <><b>{fechaHora(x.fecha_hora)}</b><span>{cuenta(x.productos, 'producto', 'productos')} · {cuenta(x.piezas, 'pieza', 'piezas')}</span></>} /><p className="m-nota">Solo mientras la coordinadora no la confirma.</p></div>;
  if (!det.datos) return espera(det);
  const val = (x) => (c[x.id_producto] !== undefined ? c[x.id_producto] : x.cantidad_solicitada);
  return (<div>
    <Ident k="Solicitud" v={`#${s.id_solicitud}`} />
    {det.datos.detalle.map((x) => <div key={x.id_producto} className="m-renglon"><b>{x.producto}</b><span>cantidad solicitada</span><input type="number" min="0" value={val(x)} onChange={(e) => setC({ ...c, [x.id_producto]: e.target.value })} /></div>)}
    <div className="m-columna">
      <Boton texto="Guardar cambios" exito="Solicitud modificada." hacer={() => put('/inventario/solicitudes/' + s.id_solicitud, { renglones: det.datos.detalle.map((x) => ({ id_producto: x.id_producto, cantidad: val(x) })) })} despues={() => { setS(null); lista.recargar(); }} />
      <Boton peligro texto="Cancelar solicitud" exito="Solicitud cancelada." hacer={() => post(`/inventario/solicitudes/${s.id_solicitud}/cancelar`)} despues={() => { setS(null); lista.recargar(); }} />
    </div>
  </div>);
}
function CorregirConteo() {
  const lista = useDatos(() => get('/inventario/conteos?estado=devuelto'), []);
  const [ct, setCt] = useState(null);
  const det = useDatos(() => (ct ? get('/inventario/conteos/' + ct.id_conteo) : Promise.resolve(null)), [ct && ct.id_conteo]);
  const [c, setC] = useState({});
  const toast = useToast();
  if (!ct) return <div><Lista d={lista} filas={lista.datos} clave={(x) => x.id_conteo} onElegir={setCt} vacio="No tienes conteos devueltos." render={(x) => <><b>{fechaCorta(x.fecha_cierre)}</b><span>motivo de la devolución: {x.motivo_devolucion}</span></>} /><p className="m-nota">Llega devuelto por la coordinadora; se corrige sobre el mismo conteo.</p></div>;
  if (!det.datos) return espera(det);
  const val = (x) => (c[x.id_producto] !== undefined ? c[x.id_producto] : x.stock_fisico);
  return (<div>
    <Ident k="Conteo del" v={fechaCorta(ct.fecha_cierre)} />
    <p className="m-mensaje">Motivo de la devolución: {ct.motivo_devolucion}</p>
    {det.datos.detalle.map((x) => <div key={x.id_producto} className="m-renglon"><b>{x.producto}</b><span>stock físico</span><input type="number" min="0" value={val(x)} onChange={(e) => setC({ ...c, [x.id_producto]: e.target.value })} /></div>)}
    <button className="m-btn prim" onClick={async () => { try { await S.encolar({ uuid_cliente: uuid(), metodo: 'PUT', ruta: '/inventario/conteos/' + ct.id_conteo, titulo: 'Corrección de conteo', cuerpo: { renglones: det.datos.detalle.map((x) => ({ id_producto: x.id_producto, stock_fisico: val(x) })) } }); } catch (e) { toast(e.message, 'error'); return; } toast(S.sinSenal() ? 'Sin señal: la corrección quedó guardada y se enviará sola.' : 'Corrección enviada a la coordinadora.'); setCt(null); lista.recargar(); }}>Corregir y reenviar</button>
  </div>);
}

// ================================================================= EN SEGUNDO PLANO · Envío y sincronización
function Cola({ explicacion }) {
  const [, set] = useState(0);
  const [confirmar, setConfirmar] = useState(null);
  useEffect(() => S.escuchar(() => set((x) => x + 1)), []);
  const c = S.cola();
  return (<div>
    <p className="m-nota sis">{explicacion}</p>
    {S.puedeSimular() && <label className="m-interruptor"><input type="checkbox" checked={S.sinSenal()} onChange={(e) => S.simularSinSenal(e.target.checked)} />Simular sin señal (base de prueba)</label>}
    {c.length ? c.map((x) => (
      <div key={x.uuid_cliente} className="m-tarjeta">
        <b>{x.titulo}</b>
        <span className="m-nota">{x.estado === 'error' ? `No se pudo enviar: ${x.error}` : `Pendiente de enviar${x.intentos ? ` (${x.intentos} intento${x.intentos === 1 ? '' : 's'})` : ''}`}. Guardado el {new Date(x.creado).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.</span>
        {x.estado === 'error' && (confirmar === x.uuid_cliente
          ? <div className="m-revision"><p className="m-error">Se borrará del celular y no llegará a la coordinadora.</p><div className="m-columna"><button className="m-btn peligro" onClick={() => { S.quitar(x.uuid_cliente); setConfirmar(null); }}>Sí, descartar</button><button className="m-btn" onClick={() => setConfirmar(null)}>No</button></div></div>
          : <div className="m-columna"><button className="m-btn prim" onClick={() => S.reintentar(x.uuid_cliente)}>Reintentar</button><button className="m-btn peligro" onClick={() => setConfirmar(x.uuid_cliente)}>Descartar</button></div>)}
      </div>
    )) : <p className="m-nota">No hay nada guardado en el celular.</p>}
  </div>);
}
const GuardadoSinSenal = () => <Cola explicacion="Si no hay señal, lo que capturas se guarda en el celular y no se pierde." />;
const ReenvioAutomatico = () => <Cola explicacion="Cuando vuelve la señal, lo guardado se envía solo. Si algo ya se había enviado, no se duplica." />;
function CerrarSesion({ ctx }) {
  const n = S.cola().length;
  return <div>{n ? <p className="m-aviso">Tienes {cuenta(n, 'captura', 'capturas')} sin enviar. Se quedan guardadas en el celular y se enviarán cuando vuelvas a entrar con tu cuenta y haya señal.</p> : <p className="m-nota">No tienes nada pendiente de enviar.</p>}<button className="m-btn prim" onClick={ctx.salir}>Cerrar sesión</button></div>;
}
function SesionIniciada({ ctx }) {
  return <div><p className="m-nota">Sesión iniciada como {ctx.usuario.nombre} ({ROLES[ctx.usuario.rol]}).</p></div>;
}

Object.assign(PANTALLAS, {
  'app.inicio_de_sesion': { iniciar_sesion: SesionIniciada, cerrar_sesion: CerrarSesion },
  'app.pacientes': { consultar_pacientes: ConsultarPacientes, alta_paciente: AltaPaciente, modificar_contacto: ModificarContacto },
  'app.agenda_de_citas': { agenda_dia: AgendaDia, agendar: AgendarCita, estado_cita: EstadoCita },
  'app.recordatorios_y_recuperacion': { consultar_recordatorios: ConsultarRecordatorios, enviar_whatsapp: EnviarWhatsapp, confirmar_envio: ConfirmarEnvio, abandono: Abandono, registrar_intento: RegistrarIntento },
  'app.recepcion_de_mercancia': { cantidad_esperada: CantidadEsperada, capturar_productos: CapturarProductos, capturar_lote: CapturarLote, evidencia: Evidencia, mis_recepciones: MisRecepciones, corregir_recepcion: CorregirRecepcion },
  'app.conteo_semanal_y_solicitud': { mis_conteos: MisConteos, registrar_conteo: RegistrarConteo, foto_producto: FotoProducto, armar_solicitud: ArmarSolicitud, modificar_solicitud: ModificarSolicitud, corregir_conteo: CorregirConteo },
  'app.envio_y_sincronizacion': { guardado_sin_senal: GuardadoSinSenal, reenvio_automatico: ReenvioAutomatico },
});
