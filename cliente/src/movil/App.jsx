// MÓDULO APP MÓVIL (cliente aparte, /movil). Sigue su diagrama de modularidad:
//   · cada submódulo del rol es una pestaña de abajo (Recepcionista: Agenda, Pacientes, Recordar;
//     Nutriólogo: Entrega, Conteo);
//   · sus submenús son acciones dentro de la pestaña, donde se usan (ver DIAGRAMA al final);
//   · «Todos los roles» (inicio de sesión) y «En segundo plano» (envío y sincronización) viven en «Cuenta»
//     y en el aviso de señal, que solo aparece cuando hay algo que decir.
// No tiene tablas propias: usa las rutas de Núcleo común, Recepción e Inventario.
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { get, post, put, qs, fijarToken, hayToken, iniciarSesion, baseActual, esApk, servidorActual, fijarServidor, usuarioRecordado, recordarUsuario, borrarCopias, servidorInalcanzable } from '../api.js';
import { ProveedorToast, useDatos, useAccion, useToast, fechaCorta, fechaHora, fechaLarga, hoyTxt, sumarDias, hhmm, nombreP, uuid, UNIDAD, cuenta } from '../ui.jsx';
import { ROLES } from '../mapa.js';
import * as S from './sincronizacion.js';
import { useFoto } from './fotos.js';
import { Atras, Flecha, Nube, Calendario, Persona, Mensaje, Caja, Portapapeles, Telefono, Camara, Palomita, Menos, Mas, Cerrar, Buscar } from '../iconos.jsx';
import { Marca } from '../marca.jsx';

// App de demostración (APK aparte): trae su propia base SQLite y el servidor del sistema dentro del celular.
const DEMO = typeof window !== 'undefined' && !!window.__CLIDEP_DEMO__;
const CUENTAS_DEMO = [['Recepcionista', 'mariana.lopez@clidep.mx', 'Agenda, pacientes y recordatorios'], ['Nutrióloga', 'daniela.garza@clidep.mx', 'Entrega de mercancía y conteo']];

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

function Portada({ children, texto }) {
  return (
    <div className="m-ingreso">
      <div className="m-portada"><Marca tam={64} /><b>CLIDEP</b><span>{texto}</span></div>
      {children}
    </div>
  );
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
    <Portada texto="Conecta el celular con el servidor de la clínica.">
      <form onSubmit={probar}>
        <Campo t="Dirección del servidor"><input type="text" inputMode="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="http://192.168.1.50:3000" autoCapitalize="off" autoCorrect="off" required /></Campo>
        <p className="m-nota">En el sistema de escritorio aparece en el menú de tu usuario, en «Dirección para la App móvil». Si el servidor está en la nube, usa su dirección.</p>
        {error && <p className="m-error" role="alert">{error}</p>}
        <button className="m-btn prim" disabled={ocupado}>{ocupado ? 'Conectando…' : 'Conectar'}</button>
        {cancelar && <button type="button" className="m-btn" onClick={cancelar}>Cancelar</button>}
      </form>
    </Portada>
  );
}

// ----------------------------------------------------------------- Todos los roles · Inicio de sesión · Iniciar sesión
function IniciarSesion({ entrar, cambiarServidor }) {
  const [v, setV] = useState({ correo: '', contrasena: '' });
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  async function entrarCon(datos) {
    setOcupado(true); setError('');
    try { const r = await iniciarSesion(datos); entrar(r.usuario); } catch (x) { setError(x.message); } finally { setOcupado(false); }
  }
  const ir = (e) => { e.preventDefault(); entrarCon(v); };
  return (
    <Portada texto={DEMO ? 'Demostración: todo funciona dentro de este celular, sin servidor ni internet.' : 'Agenda, pacientes y mercancía de tu sucursal.'}>
      {DEMO && (
        <div className="m-demo-cuentas">
          <p className="m-nota">Entra con una cuenta de ejemplo de la sucursal Apodaca 1:</p>
          {CUENTAS_DEMO.map(([t, correo, d]) => <button key={correo} type="button" className="m-fila-enlace" disabled={ocupado} onClick={() => entrarCon({ correo, contrasena: 'clidep123' })}><span><b>{t}</b><small>{d}</small></span><Flecha tam={18} /></button>)}
          <p className="m-nota">O escribe una cuenta abajo; todas las cuentas de ejemplo usan la contraseña clidep123.</p>
        </div>
      )}
      <form onSubmit={ir}>
        <Campo t="Correo"><input type="email" value={v.correo} onChange={(e) => setV({ ...v, correo: e.target.value })} autoComplete="username" required /></Campo>
        <Campo t="Contraseña"><input type="password" value={v.contrasena} onChange={(e) => setV({ ...v, contrasena: e.target.value })} autoComplete="current-password" required /></Campo>
        {error && <p className="m-error" role="alert">{error}</p>}
        <button className="m-btn prim" disabled={ocupado}>{ocupado ? 'Entrando…' : 'Entrar'}</button>
        {cambiarServidor && !DEMO && <button type="button" className="m-enlace" onClick={cambiarServidor}>Cambiar servidor ({servidorActual().replace(/^https?:\/\//, '')})</button>}
      </form>
    </Portada>
  );
}

// ----------------------------------------------------------------- estructura: pestañas (submódulos) y pantallas encima
const PESTANAS = {
  'app.agenda_de_citas': { t: 'Agenda', Icono: Calendario },
  'app.pacientes': { t: 'Pacientes', Icono: Persona },
  'app.recordatorios_y_recuperacion': { t: 'Recordar', Icono: Mensaje },
  'app.recepcion_de_mercancia': { t: 'Entrega', Icono: Caja },
  'app.conteo_semanal_y_solicitud': { t: 'Conteo', Icono: Portapapeles },
};
const ORDEN = Object.keys(PESTANAS);
const PESTANA_GUARDADA = 'clidep_movil_pestana';

function Inicio({ usuario, salir }) {
  const permisos = useMemo(() => new Set(usuario.permisos), [usuario]);
  const tabs = ORDEN.filter((k) => permisos.has(k));
  const [tab, setTab] = useState(() => { const g = sessionStorage.getItem(PESTANA_GUARDADA); return tabs.includes(g) ? g : tabs[0]; });
  const [pila, setPila] = useState([]);      // pantallas encima de la pestaña: [{ id, props }]
  const [hoja, setHoja] = useState(null);    // hoja que sube desde abajo con las acciones de un registro
  const toast = useToast();
  const estado = useRef({}); estado.current = { pila, hoja };
  // Botón «atrás» de Android (app instalada): cierra la hoja, regresa una pantalla; en la pestaña, minimiza la app.
  useEffect(() => {
    const P = window.Capacitor && window.Capacitor.Plugins && window.Capacitor.Plugins.App;
    if (!P) return undefined;
    const h = P.addListener('backButton', () => {
      if (estado.current.hoja) setHoja(null);
      else if (estado.current.pila.length) setPila((x) => x.slice(0, -1));
      else P.minimizeApp();
    });
    return () => { Promise.resolve(h).then((x) => x && x.remove && x.remove()); };
  }, []);
  // Con señal, se dejan guardadas en el celular las listas que usan las capturas, para poder trabajar sin señal después.
  useEffect(() => {
    if (permisos.has('app.conteo_semanal_y_solicitud')) get('/inventario/conteos/plantilla').catch(() => {});
    if (permisos.has('app.recepcion_de_mercancia')) get('/inventario/esperado').catch(() => {});
    if (permisos.has('app.agenda_de_citas')) get('/nucleo/listas').catch(() => {});
  }, []);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { S.limpiarFotos([BORRADOR_R, BORRADOR_C].map((k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (_) { return null; } })); }, []);
  const irPestana = (k) => { setHoja(null); setPila([]); setTab(k); try { sessionStorage.setItem(PESTANA_GUARDADA, k); } catch (_) { /* */ } };
  const ctx = {
    usuario, toast, salir,
    puede: (k) => permisos.has(k),
    abrir: (id, props = {}) => { setHoja(null); setPila((p) => [...p, { id, props }]); },
    reemplazar: (id, props = {}) => setPila((p) => [...p.slice(0, -1), { id, props }]),
    volver: () => setPila((p) => p.slice(0, -1)),
    hoja: setHoja,
    irPestana,
  };
  const actual = pila[pila.length - 1];
  const Sub = actual && PANTALLAS[actual.id];
  const Pest = PANTALLA_PESTANA[tab];
  const titulo = actual ? (actual.props.titulo || Sub.t) : PESTANAS[tab] ? PESTANAS[tab].t : 'CLIDEP';
  return (
    <>
      <header className="m-barra">
        {actual ? <button className="m-atras" onClick={ctx.volver} aria-label="Atrás"><Atras tam={22} /></button> : <Marca tam={32} />}
        <div className="m-titulo">
          <h1>{titulo}</h1>
          {!actual && <span>{usuario.sucursal || ROLES[usuario.rol]}{baseActual() === 'prueba' && <em className="m-base-prueba">{DEMO ? 'Demostración' : 'Base de prueba'}</em>}</span>}
        </div>
        {!actual && <button className="m-cuenta" onClick={() => ctx.abrir('cuenta')}>Cuenta</button>}
      </header>
      <Senal abrir={() => ctx.abrir('envios')} />
      <main className="m-cuerpo" key={actual ? actual.id + pila.length : tab}>
        {actual ? <Sub ctx={ctx} {...actual.props} /> : Pest ? <Pest ctx={ctx} /> : <p className="m-vacio">Tu trabajo se hace en el sistema de escritorio; en la App no tienes pestañas.</p>}
      </main>
      {!actual && tabs.length > 1 && (
        <nav className="m-pestanas" aria-label="Secciones">
          {tabs.map((k) => { const { t, Icono } = PESTANAS[k]; return <button key={k} className={k === tab ? 'activa' : ''} aria-current={k === tab ? 'page' : undefined} onClick={() => irPestana(k)}><Icono tam={23} />{t}</button>; })}
        </nav>
      )}
      {hoja && <Hoja cerrar={() => setHoja(null)}>{hoja}</Hoja>}
    </>
  );
}

function Hoja({ children, cerrar }) {
  useEffect(() => { const f = (e) => e.key === 'Escape' && cerrar(); window.addEventListener('keydown', f); return () => window.removeEventListener('keydown', f); }, [cerrar]);
  return <div className="m-hoja-fondo" onClick={cerrar}><div className="m-hoja" role="dialog" aria-modal="true" onClick={(e) => e.stopPropagation()}><button className="m-hoja-cerrar" onClick={cerrar} aria-label="Cerrar"><Cerrar tam={20} /></button>{children}</div></div>;
}

// Aviso de señal: solo aparece si no hay señal o si hay capturas guardadas en el celular.
function Senal({ abrir }) {
  const [, set] = useState(0);
  const toast = useToast();
  useEffect(() => S.escuchar((e) => { set((x) => x + 1); if (e && e.enviado) toast(`${e.enviado.titulo}: ${e.respuesta && e.respuesta.duplicado ? 'ya se había enviado' : 'enviado'}`); }), [toast]);
  useEffect(() => { const f = () => set((x) => x + 1); window.addEventListener('online', f); window.addEventListener('offline', f); return () => { window.removeEventListener('online', f); window.removeEventListener('offline', f); }; }, []);
  const c = S.cola();
  const n = c.length;
  const errores = c.filter((x) => x.estado === 'error').length;
  const sin = S.sinSenal();
  if (!sin && !n) return null;
  const estado = S.simulada() ? 'Sin señal (simulada)' : !navigator.onLine && !DEMO ? 'Sin señal' : servidorInalcanzable() ? 'Sin conexión con el servidor' : 'Enviando';
  const detalle = errores ? `${cuenta(errores, 'captura no se pudo enviar', 'capturas no se pudieron enviar')}. Revísalas.`
    : n ? `${cuenta(n, 'captura guardada', 'capturas guardadas')} en el celular.` : 'Lo que captures se guarda en el celular.';
  return <button type="button" onClick={abrir} className={'m-senal' + (errores ? ' error' : sin ? ' sin' : '')}><Nube tam={17} /><b>{estado}</b><span>{detalle}</span></button>;
}

// ----------------------------------------------------------------- piezas
function espera(d) {
  if (d && d.error) return <div className="m-caja-error"><p className="m-error">{d.error}</p><button className="m-btn" onClick={d.recargar}>Volver a intentar</button></div>;
  return <p className="m-cargando">Cargando…</p>;
}
function Campo({ t, children, nota }) { return <label className="m-campo"><span>{t}</span>{children}{nota && <small>{nota}</small>}</label>; }
function Boton({ texto, hacer, exito, despues, clase = 'prim', children, desactivado }) {
  const [ejecutar, ocupado] = useAccion();
  return <button className={'m-btn ' + clase} disabled={ocupado || desactivado} onClick={async () => { const r = await ejecutar(hacer, exito); if (r !== undefined && despues) despues(r); }}>{children}{ocupado ? 'Guardando…' : texto}</button>;
}
// Una acción que no se deshace (cancelar una cita, descartar una captura) pide un segundo toque.
function Confirmable({ texto, pregunta, si, hacer, exito, despues }) {
  const [abierto, setAbierto] = useState(false);
  if (!abierto) return <button className="m-btn peligro" onClick={() => setAbierto(true)}>{texto}</button>;
  return <div className="m-confirmar"><p>{pregunta}</p><div className="m-dos"><button className="m-btn" onClick={() => setAbierto(false)}>No</button><Boton clase="peligro-lleno" texto={si} hacer={hacer} exito={exito} despues={despues} /></div></div>;
}
const soloDigitos = (t) => String(t || '').replace(/\D/g, '');
const telBonito = (t) => { const d = soloDigitos(t); return d.length === 10 ? `${d.slice(0, 2)} ${d.slice(2, 6)} ${d.slice(6)}` : t || ''; };
const enlaceWa = (t, texto) => { const d = soloDigitos(t); if (d.length < 10) return null; return `https://wa.me/${d.length === 10 ? '52' + d : d}${texto ? '?text=' + encodeURIComponent(texto) : ''}`; };
const nombreCorto = (n) => String(n || '').replace(/^(Lic\.|Dra?\.|Mtra?\.|Ing\.|Nut\.)\s*/i, '').split(/\s+/).slice(0, 2).join(' ');
const mayus = (t) => String(t || '').replace(/^./, (x) => x.toUpperCase());
const horaAhora = () => { const d = new Date(); return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
function useDiferido(v, ms = 300) { const [x, setX] = useState(v); useEffect(() => { const t = setTimeout(() => setX(v), ms); return () => clearTimeout(t); }, [v, ms]); return x; }

function Progreso({ n, de, texto }) {
  return <div className="m-progreso"><span><b>{n}</b> de {de} {texto}</span><i style={{ '--avance': de ? `${Math.round((n / de) * 100)}%` : '0%' }} /></div>;
}
function Contador({ valor, cambiar, etiqueta }) {
  const n = valor === undefined || valor === '' ? null : Number(valor);
  return (
    <div className="m-contador">
      <button type="button" aria-label={`Uno menos de ${etiqueta}`} onClick={() => cambiar(String(Math.max(0, (n ?? 1) - 1)))}><Menos tam={20} /></button>
      <input type="number" min="0" inputMode="numeric" aria-label={`Cantidad de ${etiqueta}`} value={valor ?? ''} onChange={(e) => cambiar(e.target.value)} />
      <button type="button" aria-label={`Uno más de ${etiqueta}`} onClick={() => cambiar(String((n ?? 0) + 1))}><Mas tam={20} /></button>
    </div>
  );
}
// Elegir el día: flechas para el día anterior o siguiente; tocar la fecha abre el calendario.
function Dia({ fecha, setFecha, min }) {
  const hoy = hoyTxt();
  const nombre = { [hoy]: 'Hoy', [sumarDias(hoy, 1)]: 'Mañana', [sumarDias(hoy, -1)]: 'Ayer' }[fecha];
  return (
    <div className="m-dia">
      <button type="button" disabled={!!min && fecha <= min} onClick={() => setFecha(sumarDias(fecha, -1))} aria-label="Día anterior"><Atras tam={20} /></button>
      <label><b>{nombre || mayus(fechaLarga(fecha))}</b>{nombre && <span>{fechaLarga(fecha)}</span>}<input type="date" min={min} value={fecha} onChange={(e) => e.target.value && (!min || e.target.value >= min) && setFecha(e.target.value)} aria-label="Elegir otro día" /></label>
      <button type="button" onClick={() => setFecha(sumarDias(fecha, 1))} aria-label="Día siguiente"><Flecha tam={20} /></button>
    </div>
  );
}

// ================================================================= RECEPCIONISTA · Agenda de citas (usa Recepción)
const ESTADO_CITA = { pendiente: 'Sin confirmar', confirmada: 'Confirmada', cancelada: 'Cancelada', no_asistio: 'No asistió' };
const estadoDe = (c) => (c.id_consulta ? { clase: 'atendida', texto: 'Atendida' } : { clase: c.estado, texto: ESTADO_CITA[c.estado] || c.estado });
const sePuedeCambiar = (c) => !c.id_consulta && ['pendiente', 'confirmada'].includes(c.estado);

function Agenda({ ctx }) {
  const [fecha, setFecha] = useState(hoyTxt());
  const d = useDatos(() => get('/recepcion/citas' + qs({ fecha })), [fecha]);
  const [ahora, setAhora] = useState(horaAhora());
  useEffect(() => { const t = setInterval(() => setAhora(horaAhora()), 60000); return () => clearInterval(t); }, []);
  const citas = d.datos;
  const vivas = citas ? citas.filter((c) => c.estado !== 'cancelada') : [];
  const sinConfirmar = vivas.filter((c) => c.estado === 'pendiente' && !c.id_consulta).length;
  const filas = [];
  if (citas) {
    let linea = fecha === hoyTxt();
    citas.forEach((c) => {
      if (linea && hhmm(c.hora) > ahora) { filas.push(<LineaAhora key="ahora" hora={ahora} />); linea = false; }
      filas.push(<FilaCita key={c.id_cita} c={c} ctx={ctx} recargar={d.recargar} />);
    });
    if (linea && citas.length) filas.push(<LineaAhora key="ahora" hora={ahora} />);
  }
  return (<>
    <Dia fecha={fecha} setFecha={setFecha} />
    {!citas ? espera(d) : !citas.length ? <p className="m-vacio">No hay citas este día.</p> : (<>
      <p className="m-resumen">{cuenta(vivas.length, 'cita', 'citas')}{sinConfirmar ? <>, <mark>{sinConfirmar} sin confirmar</mark></> : ', todas confirmadas'}.</p>
      <div className="m-horario">{filas}</div>
    </>)}
    <div className="m-pie"><button className="m-btn prim" onClick={() => ctx.abrir('agendar', { fecha })}>Agendar cita</button></div>
  </>);
}
function LineaAhora({ hora }) {
  const r = useRef(null);
  useEffect(() => { const e = r.current; const c = e && e.closest('.m-cuerpo'); if (c) c.scrollTop += e.getBoundingClientRect().top - c.getBoundingClientRect().top - c.clientHeight / 3; }, []);
  return <div ref={r} className="m-ahora" role="separator"><span>Ahora, {hora}</span></div>;
}

function FilaCita({ c, ctx, recargar }) {
  const e = estadoDe(c);
  const pendiente = c.estado === 'pendiente' && !c.id_consulta;
  const [ejecutar, ocupado] = useAccion();
  return (
    <div className={'m-cita ' + e.clase}>
      <button className="m-cita-cuerpo" onClick={() => ctx.hoja(<HojaCita c={c} ctx={ctx} recargar={recargar} />)}>
        <time>{hhmm(c.hora)}</time>
        <span className="m-cita-txt"><b>{nombreP(c)}</b><span>Con {nombreCorto(c.nutriologo)}</span><em>{e.texto}</em></span>
      </button>
      <div className="m-cita-acc">
        {soloDigitos(c.telefono).length >= 10 && sePuedeCambiar(c) && <a className="m-ico" href={'tel:' + soloDigitos(c.telefono)} aria-label={'Llamar a ' + nombreP(c)}><Telefono tam={21} /></a>}
        {pendiente && <button className="m-ico confirmar" disabled={ocupado} aria-label={'Confirmar la cita de ' + nombreP(c)} onClick={async () => { const r = await ejecutar(() => post(`/recepcion/citas/${c.id_cita}/estado`, { estado: 'confirmada' }), 'Cita confirmada.'); if (r !== undefined) recargar(); }}><Palomita tam={22} /></button>}
      </div>
    </div>
  );
}

// Lo que se hace con una cita (submenús «Confirmar, cancelar o marcar no asistió» y «Agendar o reagendar»).
function HojaCita({ c, ctx, recargar }) {
  const listo = () => { ctx.hoja(null); recargar(); };
  const cambia = (estado) => () => post(`/recepcion/citas/${c.id_cita}/estado`, { estado });
  const editable = sePuedeCambiar(c);
  const tel = soloDigitos(c.telefono);
  return (<>
    <div className="m-hoja-cab"><time>{hhmm(c.hora)}</time><div><b>{nombreP(c)}</b><span>Con {nombreCorto(c.nutriologo)}, {fechaLarga(c.fecha)}</span></div></div>
    {!editable && <p className="m-nota">{c.id_consulta ? 'Ya se atendió; la cita no se puede cambiar.' : `La cita quedó como «${ESTADO_CITA[c.estado]}».`}</p>}
    <div className="m-hoja-acc">
      {c.estado === 'pendiente' && editable && <Boton texto="Confirmar cita" exito="Cita confirmada." hacer={cambia('confirmada')} despues={listo} />}
      {tel.length >= 10 && <a className="m-btn" href={'tel:' + tel}><Telefono tam={19} />Llamar al {telBonito(tel)}</a>}
      {editable && <button className="m-btn" onClick={() => ctx.abrir('agendar', { cita: c })}>Cambiar día u hora</button>}
      <button className="m-btn" onClick={() => ctx.abrir('ficha', { paciente: c })}>Ver datos del paciente</button>
      {editable && <Boton clase="peligro" texto="No asistió" exito="Marcada como no asistió." hacer={cambia('no_asistio')} despues={listo} />}
      {editable && <Confirmable texto="Cancelar cita" pregunta={`¿Cancelar la cita de ${nombreP(c)}? Se libera el horario.`} si="Sí, cancelar" exito="Cita cancelada." hacer={cambia('cancelada')} despues={listo} />}
    </div>
  </>);
}

function AgendarCita({ ctx, cita, paciente: inicial, fecha: f0 }) {
  const { usuario } = ctx;
  const hoy = hoyTxt();
  const reagendar = !!(cita && sePuedeCambiar(cita));
  const [p, setP] = useState(inicial || null);
  const l = useDatos(() => get('/nucleo/listas'), []);
  const [v, setV] = useState({ fecha: reagendar ? String(cita.fecha).slice(0, 10) : f0 && f0 > hoy ? f0 : hoy, hora: reagendar ? hhmm(cita.hora) : '', id_usuario: reagendar ? String(cita.id_usuario) : '' });
  const ocupadas = useDatos(() => get('/recepcion/citas' + qs({ fecha: v.fecha })), [v.fecha]);
  const nutris = l.datos ? l.datos.nutriologos.filter((n) => n.id_sucursal === usuario.id_sucursal) : [];
  useEffect(() => { if (!v.id_usuario && nutris.length === 1) setV((x) => ({ ...x, id_usuario: String(nutris[0].id_usuario) })); }, [nutris.length]);   // eslint-disable-line react-hooks/exhaustive-deps
  if (!p && !reagendar) return <ElegirPaciente ctx={ctx} elegir={setP} texto="¿A quién le agendas la cita?" />;
  if (!l.datos) return espera(l);
  const s = l.datos.sucursales.find((x) => x.id_sucursal === usuario.id_sucursal);
  const horas = [];
  if (s) { const a = (h) => { const [x, y] = String(h).split(':'); return Number(x) * 60 + Number(y); }; for (let m = a(s.hora_apertura); m + s.duracion_cita_min <= a(s.hora_cierre); m += s.duracion_cita_min) horas.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`); }
  const tomadas = new Set((ocupadas.datos || []).filter((c) => c.estado !== 'cancelada' && String(c.id_usuario) === v.id_usuario && (!cita || c.id_cita !== cita.id_cita)).map((c) => hhmm(c.hora)));
  const pasada = (h) => v.fecha === hoy && h <= horaAhora();
  const quien = reagendar ? cita : p;
  const libres = horas.filter((h) => !pasada(h) && !tomadas.has(h));
  const completo = v.id_usuario && v.hora && v.fecha;
  return (<>
    <div className="m-quien"><div><span>Paciente</span><b>{nombreP(quien)}</b>{quien.folio && <small>{quien.folio}</small>}</div>{!reagendar && !inicial && <button className="m-enlace" onClick={() => setP(null)}>Cambiar</button>}</div>
    {reagendar && <p className="m-nota">Ahora tiene cita el {fechaLarga(cita.fecha)} a las {hhmm(cita.hora)}.</p>}
    <fieldset className="m-opciones"><legend>Con quién</legend>
      {nutris.map((n) => <button type="button" key={n.id_usuario} aria-pressed={v.id_usuario === String(n.id_usuario)} onClick={() => setV({ ...v, id_usuario: String(n.id_usuario), hora: '' })}>{n.nombre_completo}</button>)}
    </fieldset>
    <Dia fecha={v.fecha} min={hoy} setFecha={(f) => setV({ ...v, fecha: f, hora: '' })} />
    {v.id_usuario ? (
      libres.length ? (<>
        <fieldset className="m-horas"><legend>Hora</legend>
          {horas.filter((h) => !pasada(h)).map((h) => <button type="button" key={h} disabled={tomadas.has(h)} aria-pressed={v.hora === h} onClick={() => setV({ ...v, hora: h })}>{h}</button>)}
        </fieldset>
        {tomadas.size > 0 && <p className="m-nota">Las horas tachadas ya están ocupadas.</p>}
      </>) : <p className="m-vacio">No le quedan horas libres este día. Prueba con el día siguiente.</p>
    ) : <p className="m-nota">Elige con quién para ver sus horas libres.</p>}
    <div className="m-pie">
      {reagendar ? <Boton desactivado={!completo} texto="Guardar el cambio" exito="Cita reagendada." hacer={() => put(`/recepcion/citas/${cita.id_cita}`, v)} despues={() => ctx.volver()} />
        : <Boton desactivado={!completo} texto="Agendar cita" exito="Cita agendada; su recordatorio quedó pendiente." hacer={() => post('/recepcion/citas', { ...v, id_paciente: p.id_paciente })} despues={() => ctx.volver()} />}
    </div>
  </>);
}

// ================================================================= RECEPCIONISTA · Pacientes (usa Recepción)
const TIPO = { primera_vez: 'Primera vez', seguimiento: 'En seguimiento', abandono: 'Dejó de venir' };
function ListaPacientes({ texto, elegir }) {
  const t = useDiferido(texto.trim());
  const d = useDatos(() => get('/recepcion/pacientes' + qs({ texto: t })), [t]);
  if (!d.datos) return espera(d);
  if (!d.datos.length) return <p className="m-vacio">{t ? `Nadie coincide con «${t}».` : 'Todavía no hay pacientes.'}</p>;
  return (
    <div className="m-filas">
      {d.datos.map((x) => (
        <button key={x.id_paciente} className="m-paciente" onClick={() => elegir(x)}>
          <b>{nombreP(x)}</b>
          <span className="m-datos"><span>{x.folio}</span><span>{telBonito(x.telefono)}</span></span>
          {x.tipo_paciente && x.tipo_paciente !== 'seguimiento' && <em className={'t-' + x.tipo_paciente}>{TIPO[x.tipo_paciente] || x.tipo_paciente}</em>}
        </button>
      ))}
    </div>
  );
}
function Buscador({ valor, cambiar, auto }) {
  return <label className="m-buscador"><Buscar tam={20} /><input type="search" value={valor} onChange={(e) => cambiar(e.target.value)} placeholder="Nombre, folio o teléfono" aria-label="Buscar paciente por nombre, folio o teléfono" autoFocus={auto} /></label>;
}
function Pacientes({ ctx }) {
  const [t, setT] = useState('');
  return (<>
    <Buscador valor={t} cambiar={setT} />
    <ListaPacientes texto={t} elegir={(x) => ctx.abrir('ficha', { paciente: x })} />
    <div className="m-pie"><button className="m-btn prim" onClick={() => ctx.abrir('alta')}>Dar de alta paciente</button></div>
  </>);
}
function ElegirPaciente({ ctx, elegir, texto }) {
  const [t, setT] = useState('');
  return (<>
    <p className="m-pregunta">{texto}</p>
    <Buscador valor={t} cambiar={setT} auto />
    <ListaPacientes texto={t} elegir={elegir} />
    {ctx.puede('app.pacientes') && <div className="m-pie"><button className="m-btn" onClick={() => ctx.abrir('alta')}>Es paciente nuevo: darlo de alta</button></div>}
  </>);
}
function FichaPaciente({ ctx, paciente }) {
  const d = useDatos(() => get('/recepcion/pacientes/' + paciente.id_paciente), [paciente.id_paciente]);
  const [editar, setEditar] = useState(false);
  const p = d.datos || paciente;
  const tel = soloDigitos(p.telefono);
  return (<>
    <div className="m-ficha-cab"><h2>{nombreP(p)}</h2><p>{p.folio && <span className="m-folio">{p.folio}</span>}{p.tipo_paciente && <em className={'t-' + p.tipo_paciente}>{TIPO[p.tipo_paciente]}</em>}</p></div>
    {editar ? <EditarContacto p={p} listo={() => { setEditar(false); d.recargar(); }} cancelar={() => setEditar(false)} /> : (<>
      <dl className="m-datos-lista">
        <div><dt>Teléfono</dt><dd>{telBonito(p.telefono) || 'Sin teléfono'}</dd></div>
        <div><dt>Correo</dt><dd>{p.correo || 'Sin correo'}</dd></div>
        <div><dt>Próxima cita</dt><dd>{p.proxima_cita ? mayus(fechaLarga(p.proxima_cita)) : 'No tiene'}</dd></div>
        <div><dt>Última cita</dt><dd>{p.ultima_cita ? mayus(fechaLarga(p.ultima_cita)) : 'Todavía ninguna'}</dd></div>
      </dl>
      {tel.length >= 10 && <div className="m-dos"><a className="m-btn" href={'tel:' + tel}><Telefono tam={19} />Llamar</a><a className="m-btn" href={enlaceWa(tel)} target="_blank" rel="noreferrer"><Mensaje tam={19} />WhatsApp</a></div>}
      <button className="m-enlace" onClick={() => setEditar(true)}>Corregir teléfono o correo</button>
      {p.tipo_paciente === 'abandono' && ctx.puede('app.recordatorios_y_recuperacion') && <button className="m-btn" onClick={() => ctx.abrir('intento', { paciente: p })}>Registrar intento de recuperación</button>}
    </>)}
    {!editar && ctx.puede('app.agenda_de_citas') && <div className="m-pie"><button className="m-btn prim" onClick={() => ctx.abrir('agendar', { paciente: p })}>Agendar cita</button></div>}
  </>);
}
function EditarContacto({ p, listo, cancelar }) {
  const [v, setV] = useState({ telefono: p.telefono || '', correo: p.correo || '' });
  return (<div className="m-forma">
    <Campo t="Teléfono (WhatsApp)"><input type="tel" inputMode="tel" value={v.telefono} onChange={(e) => setV({ ...v, telefono: e.target.value })} /></Campo>
    <Campo t="Correo (opcional)"><input type="email" value={v.correo} onChange={(e) => setV({ ...v, correo: e.target.value })} /></Campo>
    <div className="m-dos"><button className="m-btn" onClick={cancelar}>Cancelar</button><Boton texto="Guardar" exito="Contacto modificado." hacer={() => put(`/recepcion/pacientes/${p.id_paciente}`, v)} despues={listo} /></div>
  </div>);
}
function AltaPaciente({ ctx }) {
  const [v, setV] = useState({});
  const c = (k) => ({ value: v[k] || '', onChange: (e) => setV({ ...v, [k]: e.target.value }) });
  return (<div className="m-forma">
    <Campo t="Nombre(s)"><input autoComplete="off" {...c('nombre')} /></Campo>
    <Campo t="Apellido paterno"><input autoComplete="off" {...c('apellido_paterno')} /></Campo>
    <Campo t="Apellido materno (opcional)"><input autoComplete="off" {...c('apellido_materno')} /></Campo>
    <Campo t="Fecha de nacimiento"><input type="date" {...c('fecha_nacimiento')} /></Campo>
    <fieldset className="m-opciones dos"><legend>Sexo</legend>{[['F', 'Femenino'], ['M', 'Masculino']].map(([k, t]) => <button type="button" key={k} aria-pressed={v.sexo === k} onClick={() => setV({ ...v, sexo: k })}>{t}</button>)}</fieldset>
    <Campo t="Teléfono (WhatsApp)"><input type="tel" inputMode="tel" {...c('telefono')} /></Campo>
    <Campo t="Correo (opcional)"><input type="email" {...c('correo')} /></Campo>
    <div className="m-pie"><Boton texto="Dar de alta paciente" exito={(r) => `Paciente dado de alta con el folio ${r.folio}.`} hacer={() => post('/recepcion/pacientes', Object.fromEntries(Object.entries(v).filter(([, x]) => x)))} despues={(r) => ctx.reemplazar('ficha', { paciente: { ...v, id_paciente: r.id_paciente, folio: r.folio } })} /></div>
  </div>);
}

// ================================================================= RECEPCIONISTA · Recordatorios y recuperación (usa Recepción)
function Recordar({ ctx }) {
  const [vista, setVista] = useState('recordatorios');
  const [fecha, setFecha] = useState(sumarDias(hoyTxt(), 1));
  const rec = useDatos(() => get('/recepcion/recordatorios' + qs({ fecha })), [fecha]);
  const ab = useDatos(() => get('/recepcion/abandono'), []);
  const porMandar = rec.datos ? rec.datos.filter((x) => x.estado === 'pendiente').length : null;
  return (<>
    <div className="m-segmento" role="tablist">
      <button role="tab" aria-selected={vista === 'recordatorios'} onClick={() => setVista('recordatorios')}>Recordatorios{porMandar ? <i>{porMandar}</i> : null}</button>
      <button role="tab" aria-selected={vista === 'abandono'} onClick={() => setVista('abandono')}>Dejaron de venir{ab.datos && ab.datos.length ? <i>{ab.datos.length}</i> : null}</button>
    </div>
    {vista === 'recordatorios' ? <Recordatorios ctx={ctx} d={rec} fecha={fecha} setFecha={setFecha} /> : <Recuperar ctx={ctx} d={ab} />}
  </>);
}
function Recordatorios({ ctx, d, fecha, setFecha }) {
  const [abiertos, setAbiertos] = useState({});
  const lista = d.datos;
  const pend = lista ? lista.filter((x) => x.estado === 'pendiente').length : 0;
  return (<>
    <Dia fecha={fecha} setFecha={setFecha} />
    {!lista ? espera(d) : !lista.length ? <p className="m-vacio">No hay citas que recordar ese día.</p> : (<>
      <p className="m-resumen">{pend ? <><mark>{pend} por mandar</mark> de {lista.length}.</> : `Los ${lista.length} recordatorios ya se mandaron.`}</p>
      <div className="m-horario">
        {lista.map((r) => {
          const hecho = r.estado !== 'pendiente';
          const wa = enlaceWa(r.telefono, r.mensaje);
          const abierto = abiertos[r.id_recordatorio];
          return (
            <div key={r.id_recordatorio} className={'m-cita ' + (hecho ? 'mandado' : 'pendiente')}>
              <button className="m-cita-cuerpo" onClick={() => ctx.hoja(<HojaRecordatorio r={r} ctx={ctx} recargar={d.recargar} />)}>
                <time>{hhmm(r.hora)}</time>
                <span className="m-cita-txt"><b>{nombreP(r)}</b><span>{telBonito(r.telefono) || 'Sin teléfono'}</span><em>{hecho ? 'Mandado' : abierto ? '¿Ya lo mandaste?' : wa ? 'Por mandar' : 'Teléfono incompleto'}</em></span>
              </button>
              <div className="m-cita-acc">
                {hecho ? <span className="m-ico hecho" aria-label="Mandado"><Palomita tam={22} /></span>
                  : abierto ? <Boton clase="chico prim" texto="Sí" exito="Recordatorio marcado como enviado." hacer={() => post(`/recepcion/recordatorios/${r.id_recordatorio}/enviado`)} despues={d.recargar} />
                    : wa ? <a className="m-btn chico wa" href={wa} target="_blank" rel="noreferrer" onClick={() => setAbiertos({ ...abiertos, [r.id_recordatorio]: true })}><Mensaje tam={18} />Mandar</a> : null}
              </div>
            </div>
          );
        })}
      </div>
      <p className="m-nota">«Mandar» abre WhatsApp con el mensaje ya escrito; al regresar, confirma que lo mandaste.</p>
    </>)}
  </>);
}
// Submenús «Enviar recordatorio por WhatsApp» y «Confirmar envío», con el mensaje a la vista.
function HojaRecordatorio({ r, ctx, recargar }) {
  const wa = enlaceWa(r.telefono, r.mensaje);
  return (<>
    <div className="m-hoja-cab"><time>{hhmm(r.hora)}</time><div><b>{nombreP(r)}</b><span>Cita con {nombreCorto(r.nutriologo)}, {fechaLarga(r.fecha)}</span></div></div>
    <p className="m-mensaje">{r.mensaje}</p>
    <div className="m-hoja-acc">
      {wa ? <a className="m-btn prim" href={wa} target="_blank" rel="noreferrer"><Mensaje tam={19} />Mandar por WhatsApp</a>
        : <p className="m-error">El paciente no tiene un teléfono de 10 dígitos.</p>}
      {r.estado === 'pendiente' && <Boton clase="" texto="Ya lo mandé" exito="Recordatorio marcado como enviado." hacer={() => post(`/recepcion/recordatorios/${r.id_recordatorio}/enviado`)} despues={() => { ctx.hoja(null); recargar(); }} />}
      {r.id_paciente && <button className="m-btn" onClick={() => ctx.abrir('ficha', { paciente: r })}>{wa ? 'Ver datos del paciente' : 'Corregir su teléfono'}</button>}
    </div>
  </>);
}
const RESULTADO = { agendo_cita: 'agendó cita', no_contesto: 'no contestó', no_le_interesa: 'no le interesa', otro: 'otro' };
function Recuperar({ ctx, d }) {
  const lista = d.datos;
  if (!lista) return espera(d);
  if (!lista.length) return <p className="m-vacio">Nadie ha dejado de venir. Cuando un paciente pase un tiempo sin cita, aparece aquí para llamarle.</p>;
  const sinLlamar = lista.filter((x) => !Number(x.intentos)).length;
  return (<>
    <p className="m-resumen">{cuenta(lista.length, 'paciente', 'pacientes')}{sinLlamar ? <>, <mark>{sinLlamar} sin llamar</mark></> : ''}.</p>
    <div className="m-filas">
      {lista.map((x) => {
        const tel = soloDigitos(x.telefono);
        return (
          <div key={x.id_paciente} className={'m-recuperar' + (Number(x.intentos) ? '' : ' pendiente')}>
            <button className="m-recuperar-txt" onClick={() => ctx.hoja(<HojaRecuperar p={x} ctx={ctx} recargar={d.recargar} />)}>
              <b>{nombreP(x)}</b>
              <span>Última cita el {fechaCorta(x.ultima_cita)}</span>
              <em>{Number(x.intentos) ? `${cuenta(x.intentos, 'intento', 'intentos')}; el último: ${RESULTADO[x.ultimo_resultado] || x.ultimo_resultado}` : 'Nadie le ha llamado'}</em>
            </button>
            {tel.length >= 10 && <a className="m-ico" href={'tel:' + tel} aria-label={'Llamar a ' + nombreP(x)}><Telefono tam={21} /></a>}
          </div>
        );
      })}
    </div>
  </>);
}
function HojaRecuperar({ p, ctx, recargar }) {
  const tel = soloDigitos(p.telefono);
  return (<>
    <div className="m-hoja-cab"><div><b>{nombreP(p)}</b><span>Última cita el {fechaCorta(p.ultima_cita)}{p.folio ? `, folio ${p.folio}` : ''}</span></div></div>
    {tel.length >= 10 && <a className="m-btn" href={'tel:' + tel}><Telefono tam={19} />Llamar al {telBonito(tel)}</a>}
    <FormIntento p={p} listo={(v) => { ctx.hoja(null); recargar(); if (v.resultado === 'agendo_cita' && ctx.puede('app.agenda_de_citas')) ctx.abrir('agendar', { paciente: p }); }} />
  </>);
}
// Submenú «Registrar intento de recuperación».
function FormIntento({ p, listo }) {
  const [v, setV] = useState({ resultado: '', motivo: '' });
  return (<div className="m-forma">
    <fieldset className="m-opciones dos"><legend>¿Cómo fue la llamada?</legend>
      {Object.entries({ no_contesto: 'No contestó', agendo_cita: 'Agendó cita', no_le_interesa: 'No le interesa', otro: 'Otro' }).map(([k, t]) => <button type="button" key={k} aria-pressed={v.resultado === k} onClick={() => setV({ ...v, resultado: k })}>{t}</button>)}
    </fieldset>
    {(v.resultado === 'otro' || v.resultado === 'no_le_interesa') && <Campo t={v.resultado === 'otro' ? 'Qué pasó' : 'Motivo (opcional)'}><textarea value={v.motivo} onChange={(e) => setV({ ...v, motivo: e.target.value })} /></Campo>}
    <Boton texto={v.resultado === 'agendo_cita' ? 'Guardar y agendar la cita' : 'Guardar intento'} exito="Intento registrado." hacer={() => post(`/recepcion/pacientes/${p.id_paciente}/intentos`, v)} despues={() => listo(v)} />
  </div>);
}
function Intento({ ctx, paciente }) {
  return (<>
    <div className="m-quien"><div><span>Paciente</span><b>{nombreP(paciente)}</b>{paciente.folio && <small>{paciente.folio}</small>}</div></div>
    <FormIntento p={paciente} listo={(v) => (v.resultado === 'agendo_cita' && ctx.puede('app.agenda_de_citas') ? ctx.reemplazar('agendar', { paciente }) : ctx.volver())} />
  </>);
}

// ================================================================= NUTRIÓLOGO · Recepción de mercancía (usa Inventario)
const BORRADOR_R = 'clidep_movil_borrador_recepcion';
const BORRADOR_C = 'clidep_movil_borrador_conteo';
function useBorrador(clave, inicial) {
  // Acepta una función (actual) => nuevo, para que una foto que termina de procesarse después no borre lo que se escribió mientras.
  const [b, setB] = useState(() => { try { return JSON.parse(localStorage.getItem(clave)) || inicial; } catch (_) { return inicial; } });
  const ref = useRef(b);
  const guardar = (n) => {
    const v = typeof n === 'function' ? n(ref.current) : n;
    ref.current = v; setB(v);
    try { v ? localStorage.setItem(clave, JSON.stringify(v)) : localStorage.removeItem(clave); } catch (_) { /* */ }
  };
  return [b, guardar];
}
const hay = (x) => x !== undefined && x !== null && x !== '';
function Pie({ errores = [], avisos = [], children }) {
  return (
    <div className="m-pie">
      {errores.map((t) => <p key={t} className="m-pie-error">{t}</p>)}
      {avisos.map((t) => <p key={t} className="m-pie-aviso">{t}</p>)}
      {children}
    </div>
  );
}
function Aviso({ tipo = 'ambar', titulo, children }) { return <div className={'m-aviso-caja ' + tipo}>{titulo && <b>{titulo}</b>}{children}</div>; }

function useEsperado() { return useDatos(() => get('/inventario/esperado'), []); }
const ahoraLocal = () => { const d = new Date(); const p = (n) => String(n).padStart(2, '0'); return `${hoyTxt()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`; };
function nuevoBorradorR(esperado) { return { uuid_cliente: uuid(), id_solicitud: esperado.solicitud.id_solicitud, fecha_hora: ahoraLocal(), renglones: {}, evidencias: [] }; }

function Entrega({ ctx }) {
  const esp = useEsperado();
  const rec = useDatos(() => get('/inventario/recepciones'), []);
  const [, re] = useState(0);
  useEffect(() => S.escuchar(() => re((x) => x + 1)), []);
  const devueltas = (rec.datos || []).filter((x) => x.estado === 'devuelta');
  const x = esp.datos;
  return (<>
    {devueltas.map((dv) => (
      <Aviso key={dv.id_recepcion} tipo="rojo" titulo={`Te devolvieron la entrega del ${fechaCorta(dv.fecha_hora)}`}>
        <p>Motivo: {dv.motivo_devolucion}</p>
        <button className="m-btn" onClick={() => ctx.abrir('corregir_recepcion', { recepcion: dv })}>Corregir la entrega</button>
      </Aviso>
    ))}
    {!x ? espera(esp)
      : !x.solicitud ? (<>
        <p className="m-vacio">No hay mercancía en camino. Cuando la coordinadora autorice tu solicitud, aquí aparece lo que debe llegar.</p>
        <button className="m-enlace" onClick={() => ctx.abrir('mis_recepciones')}>Ver entregas anteriores</button>
      </>)
        : S.pendiente('recepcion:' + x.solicitud.id_solicitud) ? (<>
          <Aviso titulo="Entrega guardada en el celular"><p>Ya la capturaste. Se enviará sola a la coordinadora en cuanto haya señal.</p></Aviso>
          <button className="m-enlace" onClick={() => ctx.abrir('mis_recepciones')}>Ver entregas anteriores</button>
        </>)
          : <Remision ctx={ctx} x={x} />}
  </>);
}

// La entrega se revisa como una remisión: producto por producto, con las fotos de la caja arriba.
// Junta los submenús «Consultar cantidad esperada», «Capturar productos y cantidades», «Capturar lote y caducidad»
// y «Tomar evidencia fotográfica»; el envío pasa por «Envío y sincronización».
function Remision({ ctx, x }) {
  const toast = useToast();
  const [b, setB] = useBorrador(BORRADOR_R, null);
  const bb = b && b.id_solicitud === x.solicitud.id_solicitud ? b : nuevoBorradorR(x);
  const ren = (r) => bb.renglones[r.id_producto] || {};
  const base = (cur) => (cur && cur.id_solicitud === x.solicitud.id_solicitud ? cur : bb);
  const cambia = (id, k, v) => setB((cur) => { const o = base(cur); return { ...o, renglones: { ...o.renglones, [id]: { ...(o.renglones[id] || {}), [k]: v } } }; });
  const revisados = x.renglones.filter((r) => hay(ren(r).cantidad_recibida)).length;
  const todoCompleto = () => setB({ ...bb, renglones: Object.fromEntries(x.renglones.map((r) => [r.id_producto, { ...ren(r), cantidad_recibida: hay(ren(r).cantidad_recibida) ? ren(r).cantidad_recibida : String(r.cantidad_esperada) }])) });
  // revisión antes de enviar
  const sinLote = x.renglones.filter((r) => r.tipo_producto === 'medicamento' && Number(ren(r).cantidad_recibida) > 0 && (!ren(r).lote_codigo || !ren(r).fecha_caducidad));
  const faltan = x.renglones.length - revisados;
  const errores = [
    ...(sinLote.length ? [`Falta lote o caducidad de ${sinLote.map((r) => r.nombre).join(', ')}.`] : []),
    ...(!bb.evidencias.length ? ['Falta al menos una foto de la caja.'] : []),
  ];
  const avisos = faltan ? [`${cuenta(faltan, 'producto sin revisar se enviará', 'productos sin revisar se enviarán')} como «no llegó».`] : [];
  async function enviar() {
    const u = bb.uuid_cliente || uuid();
    try { await S.encolar({ uuid_cliente: u, ruta: '/inventario/recepciones', titulo: 'Recepción de mercancía', clave: 'recepcion:' + x.solicitud.id_solicitud, cuerpo: { uuid_cliente: u, id_solicitud: x.solicitud.id_solicitud, fecha_hora: bb.fecha_hora, renglones: x.renglones.map((r) => ({ id_producto: r.id_producto, ...ren(r), cantidad_recibida: hay(ren(r).cantidad_recibida) ? ren(r).cantidad_recibida : 0 })), evidencias: bb.evidencias } }); } catch (e) { toast(e.message, 'error'); return; }
    const p = S.pendiente('recepcion:' + x.solicitud.id_solicitud);
    toast(p ? (p.estado === 'error' ? 'No se pudo enviar: ' + p.error : 'Sin señal: la entrega quedó guardada en el celular y se enviará sola.') : 'Entrega enviada a la coordinadora.', p && p.estado === 'error' ? 'error' : 'bien');
    setB(null);
  }
  return (<>
    <div className="m-remision-cab">
      <h2>Solicitud #{x.solicitud.id_solicitud}</h2>
      <p>{x.solicitud.fecha_confirmacion ? `La coordinadora la autorizó el ${fechaCorta(x.solicitud.fecha_confirmacion)}. ` : ''}Abre la caja y revisa producto por producto.</p>
      <Progreso n={revisados} de={x.renglones.length} texto="revisados" />
    </div>
    <TiraFotos fotos={bb.evidencias} poner={(f) => setB((cur) => { const o = base(cur); return { ...o, evidencias: f(o.evidencias) }; })} texto="Toma fotos de la caja y de las etiquetas con lote y caducidad." />
    {faltan > 0 && <button className="m-btn" onClick={todoCompleto}><Palomita tam={19} />Lo que falta llegó completo</button>}
    <ul className="m-productos">
      {x.renglones.map((r) => {
        const v = ren(r);
        const n = Number(v.cantidad_recibida);
        const esp = Number(r.cantidad_esperada);
        const estado = !hay(v.cantidad_recibida) ? 'falta' : n === esp ? 'completo' : 'diferente';
        const unidad = UNIDAD[r.unidad_base] || r.unidad_base;
        return (
          <li key={r.id_producto} className={'m-producto ' + estado}>
            <button type="button" className="m-check" aria-pressed={estado === 'completo'} aria-label={`Llegaron los ${esp} ${unidad} de ${r.nombre}`} onClick={() => cambia(r.id_producto, 'cantidad_recibida', String(esp))}><Palomita tam={20} /></button>
            <b>{r.nombre}</b>
            <span className="m-producto-estado">{estado === 'falta' ? `Esperado: ${esp} ${unidad}` : estado === 'completo' ? `Llegaron los ${esp} ${unidad}` : `Llegaron ${n} de ${esp} ${unidad}`}</span>
            <Contador valor={v.cantidad_recibida} etiqueta={r.nombre} cambiar={(c) => cambia(r.id_producto, 'cantidad_recibida', c)} />
            {r.tipo_producto === 'medicamento' && n > 0 && (
              <div className="m-lote">
                <Campo t="Lote"><input value={v.lote_codigo || ''} autoCapitalize="characters" onChange={(e) => cambia(r.id_producto, 'lote_codigo', e.target.value)} /></Campo>
                <Campo t="Caducidad"><input type="date" value={v.fecha_caducidad || ''} onChange={(e) => cambia(r.id_producto, 'fecha_caducidad', e.target.value)} /></Campo>
              </div>
            )}
          </li>
        );
      })}
    </ul>
    <button className="m-enlace" onClick={() => ctx.abrir('mis_recepciones')}>Ver entregas anteriores</button>
    <Pie errores={errores} avisos={avisos}><button className="m-btn prim" disabled={errores.length > 0} onClick={enviar}>Enviar entrega</button></Pie>
  </>);
}
function Foto({ f, alt, className }) { const src = useFoto(f); return src ? <img className={className} src={src} alt={alt} /> : <span className={className} />; }
function TomarFoto({ children, className, listo }) {
  const toast = useToast();
  return <label className={className}>{children}<input type="file" accept="image/*" capture="environment" hidden onChange={async (e) => { const f = e.target.files[0]; e.target.value = ''; if (!f) return; try { listo(await S.reducir(f)); } catch (x) { toast(x.message, 'error'); } }} /></label>;
}
function TiraFotos({ fotos, poner, texto }) {
  return (
    <div className="m-tira-caja">
      <div className="m-tira">
        <TomarFoto className="m-tomar" listo={(ref) => poner((fs) => [...fs, ref])}><Camara tam={24} />Tomar foto</TomarFoto>
        {fotos.map((f, i) => <figure key={f.slice(0, 60) + i}><Foto f={f} alt={`Foto ${i + 1} de la entrega`} /><button onClick={() => poner((fs) => fs.filter((_, j) => j !== i))} aria-label={`Quitar la foto ${i + 1}`}><Cerrar tam={16} /></button></figure>)}
      </div>
      <small>{fotos.length ? cuenta(fotos.length, 'foto tomada.', 'fotos tomadas.') : texto}</small>
    </div>
  );
}
function MisRecepciones({ ctx }) {
  const d = useDatos(() => get('/inventario/recepciones'), []);
  return (<>
    <Pendientes tipo="recepciones" />
    {!d.datos ? espera(d) : !d.datos.length ? <p className="m-vacio">Todavía no has recibido ninguna entrega.</p> : (
      <div className="m-filas">
        {d.datos.map((x) => (
          <button key={x.id_recepcion} className={'m-historial e-' + x.estado} onClick={x.estado === 'devuelta' ? () => ctx.abrir('corregir_recepcion', { recepcion: x }) : undefined}>
            <b>{mayus(fechaLarga(x.fecha_hora))}</b>
            <em>{{ capturada: 'En revisión con la coordinadora', devuelta: 'Devuelta: tócala para corregirla', validada: 'Validada' }[x.estado]}</em>
            <span>{Number(x.diferencias) ? cuenta(x.diferencias, 'diferencia', 'diferencias') : 'Sin diferencias'}, {cuenta(x.fotos, 'foto', 'fotos')}{x.motivo_devolucion ? `. Motivo: ${x.motivo_devolucion}` : ''}</span>
          </button>
        ))}
      </div>
    )}
  </>);
}
function Pendientes({ tipo }) {
  const [, set] = useState(0);
  useEffect(() => S.escuchar(() => set((x) => x + 1)), []);
  return S.cola().filter((x) => x.ruta.includes(tipo)).map((x) => <Aviso key={x.uuid_cliente} tipo={x.error ? 'rojo' : 'ambar'} titulo={x.titulo}><p>{x.error ? 'No se pudo enviar: ' + x.error : 'Guardado en el celular; se enviará al haber señal.'}</p></Aviso>);
}
// Submenú «Corregir y reenviar recepción»: cantidades, lote y caducidad, y las fotos (quitar las que no sirvieron, tomar otras).
function CorregirRecepcion({ ctx, recepcion: r }) {
  const det = useDatos(() => get('/inventario/recepciones/' + r.id_recepcion), [r.id_recepcion]);
  const [ren, setRen] = useState({});
  const [nuevas, setNuevas] = useState([]);    // fotos tomadas ahora (referencias del celular)
  const [quitar, setQuitar] = useState([]);    // fotos ya enviadas que se quitan (id_evidencia)
  const toast = useToast();
  if (!det.datos) return espera(det);
  const valor = (dd, k) => (ren[dd.id_producto] && ren[dd.id_producto][k] !== undefined ? ren[dd.id_producto][k] : k === 'cantidad_recibida' ? dd.cantidad_recibida : k === 'lote_codigo' ? dd.lote || '' : dd.fecha_caducidad ? String(dd.fecha_caducidad).slice(0, 10) : '');
  const cambia = (id, k, v) => setRen({ ...ren, [id]: { ...(ren[id] || {}), [k]: v } });
  const enviadas = (det.datos.evidencias || []).filter((e) => !quitar.includes(e.id_evidencia));
  const total = enviadas.length + nuevas.length;
  return (<>
    <Aviso tipo="rojo" titulo="Motivo de la devolución"><p>{r.motivo_devolucion}</p></Aviso>
    <div className="m-tira-caja">
      <div className="m-tira">
        <TomarFoto className="m-tomar" listo={(ref) => setNuevas((fs) => [...fs, ref])}><Camara tam={24} />Tomar foto</TomarFoto>
        {nuevas.map((f, i) => <figure key={f.slice(0, 60) + i} className="nueva"><Foto f={f} alt={`Foto nueva ${i + 1}`} /><button onClick={() => setNuevas((fs) => fs.filter((_, j) => j !== i))} aria-label={`Quitar la foto nueva ${i + 1}`}><Cerrar tam={16} /></button></figure>)}
        {enviadas.map((e, i) => <figure key={e.id_evidencia}><Foto f={e.url_archivo} alt={`Foto enviada ${i + 1}`} /><button onClick={() => setQuitar((q) => [...q, e.id_evidencia])} aria-label={`Quitar la foto enviada ${i + 1}`}><Cerrar tam={16} /></button></figure>)}
      </div>
      <small>{quitar.length || nuevas.length ? `${total === 1 ? 'Se queda 1 foto' : `Se quedan ${total} fotos`}${quitar.length ? `; quitaste ${quitar.length}` : ''}.` : 'Quita las fotos que no sirvieron y toma otras.'}{quitar.length > 0 && <> <button className="m-enlace en-linea" onClick={() => setQuitar([])}>Recuperar las quitadas</button></>}</small>
    </div>
    <ul className="m-productos">
      {det.datos.detalle.map((dd) => (
        <li key={dd.renglon} className="m-producto corregir">
          <b>{dd.producto}</b>
          <span className="m-producto-estado">Esperado: {dd.cantidad_esperada}</span>
          <Contador valor={valor(dd, 'cantidad_recibida')} etiqueta={dd.producto} cambiar={(c) => cambia(dd.id_producto, 'cantidad_recibida', c)} />
          {(dd.tipo_producto === 'medicamento' || valor(dd, 'lote_codigo')) && <div className="m-lote">
            <Campo t="Lote"><input value={valor(dd, 'lote_codigo')} onChange={(e) => cambia(dd.id_producto, 'lote_codigo', e.target.value)} /></Campo>
            <Campo t="Caducidad"><input type="date" value={valor(dd, 'fecha_caducidad')} onChange={(e) => cambia(dd.id_producto, 'fecha_caducidad', e.target.value)} /></Campo>
          </div>}
        </li>
      ))}
    </ul>
    <Pie errores={total ? [] : ['Deja al menos una foto de la entrega.']}><button className="m-btn prim" disabled={!total} onClick={async () => {
      try { await S.encolar({ uuid_cliente: uuid(), metodo: 'PUT', ruta: '/inventario/recepciones/' + r.id_recepcion, titulo: 'Corrección de recepción', cuerpo: { renglones: det.datos.detalle.map((dd) => ({ id_producto: dd.id_producto, cantidad_recibida: valor(dd, 'cantidad_recibida'), lote_codigo: valor(dd, 'lote_codigo') || null, fecha_caducidad: valor(dd, 'fecha_caducidad') || null, observaciones: dd.observaciones })), evidencias: nuevas, quitar_evidencias: quitar } }); } catch (e) { toast(e.message, 'error'); return; }
      toast(S.sinSenal() ? 'Sin señal: la corrección quedó guardada y se enviará sola.' : 'Corrección enviada a la coordinadora.'); ctx.volver();
    }}>Corregir y reenviar</button></Pie>
  </>);
}

// ================================================================= NUTRIÓLOGO · Conteo semanal y solicitud (usa Inventario)
function usePlantilla() { return useDatos(() => get('/inventario/conteos/plantilla'), []); }
function nuevoBorradorC() { return { uuid_cliente: uuid(), fecha_cierre: hoyTxt(), renglones: {}, solicitud: {} }; }
const contado = (bb, p) => bb.renglones[p.id_producto] && hay(bb.renglones[p.id_producto].stock_fisico);

function Conteo({ ctx }) {
  const pl = usePlantilla();
  const con = useDatos(() => get('/inventario/conteos'), []);
  const [b] = useBorrador(BORRADOR_C, null);
  const [, re] = useState(0);
  useEffect(() => S.escuchar(() => re((x) => x + 1)), []);
  const devueltos = (con.datos || []).filter((x) => x.estado === 'devuelto');
  const enCola = S.cola().some((x) => x.ruta === '/inventario/conteos' && x.metodo !== 'PUT');
  const deHoy = !b && (con.datos || []).find((x) => String(x.fecha_cierre).slice(0, 10) === hoyTxt());
  const avisos = devueltos.map((dv) => (
    <Aviso key={dv.id_conteo} tipo="rojo" titulo={`Te devolvieron el conteo del ${fechaCorta(dv.fecha_cierre)}`}>
      <p>Motivo: {dv.motivo_devolucion}</p>
      <button className="m-btn" onClick={() => ctx.abrir('corregir_conteo', { conteo: dv })}>Corregir el conteo</button>
    </Aviso>
  ));
  const historial = <button className="m-enlace" onClick={() => ctx.abrir('mis_conteos')}>Ver conteos y solicitudes anteriores</button>;
  if (enCola) return <>{avisos}<Aviso titulo="Conteo guardado en el celular"><p>Ya lo capturaste. Se enviará solo a la coordinadora en cuanto haya señal.</p></Aviso>{historial}</>;
  if (deHoy) return <>{avisos}<Aviso tipo="verde" titulo="Conteo de hoy enviado"><p>{Number(deHoy.diferencias) ? `Tuvo ${cuenta(deHoy.diferencias, 'diferencia', 'diferencias')}.` : 'Cuadró completo.'} Si te equivocaste, la coordinadora te lo puede devolver para corregirlo.</p></Aviso>{historial}</>;
  if (!pl.datos) return <>{avisos}{espera(pl)}</>;
  return <>{avisos}<HojaConteo ctx={ctx} plantilla={pl.datos} historial={historial} /></>;
}
// Submenús «Registrar conteo físico» y «Tomar foto de cada producto», en la misma fila de cada producto.
function HojaConteo({ ctx, plantilla, historial }) {
  const [b, setB] = useBorrador(BORRADOR_C, null);
  const bb = b || nuevoBorradorC();
  const cambia = (id, k, v) => setB((cur) => { const o = cur || bb; return { ...o, renglones: { ...o.renglones, [id]: { ...(o.renglones[id] || {}), [k]: v } } }; });
  const n = plantilla.filter((p) => contado(bb, p)).length;
  return (<>
    <div className="m-remision-cab">
      <h2>Conteo del {fechaLarga(bb.fecha_cierre)}</h2>
      <p>Cuenta lo que hay en el anaquel y toma una foto de cada producto donde se vean las piezas.</p>
      <Progreso n={n} de={plantilla.length} texto="contados" />
    </div>
    <ul className="m-productos">
      {plantilla.map((p) => {
        const r = bb.renglones[p.id_producto] || {};
        const listo = contado(bb, p);
        return (
          <li key={p.id_producto} className={'m-producto conteo ' + (listo ? (r.foto ? 'completo' : 'sin-foto') : 'falta')}>
            <TomarFoto className="m-foto-producto" listo={(ref) => cambia(p.id_producto, 'foto', ref)}>{r.foto ? <Foto f={r.foto} alt={`Foto de ${p.nombre}`} /> : <Camara tam={22} />}<span className="m-oculto">{r.foto ? 'Cambiar la foto' : 'Tomar foto'} de {p.nombre}</span></TomarFoto>
            <b>{p.nombre}</b>
            <span className="m-producto-estado">{!listo ? `En ${UNIDAD[p.unidad_base] || p.unidad_base}` : r.foto ? `${r.stock_fisico} ${UNIDAD[p.unidad_base] || ''}, con foto` : `${r.stock_fisico} ${UNIDAD[p.unidad_base] || ''}, falta la foto`}</span>
            <Contador valor={r.stock_fisico} etiqueta={p.nombre} cambiar={(c) => cambia(p.id_producto, 'stock_fisico', c)} />
          </li>
        );
      })}
    </ul>
    {historial}
    <Pie avisos={n && n < plantilla.length ? [`Faltan ${plantilla.length - n} por contar; solo se envían los contados.`] : []}>
      <button className="m-btn prim" disabled={!n} onClick={() => ctx.abrir('pedir')}>Siguiente: pedir mercancía</button>
    </Pie>
  </>);
}
// Submenú «Armar solicitud de mercancía»; el envío junta el conteo y la solicitud.
function PedirMercancia({ ctx }) {
  const toast = useToast();
  const pl = usePlantilla();
  const [b, setB] = useBorrador(BORRADOR_C, null);
  if (!pl.datos) return espera(pl);
  const plantilla = pl.datos;
  const bb = b || nuevoBorradorC();
  const sugerida = (p) => { const f = (bb.renglones[p.id_producto] || {}).stock_fisico; return !hay(f) ? null : Math.max(0, Number(p.stock_oficial) - Number(f)); };
  const usarSugeridas = () => setB({ ...bb, solicitud: Object.fromEntries(plantilla.map((p) => [p.id_producto, sugerida(p) ? String(sugerida(p)) : (bb.solicitud[p.id_producto] ?? '')])) });
  const contados = plantilla.filter((p) => contado(bb, p)).length;
  const sinFoto = plantilla.filter((p) => contado(bb, p) && !bb.renglones[p.id_producto].foto).length;
  const pide = Object.values(bb.solicitud).some((c) => Number(c) > 0);
  const errores = contados ? [] : ['Primero cuenta al menos un producto.'];
  const avisos = sinFoto ? [`${cuenta(sinFoto, 'producto contado no tiene', 'productos contados no tienen')} foto; con la foto la coordinadora aprueba las diferencias.`] : [];
  async function enviar() {
    try { await S.encolar({ uuid_cliente: bb.uuid_cliente, ruta: '/inventario/conteos', titulo: 'Conteo semanal y solicitud', clave: 'conteo:' + bb.uuid_cliente,
      cuerpo: { uuid_cliente: bb.uuid_cliente, fecha_cierre: bb.fecha_cierre, renglones: plantilla.filter((p) => contado(bb, p)).map((p) => ({ id_producto: p.id_producto, stock_fisico: bb.renglones[p.id_producto].stock_fisico, foto: bb.renglones[p.id_producto].foto || null })),
        solicitud: Object.entries(bb.solicitud).filter(([, c]) => Number(c) > 0).map(([id, c]) => ({ id_producto: Number(id), cantidad: c })) } }); } catch (e) { toast(e.message, 'error'); return; }
    const p = S.pendiente('conteo:' + bb.uuid_cliente);
    toast(p ? (p.estado === 'error' ? 'No se pudo enviar: ' + p.error : 'Sin señal: el conteo quedó guardado en el celular y se enviará solo.') : `Conteo${pide ? ' y solicitud' : ''} enviados a la coordinadora.`, p && p.estado === 'error' ? 'error' : 'bien');
    setB(null);
    ctx.volver();
  }
  return (<>
    <p className="m-pregunta">¿Qué necesitas que te manden?</p>
    <p className="m-nota">Lo sugerido es lo que falta para llegar al stock de la sucursal, según lo que contaste. Puedes cambiarlo o dejarlo en blanco.</p>
    <button className="m-btn" onClick={usarSugeridas}>Pedir lo sugerido</button>
    <ul className="m-productos">
      {plantilla.map((p) => {
        const s = sugerida(p);
        const f = (bb.renglones[p.id_producto] || {}).stock_fisico;
        return (
          <li key={p.id_producto} className={'m-producto pedir' + (Number(bb.solicitud[p.id_producto]) > 0 ? ' pedido' : '')}>
            <b>{p.nombre}</b>
            <span className="m-producto-estado">{hay(f) ? `Contaste ${f}. Sugerido: ${s}` : 'No lo contaste'}</span>
            <Contador valor={bb.solicitud[p.id_producto]} etiqueta={p.nombre} cambiar={(c) => setB({ ...bb, solicitud: { ...bb.solicitud, [p.id_producto]: c } })} />
          </li>
        );
      })}
    </ul>
    <Pie errores={errores} avisos={avisos}><button className="m-btn prim" disabled={!contados} onClick={enviar}>Enviar conteo{pide ? ' y solicitud' : ''} ({contados} de {plantilla.length})</button></Pie>
  </>);
}
function MisConteos({ ctx }) {
  const c = useDatos(() => get('/inventario/conteos'), []);
  const s = useDatos(() => get('/inventario/solicitudes'), []);
  const ESTADO_S = { enviada: 'Enviada: puedes cambiarla mientras no la confirmen', cancelada: 'Cancelada', confirmada: 'Confirmada por la coordinadora', surtida: 'Surtida' };
  return (<>
    <Pendientes tipo="conteos" />
    <h2 className="m-h2">Solicitudes de mercancía</h2>
    {!s.datos ? espera(s) : !s.datos.length ? <p className="m-vacio">Todavía no has pedido mercancía.</p> : (
      <div className="m-filas">{s.datos.map((x) => (
        <button key={x.id_solicitud} className={'m-historial e-' + x.estado} onClick={x.estado === 'enviada' ? () => ctx.abrir('modificar_solicitud', { solicitud: x }) : undefined}>
          <b>{mayus(fechaLarga(x.fecha_hora))}</b><em>{ESTADO_S[x.estado] || x.estado}</em><span>{cuenta(x.productos, 'producto', 'productos')}, {cuenta(x.piezas, 'pieza', 'piezas')}</span>
        </button>
      ))}</div>
    )}
    <h2 className="m-h2">Conteos</h2>
    {!c.datos ? espera(c) : !c.datos.length ? <p className="m-vacio">Todavía no has enviado ningún conteo.</p> : (
      <div className="m-filas">{c.datos.map((x) => (
        <button key={x.id_conteo} className={'m-historial e-' + x.estado} onClick={x.estado === 'devuelto' ? () => ctx.abrir('corregir_conteo', { conteo: x }) : undefined}>
          <b>{mayus(fechaLarga(x.fecha_cierre))}</b><em>{{ devuelto: 'Devuelto: tócalo para corregirlo', abierto: 'En revisión', cerrado: 'Revisado' }[x.estado] || x.estado}</em><span>{Number(x.diferencias) ? cuenta(x.diferencias, 'diferencia', 'diferencias') : 'Cuadró completo'}{x.motivo_devolucion ? `. Motivo: ${x.motivo_devolucion}` : ''}</span>
        </button>
      ))}</div>
    )}
  </>);
}
// Submenú «Modificar o cancelar solicitud».
function ModificarSolicitud({ ctx, solicitud: s }) {
  const det = useDatos(() => get('/inventario/solicitudes/' + s.id_solicitud), [s.id_solicitud]);
  const [c, setC] = useState({});
  if (!det.datos) return espera(det);
  const val = (x) => (c[x.id_producto] !== undefined ? c[x.id_producto] : x.cantidad_solicitada);
  return (<>
    <p className="m-nota">Puedes cambiarla mientras la coordinadora no la confirme.</p>
    <ul className="m-productos">{det.datos.detalle.map((x) => <li key={x.id_producto} className="m-producto pedir"><b>{x.producto}</b><span className="m-producto-estado">Pediste {x.cantidad_solicitada}</span><Contador valor={val(x)} etiqueta={x.producto} cambiar={(v) => setC({ ...c, [x.id_producto]: v })} /></li>)}</ul>
    <Confirmable texto="Cancelar la solicitud" pregunta="¿Cancelar toda la solicitud? La coordinadora ya no la verá." si="Sí, cancelarla" exito="Solicitud cancelada." hacer={() => post(`/inventario/solicitudes/${s.id_solicitud}/cancelar`)} despues={ctx.volver} />
    <Pie><Boton texto="Guardar cambios" exito="Solicitud modificada." hacer={() => put('/inventario/solicitudes/' + s.id_solicitud, { renglones: det.datos.detalle.map((x) => ({ id_producto: x.id_producto, cantidad: val(x) })) })} despues={ctx.volver} /></Pie>
  </>);
}
// Submenú «Corregir y reenviar conteo»: cantidad y, si hace falta, otra foto del producto.
function CorregirConteo({ ctx, conteo: ct }) {
  const det = useDatos(() => get('/inventario/conteos/' + ct.id_conteo), [ct.id_conteo]);
  const [c, setC] = useState({});
  const [fotos, setFotos] = useState({});    // id_producto → foto nueva (referencia del celular)
  const toast = useToast();
  if (!det.datos) return espera(det);
  const val = (x) => (c[x.id_producto] !== undefined ? c[x.id_producto] : x.stock_fisico);
  return (<>
    <Aviso tipo="rojo" titulo="Motivo de la devolución"><p>{ct.motivo_devolucion}</p></Aviso>
    <p className="m-nota">Toca la foto de un producto para tomarla otra vez.</p>
    <ul className="m-productos">{det.datos.detalle.map((x) => {
      const nueva = fotos[x.id_producto];
      const f = nueva || x.foto;
      return (
        <li key={x.id_producto} className={'m-producto conteo ' + (nueva ? 'completo' : '')}>
          <TomarFoto className="m-foto-producto" listo={(ref) => setFotos((fs) => ({ ...fs, [x.id_producto]: ref }))}>{f ? <Foto f={f} alt={`Foto de ${x.producto}`} /> : <Camara tam={22} />}<span className="m-oculto">{f ? 'Tomar otra foto' : 'Tomar foto'} de {x.producto}</span></TomarFoto>
          <b>{x.producto}</b>
          <span className="m-producto-estado">{nueva ? `Contaste ${x.stock_fisico}, foto nueva` : `Contaste ${x.stock_fisico}`}</span>
          <Contador valor={val(x)} etiqueta={x.producto} cambiar={(v) => setC({ ...c, [x.id_producto]: v })} />
        </li>
      );
    })}</ul>
    <Pie><button className="m-btn prim" onClick={async () => { try { await S.encolar({ uuid_cliente: uuid(), metodo: 'PUT', ruta: '/inventario/conteos/' + ct.id_conteo, titulo: 'Corrección de conteo', cuerpo: { renglones: det.datos.detalle.map((x) => ({ id_producto: x.id_producto, stock_fisico: val(x), ...(fotos[x.id_producto] ? { foto: fotos[x.id_producto] } : {}) })) } }); } catch (e) { toast(e.message, 'error'); return; } toast(S.sinSenal() ? 'Sin señal: la corrección quedó guardada y se enviará sola.' : 'Corrección enviada a la coordinadora.'); ctx.volver(); }}>Corregir y reenviar</button></Pie>
  </>);
}

// ================================================================= TODOS LOS ROLES y EN SEGUNDO PLANO
// «Cuenta»: Inicio de sesión (sesión iniciada, cerrar sesión) y la entrada a Envío y sincronización.
function Cuenta({ ctx }) {
  const { usuario } = ctx;
  const n = S.cola().length;
  return (<>
    <dl className="m-datos-lista">
      <div><dt>Sesión iniciada como</dt><dd>{usuario.nombre}</dd></div>
      <div><dt>Puesto</dt><dd>{ROLES[usuario.rol]}</dd></div>
      {usuario.sucursal && <div><dt>Sucursal</dt><dd>{usuario.sucursal}</dd></div>}
      <div><dt>Datos</dt><dd>{DEMO ? 'Demostración guardada en este celular' : baseActual() === 'prueba' ? 'Base de prueba (para practicar)' : 'Base de la clínica'}</dd></div>
      {esApk() && !DEMO && <div><dt>Servidor</dt><dd>{servidorActual().replace(/^https?:\/\//, '')}</dd></div>}
    </dl>
    <button className="m-fila-enlace" onClick={() => ctx.abrir('envios')}><span><b>Envíos guardados en el celular</b><small>{n ? cuenta(n, 'captura por enviar', 'capturas por enviar') : 'Nada por enviar'}</small></span><Flecha tam={18} /></button>
    {n > 0 && <Aviso titulo={`Tienes ${cuenta(n, 'captura', 'capturas')} sin enviar`}><p>Si cierras sesión se quedan guardadas en el celular y se envían cuando vuelvas a entrar con tu cuenta y haya señal.</p></Aviso>}
    {DEMO && <Confirmable texto="Reiniciar la demostración" pregunta="Se borra todo lo que se capturó en la demostración y vuelven los datos de ejemplo de hoy." si="Sí, reiniciar" hacer={() => window.__CLIDEP_DEMO_REINICIAR__()} />}
    <div className="m-pie"><button className="m-btn peligro m-salir" onClick={ctx.salir}>Cerrar sesión</button></div>
  </>);
}
// Envío y sincronización: «Guardado sin señal» y «Reenvío automático» (los hace el sistema; aquí solo se ven).
function Envios() {
  const [, set] = useState(0);
  useEffect(() => S.escuchar(() => set((x) => x + 1)), []);
  const c = S.cola();
  return (<>
    <p className="m-nota">Si no hay señal, lo que capturas se guarda en el celular y no se pierde. Cuando vuelve la señal se envía solo; si algo ya se había enviado, no se duplica.</p>
    {S.puedeSimular() && <label className="m-interruptor"><input type="checkbox" checked={S.sinSenal()} onChange={(e) => S.simularSinSenal(e.target.checked)} />Simular sin señal (solo en la base de prueba)</label>}
    {c.length ? <div className="m-filas">{c.map((x) => <EnvioGuardado key={x.uuid_cliente} x={x} />)}</div> : <p className="m-vacio">No hay nada guardado en el celular.</p>}
  </>);
}
function EnvioGuardado({ x }) {
  const [confirmar, setConfirmar] = useState(false);
  return (
    <div className={'m-envio-guardado' + (x.estado === 'error' ? ' error' : '')}>
      <b>{x.titulo}</b>
      <span>{x.estado === 'error' ? `No se pudo enviar: ${x.error}` : `Por enviar${x.intentos ? ` (${cuenta(x.intentos, 'intento', 'intentos')})` : ''}`}. Guardado el {new Date(x.creado).toLocaleString('es-MX', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}.</span>
      {x.estado === 'error' && (confirmar
        ? <div className="m-confirmar"><p>Se borrará del celular y no llegará a la coordinadora.</p><div className="m-dos"><button className="m-btn" onClick={() => setConfirmar(false)}>No</button><button className="m-btn peligro-lleno" onClick={() => S.quitar(x.uuid_cliente)}>Sí, descartar</button></div></div>
        : <div className="m-dos"><button className="m-btn peligro" onClick={() => setConfirmar(true)}>Descartar</button><button className="m-btn prim" onClick={() => S.reintentar(x.uuid_cliente)}>Reintentar</button></div>)}
    </div>
  );
}

// Pestañas y pantallas. DIAGRAMA: dónde quedó cada submenú del diagrama de modularidad de la App móvil.
const PANTALLA_PESTANA = {
  'app.agenda_de_citas': Agenda,
  'app.pacientes': Pacientes,
  'app.recordatorios_y_recuperacion': Recordar,
  'app.recepcion_de_mercancia': Entrega,
  'app.conteo_semanal_y_solicitud': Conteo,
};
const PANTALLAS = {
  agendar: Object.assign(AgendarCita, { t: 'Agendar cita' }),
  ficha: Object.assign(FichaPaciente, { t: 'Paciente' }),
  alta: Object.assign(AltaPaciente, { t: 'Paciente nuevo' }),
  intento: Object.assign(Intento, { t: 'Intento de recuperación' }),
  mis_recepciones: Object.assign(MisRecepciones, { t: 'Entregas anteriores' }),
  corregir_recepcion: Object.assign(CorregirRecepcion, { t: 'Corregir la entrega' }),
  pedir: Object.assign(PedirMercancia, { t: 'Pedir mercancía' }),
  mis_conteos: Object.assign(MisConteos, { t: 'Conteos y solicitudes' }),
  modificar_solicitud: Object.assign(ModificarSolicitud, { t: 'Cambiar la solicitud' }),
  corregir_conteo: Object.assign(CorregirConteo, { t: 'Corregir el conteo' }),
  cuenta: Object.assign(Cuenta, { t: 'Cuenta' }),
  envios: Object.assign(Envios, { t: 'Envíos guardados' }),
};
export const DIAGRAMA = {
  'app.inicio_de_sesion': { iniciar_sesion: 'Pantalla de entrada', cerrar_sesion: 'Cuenta › Cerrar sesión' },
  'app.pacientes': { consultar_pacientes: 'Pacientes (buscador)', alta_paciente: 'Pacientes › Dar de alta paciente', modificar_contacto: 'Paciente › Corregir teléfono o correo' },
  'app.agenda_de_citas': { agenda_dia: 'Agenda (horario del día)', agendar: 'Agenda › Agendar cita / Cambiar día u hora', estado_cita: 'Agenda › palomita, o la hoja de la cita' },
  'app.recordatorios_y_recuperacion': { consultar_recordatorios: 'Recordar › Recordatorios', enviar_whatsapp: 'Recordar › Mandar', confirmar_envio: 'Recordar › «¿Ya lo mandaste?» / Ya lo mandé', abandono: 'Recordar › Dejaron de venir', registrar_intento: 'Dejaron de venir › hoja del paciente' },
  'app.recepcion_de_mercancia': { cantidad_esperada: 'Entrega (esperado por producto)', capturar_productos: 'Entrega (palomita y contador)', capturar_lote: 'Entrega (lote y caducidad del medicamento)', evidencia: 'Entrega (fotos de la caja)', mis_recepciones: 'Entrega › Entregas anteriores', corregir_recepcion: 'Entrega › Corregir la entrega (cantidades, lote y fotos)' },
  'app.conteo_semanal_y_solicitud': { mis_conteos: 'Conteo › Conteos y solicitudes', registrar_conteo: 'Conteo (contador)', foto_producto: 'Conteo (cámara en cada producto)', armar_solicitud: 'Conteo › Pedir mercancía', modificar_solicitud: 'Conteos y solicitudes › solicitud enviada', corregir_conteo: 'Conteo › Corregir el conteo (cantidades y fotos)' },
  'app.envio_y_sincronizacion': { guardado_sin_senal: 'Aviso de señal / Cuenta › Envíos guardados', reenvio_automatico: 'Automático; se ve en Envíos guardados' },
};
