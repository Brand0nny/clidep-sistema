// Escritorio del Sistema CLIDEP. La navegación es el diagrama de modularidad:
// franja de MÓDULOS → ramal de SUBMÓDULOS (agrupados por bloque en Inventario) → árbol de SUBMENÚS → mesa con los DATOS.
// Ningún submenú mezcla módulos: cada pantalla vive en el submódulo que la define en el diagrama.
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { get, post, fijarToken, hayToken, iniciarSesion, baseActual } from './api.js';
import { ProveedorToast, useDatos, useForm } from './ui.jsx';
import { MODULOS, ROLES, visibles, soloConsulta } from './mapa.js';
import { Ctx, NotaSistema } from './motor.jsx';
import { Campana, Flecha, Auto, Llave, Salir, Sucursal, Celular, Abajo, Mas, Cerrar, Buscar } from './iconos.jsx';
import { ATAJOS, AVANZA_SOLO, CORTO, PASOS_PRIMERA, SIGUIENTES, anfitriones, claveAtajos, esPrimera } from './acciones.js';
import { APP_MOVIL } from './mapa.js';
import NUCLEO from './modulos/nucleo.jsx';
import RECEPCION from './modulos/recepcion.jsx';
import { Marca } from './marca.jsx';
import NUTRIOLOGOS from './modulos/nutriologos.jsx';
import INVENTARIO from './modulos/inventario.jsx';

const PANTALLAS = { nucleo: NUCLEO, recepcion: RECEPCION, nutriologos: NUTRIOLOGOS, inventario: INVENTARIO };

export default function App() { return <ProveedorToast><Raiz /></ProveedorToast>; }

function Raiz() {
  const [usuario, setUsuario] = useState(null);
  const [listo, setListo] = useState(!hayToken());
  useEffect(() => {
    if (hayToken()) get('/nucleo/sesion').then(setUsuario).catch(() => fijarToken(null)).finally(() => setListo(true));
    const salir = () => setUsuario(null);
    window.addEventListener('clidep:salir', salir);
    return () => window.removeEventListener('clidep:salir', salir);
  }, []);
  if (!listo) return null;
  if (!usuario) return <Ingreso onEntrar={setUsuario} />;
  return <Escritorio usuario={usuario} setUsuario={setUsuario} onSalir={() => { fijarToken(null); setUsuario(null); window.location.hash = ''; }} />;
}


// ---------------------------------------------------------------- Núcleo común · Inicio de sesión · Iniciar sesión
function Ingreso({ onEntrar }) {
  const [v, , campo] = useForm({ correo: '', contrasena: '' });
  const [error, setError] = useState('');
  const [ocupado, setOcupado] = useState(false);
  async function entrar(e) {
    e.preventDefault();
    setOcupado(true); setError('');
    try { const r = await iniciarSesion(v); onEntrar(r.usuario); }
    catch (x) { setError(x.message); }
    finally { setOcupado(false); }
  }
  return (
    <div className="ingreso">
      <main className="ingreso-forma">
        <form onSubmit={entrar}>
          <div className="marca-form"><Marca tam={36} />CLIDEP</div>
          <h2>Iniciar sesión</h2>
          <label className="campo"><span>Correo</span><input type="email" autoComplete="username" {...campo('correo')} required autoFocus /></label>
          <label className="campo"><span>Contraseña</span><input type="password" autoComplete="current-password" {...campo('contrasena')} required /></label>
          {error && <p className="error-ingreso" role="alert">{error}</p>}
          <button className="btn prim grande" disabled={ocupado}>{ocupado ? 'Entrando…' : 'Entrar'}</button>
          <p className="ingreso-ayuda">¿Olvidaste tu contraseña? Pídele a dirección que la restablezca.</p>
        </form>
      </main>
    </div>
  );
}

// ---------------------------------------------------------------- escritorio
function leerHash() { const [m, s, x] = decodeURIComponent(window.location.hash.replace(/^#\/?/, '')).split('/'); return { m, s, x }; }
const iniciales = (n) => String(n || '').replace(/^(Lic\.|Dra?\.|Ing\.)\s*/i, '').split(/\s+/).slice(0, 2).map((x) => x[0]).join('').toUpperCase();

// Pantalla con la que empieza el día de cada rol.
const INICIO_ROL = {
  recepcionista: ['recepcion', 'recepcion.agenda_de_citas', 'agenda_dia'],
  nutriologo: ['nutriologos', 'nutriologos.consulta_y_mediciones', 'citas_dia'],
  coordinadora: ['nucleo', 'nucleo.notificaciones', 'consultar_avisos'],
  direccion: ['inventario', 'inventario.dashboard', 'indicadores'],
};

function Escritorio({ usuario, setUsuario, onSalir }) {
  const mods = useMemo(() => visibles(usuario), [usuario]);
  // Submenús que se abren como botón dentro de otra pantalla de su submódulo, y la navegación sin ellos.
  const botones = useMemo(() => anfitriones(mods), [mods]);
  const nav = useMemo(() => mods.map((m) => ({ ...m, submodulos: m.submodulos.map((sd) => ({ ...sd, submenus: sd.submenus.filter((y) => !botones.has(sd.clave + '/' + y.id)) })) })), [mods, botones]);
  // Lo que se ve en las franjas de navegación: sin lo automático (se menciona al pie de su submódulo), sin el inicio de sesión
  // (está en el menú de la persona) ni las notificaciones (botón «Avisos»), y sin submódulos o módulos que queden vacíos.
  const navVisible = useMemo(() => nav.map((m) => ({ ...m, submodulos: m.submodulos.filter((sd) => !FUERA_DE_NAV.includes(sd.clave)).map((sd) => ({ ...sd, submenus: sd.submenus.filter((y) => !y.sis) })).filter((sd) => sd.submenus.length) })).filter((m) => m.submodulos.length), [nav]);
  // Enlace directo (#/módulo/submódulo/submenú) a un submenú que es botón: su pantalla anfitriona con el panel abierto.
  const hostHash = () => { const h = leerHash(); const host = botones.get(h.s + '/' + h.x); return host && !usuario.debe_cambiar_contrasena ? { host, panel: { clave: h.s, id: h.x } } : null; };
  const inicial = () => {
    const hh = hostHash();
    if (hh) return { m: hh.host.m, s: hh.host.s, x: hh.host.x };
    const h = leerHash();
    if (usuario.debe_cambiar_contrasena) return { m: 'nucleo', s: 'nucleo.inicio_de_sesion', x: 'cambiar_contrasena' };
    // Sin enlace guardado: la pantalla con la que empieza el día de cada rol.
    if (!nav.some((x) => x.id === h.m)) {
      const [im, is, ix] = INICIO_ROL[usuario.rol] || [];
      const sd = (nav.find((x) => x.id === im) || { submodulos: [] }).submodulos.find((x) => x.clave === is);
      if (sd && sd.submenus.some((y) => y.id === ix)) return { m: im, s: is, x: ix };
    }
    const m = nav.find((x) => x.id === h.m) || nav.find((x) => x.id !== 'nucleo') || nav[0];
    const sm = m.submodulos.find((x) => x.clave === h.s) || m.submodulos[0];
    const sb = sm.submenus.find((x) => x.id === h.x) || sm.submenus.find((x) => !x.sis) || sm.submenus[0];
    if (usuario.debe_cambiar_contrasena) return { m: 'nucleo', s: 'nucleo.inicio_de_sesion', x: 'cambiar_contrasena' };
    return { m: m.id, s: sm.clave, x: sb.id };
  };
  const [pos, setPos] = useState(inicial);
  const [sel, setSel] = useState({});
  const [menuUsuario, setMenuUsuario] = useState(false);
  const [panel, setPanel] = useState(() => (hostHash() || {}).panel || null);   // submenú abierto en el panel lateral
  const [desplegado, setDesplegado] = useState(null); // módulo con su menú desplegable abierto
  const [paleta, setPaleta] = useState(false);       // buscador «Ir a…»
  const [direcciones, setDirecciones] = useState([]);
  useEffect(() => { get('/servidor').then((x) => setDirecciones(x.direcciones || [])).catch(() => {}); }, []);
  useEffect(() => {
    const tecla = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPaleta(true); } };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, []);
  useEffect(() => { window.location.hash = `/${pos.m}/${pos.s}/${pos.x}`; }, [pos]);

  const modulo = mods.find((x) => x.id === pos.m) || mods[0];
  const sub = modulo.submodulos.find((x) => x.clave === pos.s) || modulo.submodulos[0];
  const menu = sub.submenus.find((x) => x.id === pos.x) || sub.submenus[0];
  const subNav = nav.find((x) => x.id === modulo.id).submodulos.find((x) => x.clave === sub.clave);

  // Lleva a una pantalla. Si el submenú es de los que se abren como botón, abre su pantalla anfitriona con el panel encima.
  const ir = useCallback((x, s, m) => {
    setMenuUsuario(false); setDesplegado(null); setPaleta(false); setPanel(null);
    const mm = m || pos.m;
    const md = nav.find((y) => y.id === mm);
    const ss = s || (m ? md.submodulos[0].clave : pos.s);
    const sd = md && md.submodulos.find((y) => y.clave === ss);
    if (!sd) return;
    const host = x && botones.get(ss + '/' + x);
    if (host) {
      setPos({ m: host.m, s: host.s, x: host.x });
      setPanel({ clave: ss, id: x });
      return;
    }
    setPos({ m: mm, s: ss, x: x || (sd.submenus.find((y) => !y.sis) || sd.submenus[0]).id });
  }, [nav, botones, pos.m, pos.s]);
  const elegir = useCallback((tipo, r) => setSel((o) => ({ ...o, [pos.m]: { ...(o[pos.m] || {}), [tipo]: r } })), [pos.m]);
  // Deja un registro elegido en otro módulo (por ejemplo, desde Pendientes o el buscador de pacientes).
  const elegirEn = useCallback((m, tipo, r) => setSel((o) => ({ ...o, [m]: { ...(o[m] || {}), [tipo]: r } })), []);

  const sinLeer = useDatos(() => (usuario.permisos.includes('nucleo.notificaciones') ? get('/nucleo/avisos/sin-leer') : Promise.resolve(null)), [], { cada: 30000 });
  // Atajos de la lista abierta: acciones por fila y altas desde el encabezado (se abren en el panel lateral).
  const atajos = ATAJOS[claveAtajos(sub, menu.id)];
  const destino = (c, id) => {
    const clave = c === '@' ? sub.clave : c;
    const sd = modulo.submodulos.find((x) => x.clave === clave);
    const sm = sd && sd.submenus.find((y) => y.id === id);
    return sm ? { clave, id, sm } : null;
  };
  const accionesFila = atajos && atajos.acciones ? (fila) => {
    let hayPrincipal = false;
    return atajos.acciones.map(([c, id, o = {}]) => {
      const d = destino(c, id);
      if (!d || (o.si && !o.si(fila))) return null;
      const principal = !!o.principal && !hayPrincipal;
      if (principal) hayPrincipal = true;
      return { id: d.clave + '/' + id, t: d.sm.t, corto: CORTO[id] || d.sm.t, principal, abrir: () => setPanel({ clave: d.clave, id, seguir: !!o.seguir }) };
    }).filter(Boolean);
  } : null;
  const altas = atajos && atajos.alta && !soloConsulta(usuario, sub.clave) ? atajos.alta.map(([c, id]) => destino(c, id)).filter(Boolean) : [];
  const extras = atajos && atajos.botones ? atajos.botones.map(([c, id, o = {}]) => { const d = destino(c, id); return d && { ...d, seguir: !!o.seguir }; }).filter(Boolean) : [];
  const ctx = { sel: sel[pos.m] || {}, elegir, elegirEn, abrirPanel: setPanel, ir, usuario, setUsuario, onSalir, soloConsulta: soloConsulta(usuario, sub.clave), sub, menu, modulo, accionesFila };
  const tabla = PANTALLAS[modulo.id];
  const Pantalla = (tabla[sub.clave] && tabla[sub.clave][menu.id]) || (sub.tipo && tabla.catalogo_tipo && tabla.catalogo_tipo[menu.id]) || null;

  const modVis = navVisible.find((x) => x.id === modulo.id) || { submodulos: [] };
  const subVis = modVis.submodulos.find((x) => x.clave === sub.clave);
  const pantallas = subVis ? subVis.submenus : [];               // submenús del submódulo que son pantalla
  const automaticos = subNav.submenus.filter((x) => x.sis);       // lo que el sistema hace solo en este submódulo
  const enAvisos = sub.clave === 'nucleo.notificaciones';
  const puedeBuscarPaciente = usuario.permisos.includes('recepcion.pacientes');
  const [busca, setBusca] = useState('');
  const buscarPaciente = (e) => {
    e.preventDefault();
    elegirEn('recepcion', 'busqueda', { texto: busca.trim(), n: Date.now() });
    ir('consultar_pacientes', 'recepcion.pacientes', 'recepcion');
  };

  return (
    <Ctx.Provider value={ctx}>
      <div className="app">
        <header className="barra">
          <a className="marca" href="#" onClick={(e) => { e.preventDefault(); const [im, is, ix] = INICIO_ROL[usuario.rol] || []; if (im) ir(ix, is, im); }}>
            <Marca tam={30} /><span>CLIDEP</span>
          </a>
          <div className="barra-der">
            {puedeBuscarPaciente && (
              <form className="buscar-paciente" onSubmit={buscarPaciente} role="search">
                <Buscar tam={16} /><input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Buscar paciente por folio o nombre" aria-label="Buscar paciente" />
              </form>
            )}
            {baseActual() === 'prueba' && <Demo />}
            {sinLeer.datos && (
              <button className={'avisos-btn' + (enAvisos ? ' activo' : '')} onClick={() => ir('consultar_avisos', 'nucleo.notificaciones', 'nucleo')} aria-label={`Avisos, ${sinLeer.datos.n} sin leer`}>
                <Campana tam={18} />Avisos{Number(sinLeer.datos.n) > 0 && <em>{sinLeer.datos.n > 99 ? '99+' : sinLeer.datos.n}</em>}
              </button>
            )}
            <div className="usuario">
              <button className="usuario-btn" onClick={() => setMenuUsuario((x) => !x)} aria-expanded={menuUsuario}>
                <span className="usuario-txt"><b>{usuario.nombre}</b><small>{ROLES[usuario.rol]}{usuario.sucursal ? ' · ' + usuario.sucursal : ''}</small></span>
                <Abajo tam={16} />
              </button>
              {menuUsuario && (
                <div className="usuario-menu" role="menu">
                  <p className="usuario-correo">{usuario.correo}</p>
                  <button role="menuitem" onClick={() => ir('cambiar_contrasena', 'nucleo.inicio_de_sesion', 'nucleo')}><Llave tam={16} />Cambiar contraseña</button>
                  {direcciones.length > 0 && (
                    <div className="usuario-movil"><span><Celular tam={16} />Dirección para la App móvil</span>{direcciones.map((d) => <code key={d}>{d}</code>)}</div>
                  )}
                  <button role="menuitem" onClick={onSalir}><Salir tam={16} />Cerrar sesión</button>
                </div>
              )}
            </div>
          </div>
        </header>

        <MenuModulos mods={navVisible} actual={enAvisos ? null : modulo.id} subActual={enAvisos ? null : sub.clave} ir={ir} />

        <main className="contenido">
          <header className="encabezado">
            {subVis && !enAvisos && <p className="ruta">{modulo.t}<Flecha tam={14} />{sub.bloque && sub.bloque !== modulo.t ? <>{sub.bloque}<Flecha tam={14} /></> : null}{sub.t}</p>}
            <div className="titulo-fila">
              <h1>{pantallas.length > 1 ? sub.t : menu.t}</h1>
              {menu.sis ? <span className="etiqueta-sis"><Auto tam={14} />Lo hace el sistema</span> : ctx.soloConsulta ? <span className="etiqueta-consulta">Solo consulta</span> : null}
              {(altas.length > 0 || extras.length > 0) && (
                <div className="altas">
                  {extras.map((a) => <button key={a.id} className="btn" onClick={() => setPanel({ clave: a.clave, id: a.id, seguir: a.seguir })}>{CORTO[a.id] || a.sm.t}</button>)}
                  {altas.map((a, i) => <button key={a.id} className={'btn ' + (i === 0 ? 'prim' : '')} onClick={() => setPanel({ clave: a.clave, id: a.id })}><Mas tam={16} />{a.sm.t}</button>)}
                </div>
              )}
            </div>
            {pantallas.length > 1 && (
              <nav className="vistas" aria-label={'Pantallas de ' + sub.t}>
                {pantallas.map((x) => <button key={x.id} className={x.id === menu.id ? 'activa' : ''} onClick={() => ir(x.id)} aria-current={x.id === menu.id ? 'page' : undefined}>{x.t}</button>)}
              </nav>
            )}
          </header>
          <section className="lienzo">
            {Pantalla ? <Pantalla key={sub.clave + menu.id} /> : <NotaSistema que="Esta opción todavía no está disponible." />}
          </section>
          {automaticos.length > 0 && (
            <p className="automatico"><Auto tam={15} /><span>Esto lo hace el sistema solo en {sub.t}:</span>
              {automaticos.map((x) => <button key={x.id} className={x.id === menu.id ? 'activa' : ''} onClick={() => ir(x.id)}>{x.t}</button>)}
            </p>
          )}
        </main>
      </div>
      {panel && <Panel key={panel.clave + '/' + panel.id} panel={panel} ctx={ctx} modulo={modulo} cerrar={() => setPanel(null)} abrir={setPanel} usuario={usuario} />}
      {paleta && <Paleta mods={mods} botones={botones} ir={ir} cerrar={() => setPaleta(false)} />}
    </Ctx.Provider>
  );
}

// Franja de módulos rectores (debajo de la barra del logotipo). Cada módulo rector abre un menú con sus submódulos;
// en Inventario van agrupados por bloque, en el orden del diagrama. Se maneja con ratón y con teclado.
function MenuModulos({ mods, actual, subActual, ir }) {
  const [abierto, setAbierto] = useState(null);
  const caja = useRef(null);
  const botones = useRef({});
  useEffect(() => {
    if (!abierto) return undefined;
    const fuera = (e) => { if (caja.current && !caja.current.contains(e.target)) setAbierto(null); };
    const tecla = (e) => { if (e.key === 'Escape') { const b = botones.current[abierto]; setAbierto(null); if (b) b.focus(); } };
    document.addEventListener('mousedown', fuera); document.addEventListener('keydown', tecla);
    return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', tecla); };
  }, [abierto]);
  const enfocar = (id, i) => setTimeout(() => {
    const it = caja.current && caja.current.querySelectorAll(`[data-modulo="${id}"] [role=menuitem]`);
    if (it && it.length) it[(i + it.length) % it.length].focus();
  }, 0);
  const moverEnMenu = (e, id) => {
    const it = [...caja.current.querySelectorAll(`[data-modulo="${id}"] [role=menuitem]`)];
    const i = it.indexOf(document.activeElement);
    const lista = mods.map((m) => m.id); const k = lista.indexOf(id);
    if (e.key === 'ArrowDown') { e.preventDefault(); it[(i + 1) % it.length].focus(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); it[(i - 1 + it.length) % it.length].focus(); }
    else if (e.key === 'Home') { e.preventDefault(); it[0].focus(); }
    else if (e.key === 'End') { e.preventDefault(); it[it.length - 1].focus(); }
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); const sig = lista[(k + (e.key === 'ArrowRight' ? 1 : -1) + lista.length) % lista.length]; setAbierto(sig); enfocar(sig, 0); }
    else if (e.key === 'Tab') setAbierto(null);
  };
  return (
    <nav className="modulos-fila" aria-label="Módulos" ref={caja}>
      {mods.map((m) => {
        const grupos = [];
        for (const x of m.submodulos) { const g = grupos.find((y) => y.bloque === (x.bloque || '')); if (g) g.items.push(x); else grupos.push({ bloque: x.bloque || '', items: [x] }); }
        const esAbierto = abierto === m.id;
        return (
          <div className="modulo-caja" key={m.id} data-modulo={m.id}>
            <button ref={(b) => { botones.current[m.id] = b; }} className={'modulo' + (m.id === actual ? ' activo' : '') + (esAbierto ? ' abierto' : '')}
              aria-haspopup="menu" aria-expanded={esAbierto} aria-current={m.id === actual ? 'page' : undefined}
              onClick={() => setAbierto(esAbierto ? null : m.id)}
              onMouseEnter={() => { if (abierto && !esAbierto) setAbierto(m.id); }}
              onKeyDown={(e) => { if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); setAbierto(m.id); enfocar(m.id, 0); } else if (e.key === 'ArrowUp') { e.preventDefault(); setAbierto(m.id); enfocar(m.id, -1); } }}>
              {m.t}<Abajo tam={15} />
            </button>
            {esAbierto && (
              <div className={'modulo-menu' + (grupos.length > 2 ? ' columnas' : '')} role="menu" aria-label={'Submódulos de ' + m.t} onKeyDown={(e) => moverEnMenu(e, m.id)}>
                {grupos.map((g) => (
                  <div key={g.bloque || 'todo'} role="group" aria-label={g.bloque || undefined} className="modulo-grupo">
                    {g.bloque && <p className="modulo-grupo-t">{g.bloque}</p>}
                    {g.items.map((x) => (
                      <button key={x.clave} role="menuitem" className={x.clave === subActual ? 'actual' : ''} aria-current={x.clave === subActual ? 'page' : undefined}
                        onClick={() => { setAbierto(null); ir(null, x.clave, m.id); }}>{x.t}</button>
                    ))}
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })}
    </nav>
  );
}

// Submódulos que no van en las franjas de navegación: el inicio de sesión está en el menú de la persona y las notificaciones
// en el botón «Avisos» de la barra.
const FUERA_DE_NAV = ['nucleo.inicio_de_sesion', 'nucleo.notificaciones'];

// Buscador «Ir a…» (Ctrl K): cualquier submenú permitido, escribiendo parte de su nombre.
function Paleta({ mods, botones, ir, cerrar }) {
  const [t, setT] = useState('');
  const [i, setI] = useState(0);
  const norm = (x) => x.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const todos = useMemo(() => mods.flatMap((m) => m.submodulos.flatMap((s) => s.submenus.map((x) => ({ m, s, x, txt: norm(`${x.t} ${s.t} ${m.t}`) })))), [mods]);
  const palabras = norm(t).split(/\s+/).filter(Boolean);
  const res = todos.filter((r) => palabras.every((p) => r.txt.includes(p))).slice(0, 12);
  const elegir = (r) => r && ir(r.x.id, r.s.clave, r.m.id);
  return (
    <div className="velo" onMouseDown={cerrar}>
      <div className="paleta" role="dialog" aria-label="Ir a una opción" onMouseDown={(e) => e.stopPropagation()}>
        <div className="paleta-busca"><Buscar tam={18} /><input autoFocus placeholder="Escribe una opción, por ejemplo: agendar, existencias, contraseña" value={t}
          onChange={(e) => { setT(e.target.value); setI(0); }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') cerrar();
            if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(x + 1, res.length - 1)); }
            if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(x - 1, 0)); }
            if (e.key === 'Enter') elegir(res[i]);
          }} /></div>
        <ul>
          {res.map((r, k) => (
            <li key={r.m.id + r.s.clave + r.x.id}>
              <button className={k === i ? 'activo' : ''} onMouseEnter={() => setI(k)} onClick={() => elegir(r)}>
                <b>{r.x.t}</b><span>{r.m.t} / {r.s.bloque ? r.s.bloque + ' / ' : ''}{r.s.t}{botones.has(r.s.clave + '/' + r.x.id) ? ' · botón en ' + r.s.submenus.find((y) => y.id === botones.get(r.s.clave + '/' + r.x.id).x).t : ''}</span>
              </button>
            </li>
          ))}
          {!res.length && <li className="paleta-vacia">No hay opciones con ese nombre.</li>}
        </ul>
      </div>
    </div>
  );
}

// Panel lateral: abre un submenú del mismo módulo sin salir de la lista. Se cierra solo al guardar.
function Panel({ panel, ctx, modulo, cerrar, abrir, usuario }) {
  const sd = modulo.submodulos.find((x) => x.clave === panel.clave);
  const sm = sd && sd.submenus.find((y) => y.id === panel.id);
  const [hecho, setHecho] = useState(false);
  // «Continuar con…»: los pasos que suelen seguir, si el usuario puede verlos y capturar en ellos.
  const llave = panel.clave + '/' + panel.id;
  const sig = SIGUIENTES[llave];
  const primera = esPrimera(ctx.sel);
  const pasos = primera && PASOS_PRIMERA.some((p) => p.en.includes(llave)) ? PASOS_PRIMERA : null;
  const siguientes = ((typeof sig === 'function' ? sig(ctx.sel) : sig) || []).map(([c, id]) => {
    const d = modulo.submodulos.find((x) => x.clave === c);
    const y = d && d.submenus.find((z) => z.id === id);
    return y && !soloConsulta(usuario, c) ? { clave: c, id, t: y.t } : null;
  }).filter(Boolean);
  useEffect(() => {
    const esc = (e) => { if (e.key === 'Escape') cerrar(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [cerrar]);
  if (!sm) return null;
  const tabla = PANTALLAS[modulo.id];
  const P = (tabla[sd.clave] && tabla[sd.clave][sm.id]) || (sd.tipo && tabla.catalogo_tipo && tabla.catalogo_tipo[sm.id]) || null;
  const ctx2 = { ...ctx, sub: sd, menu: sm, soloConsulta: soloConsulta(usuario, sd.clave), accionesFila: null, enPanel: true, alTerminar: panel.seguir ? null : AVANZA_SOLO.has(llave) && siguientes.length ? () => abrir({ clave: siguientes[0].clave, id: siguientes[0].id }) : siguientes.length ? () => setHecho(true) : cerrar };
  return (
    <div className="velo velo-panel" onMouseDown={cerrar}>
      <aside className="panel" role="dialog" aria-label={sm.t} onMouseDown={(e) => e.stopPropagation()}>
        <header className="panel-cab">
          <div>
            <p className="panel-ruta">{pasos ? `Primera consulta de ${[(ctx.sel.cita || ctx.sel.paciente || {}).nombre, (ctx.sel.cita || ctx.sel.paciente || {}).apellido_paterno].filter(Boolean).join(' ')}` : `${modulo.t} / ${sd.t}`}</p>
            <h2>{sm.t}</h2>
          </div>
          <button className="icono-fila" onClick={cerrar} aria-label="Cerrar" autoFocus><Cerrar tam={20} /></button>
        </header>
        {pasos && (
          <ol className="pasos-consulta" aria-label="Primera consulta">
            {pasos.map((p, i) => {
              const actual = p.en.includes(llave);
              return <li key={p.t} className={actual ? 'actual' : ''}><button onClick={() => !actual && abrir({ clave: p.abre[0], id: p.abre[1] })} aria-current={actual ? 'step' : undefined}><span>{i + 1}</span>{p.t}</button></li>;
            })}
          </ol>
        )}
        <div className="panel-cuerpo">
          <Ctx.Provider value={ctx2}>{P ? <P key={sd.clave + sm.id} /> : null}</Ctx.Provider>
        </div>
        {siguientes.length > 0 && (
          <footer className={'panel-sigue' + (hecho ? ' hecho' : '')}>
            <span>{hecho ? 'Listo. ¿Qué sigue?' : 'Continuar con'}</span>
            <div>
              {siguientes.map((x, i) => <button key={x.id} className={'btn chico' + (hecho && i === 0 ? ' prim' : '')} onClick={() => abrir({ clave: x.clave, id: x.id })}>{x.t}</button>)}
              {hecho && <button className="btn chico" onClick={cerrar}>Terminar</button>}
            </div>
          </footer>
        )}
      </aside>
    </div>
  );
}

// ---------------------------------------------------------------- herramienta de demostración (no es un módulo)
// Muestra cada transacción (COMMIT o ROLLBACK) y permite forzar una falla antes del COMMIT. Solo con MODO_DEMO=1.
function Demo() {
  const [abierto, setAbierto] = useState(false);
  const [hay, setHay] = useState(false);
  useEffect(() => { get('/demo/monitor').then(() => setHay(true)).catch(() => setHay(false)); }, []);
  const d = useDatos(() => (abierto ? get('/demo/monitor') : Promise.resolve(null)), [abierto], { cada: abierto ? 2500 : 0 });
  if (!hay) return <span className="base-prueba" title="Estás en la base de prueba: los datos son ficticios">Base de prueba</span>;
  const m = d.datos;
  return (
    <>
      <button className="base-prueba demo-boton-barra" onClick={() => setAbierto((x) => !x)} aria-expanded={abierto} title="Datos ficticios. Clic para ver las transacciones y simular una falla.">Base de prueba<Abajo tam={14} /></button>
      {abierto && m && (
        <div className="demo-panel" role="dialog" aria-label="Transacciones">
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 10 }}>
            <b>Transacciones de esta sesión del servidor</b>
            <span className="demo-totales"><span className="estado e-exitosa">COMMIT {m.totales.COMMIT}</span><span className="estado e-fallida">ROLLBACK {m.totales.ROLLBACK}</span></span>
          </div>
          <p className="tenue pequeno" style={{ margin: '6px 0 10px' }}>Cada operación se guarda completa o no se guarda nada. Activa la casilla para simular una falla y comprobarlo.</p>
          <label className="casilla"><input type="checkbox" checked={m.fallaPendiente} onChange={(e) => post('/demo/simular-falla', { activar: e.target.checked }).then(d.recargar)} />Simular una falla en la siguiente operación (justo antes del COMMIT)</label>
          <table className="libro" style={{ marginTop: 10 }}>
            <thead><tr><th>hora</th><th>operación</th><th>usuario</th><th className="num">sentencias</th><th>resultado</th></tr></thead>
            <tbody>{m.transacciones.slice(0, 25).map((t) => (
              <tr key={t.id}><td className="mono">{t.hora}</td><td>{t.operacion}{t.error && <div className="pequeno" style={{ color: 'var(--critico)' }}>{t.error}</div>}</td><td>{t.usuario}</td><td className="num">{t.sentencias}</td><td><span className={'estado ' + (t.resultado === 'COMMIT' ? 'e-exitosa' : 'e-fallida')}>{t.resultado}</span></td></tr>
            ))}</tbody>
          </table>
          <p className="cuenta">Se actualiza cada 2.5 segundos.</p>
        </div>
      )}
    </>
  );
}
