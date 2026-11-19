// MÓDULO NÚCLEO COMÚN: Inicio de sesión · Notificaciones · Usuarios y roles · Sucursales · Parámetros del sistema · Bitácora de acceso.
import React, { useState } from 'react';
import { get, post, put } from '../api.js';
import { useDatos, useAccion, fechaHora, fechaCorta, hoyTxt, hhmm, Estado } from '../ui.jsx';
import { useMesa, Forma, Accion, Libro, Filtros, EnUso, NotaSistema, SiNo, opciones, useElegido } from '../motor.jsx';
import { useListas, limpiarListas, quitarVacios } from './comun.jsx';
import { ROLES, MODULOS, APP_MOVIL, soloConsulta } from '../mapa.js';
const SECCION = Object.fromEntries([...MODULOS.flatMap((m) => m.submodulos.map((x) => [x.clave, `${m.t} › ${x.t}`])), ...APP_MOVIL.flatMap((b) => b.submodulos.map((x) => [x.clave, `App móvil › ${x.t}`]))]);
import { qs } from '../api.js';

// =================================================================== Inicio de sesión
function IniciarSesion() {
  const { usuario } = useMesa();
  return (
    <div>
      <div className="datos">
        <div className="campo fijo">Nombre<div className="valor">{usuario.nombre}</div></div>
        <div className="campo fijo">Correo<div className="valor">{usuario.correo || '—'}</div></div>
        <div className="campo fijo">Rol<div className="valor">{ROLES[usuario.rol]}</div></div>
        {usuario.sucursal && <div className="campo fijo">Sucursal<div className="valor">{usuario.sucursal}</div></div>}
      </div>
      <p className="aclaracion">Para entrar con otra cuenta, cierra sesión.</p>
    </div>
  );
}
function CambiarContrasena() {
  const { usuario, setUsuario } = useMesa();
  return (
    <Forma id={['id_usuario', usuario.id_usuario]} boton="Cambiar contraseña" exito="Contraseña cambiada."
      campos={[
        { k: 'actual', t: 'contraseña actual', tipo: 'clave' },
        { k: 'nueva', t: 'contraseña nueva', tipo: 'clave', ayuda: 'Al menos 8 caracteres.' },
        { k: 'repetir', t: 'repite la contraseña nueva', tipo: 'clave' },
        { t: 'debe cambiarla al entrar', fijo: 'no' },
      ]}
      nota={usuario.debe_cambiar_contrasena ? 'Tu contraseña es temporal: cámbiala para seguir.' : null}
      onEnviar={(v) => { if (v.nueva !== v.repetir) return Promise.reject(new Error('La contraseña nueva no coincide.')); return post('/nucleo/sesion/contrasena', { actual: v.actual, nueva: v.nueva }); }}
      despues={(r, v, setV) => { setV({}); setUsuario({ ...usuario, debe_cambiar_contrasena: false }); }} />
  );
}
function CerrarSesion() {
  const { usuario, onSalir } = useMesa();
  return (
    <div>
      <p className="tenue">Sesión de {usuario.nombre}. Todo lo que guardaste se conserva.</p>
      <div className="acciones"><button className="btn prim" onClick={onSalir}>Cerrar sesión</button></div>
    </div>
  );
}

// =================================================================== Notificaciones
const AREA = { '3.0': 'Recepción de mercancía', '4.0': 'Inventario', '5.0': 'Conteo semanal' };
const COL_AVISO = [
  { t: 'fecha y hora', v: (a) => <span className="mono">{fechaHora(a.fecha_hora)}</span> },
  { t: 'motivo', v: (a) => <b>{a.motivo}</b> },
  { t: 'mensaje', k: 'mensaje' },
  { t: 'área', v: (a) => AREA[a.proceso] || '—' },
  { t: 'leído', v: (a) => <SiNo v={a.leido} /> },
];
// Pantalla donde se atiende cada aviso (submenú, submódulo, módulo).
const DESTINO_AVISO = {
  'Recepción por validar': ['entrega_lunes', 'inventario.recepcion_de_mercancia', 'inventario'],
  'Conteo por revisar': ['cierre_sabado', 'inventario.conteo_semanal', 'inventario'],
  'Merma por aprobar': ['consultar_ajustes', 'inventario.ajustes_y_aprobacion', 'inventario'],
  'Solicitud por confirmar': ['solicitudes_sucursal', 'inventario.solicitudes_de_mercancia', 'inventario'],
  'Stock bajo': ['consultar_existencias', 'inventario.existencias_y_alertas', 'inventario'],
  'Stock crítico': ['consultar_existencias', 'inventario.existencias_y_alertas', 'inventario'],
};
const EN_LA_APP = { 'Conteo devuelto': 'Corrígelo en la App móvil', 'Recepción devuelta': 'Corrígela en la App móvil' };
// Pendientes: lo que la coordinadora tiene que decidir, agrupado y con la evidencia a la vista. Cada botón abre el registro
// en su submódulo de Inventario, con el panel de la decisión ya abierto.
const IR_A = {
  recepcion: { m: 'inventario', s: 'inventario.recepcion_de_mercancia', x: 'entrega_lunes', panel: 'validar_recepcion', tipo: 'recepcion' },
  ajuste: { m: 'inventario', s: 'inventario.ajustes_y_aprobacion', x: 'consultar_ajustes', panel: 'aprobar_ajuste', tipo: 'ajuste' },
  solicitud: { m: 'inventario', s: 'inventario.solicitudes_de_mercancia', x: 'solicitudes_sucursal', panel: 'confirmar_solicitud', tipo: 'solicitud' },
  existencia: { m: 'inventario', s: 'inventario.existencias_y_alertas', x: 'consultar_existencias', panel: null, tipo: 'existencia' },
};
const CAUSA_AJ = { merma: 'Merma', dano: 'Daño', conteo: 'Conteo' };
function Pendientes() {
  const { ir, elegirEn, abrirPanel } = useMesa();
  const rec = useDatos(() => get('/inventario/recepciones?estado=capturada'), []);
  const aj = useDatos(() => get('/inventario/ajustes?estado=pendiente'), []);
  const sol = useDatos(() => get('/inventario/solicitudes?estado=enviada'), []);
  const rojo = useDatos(() => get('/inventario/existencias?alerta=1'), []);
  const abrir = (k, r) => { const d = IR_A[k]; elegirEn(d.m, d.tipo, r); ir(d.x, d.s, d.m); if (d.panel) abrirPanel({ clave: d.s, id: d.panel }); };
  const criticos = (rojo.datos || []).filter((e) => e.semaforo === 'critico');
  const total = (rec.datos || []).length + (aj.datos || []).length + (sol.datos || []).length;
  const grupo = (titulo, filas, fila) => (filas && filas.length ? <div className="pend-grupo"><h3>{titulo}<span>{filas.length}</span></h3>{filas.slice(0, 8).map(fila)}{filas.length > 8 && <p className="cuenta">y {filas.length - 8} más</p>}</div> : null);
  if (!rec.datos || !aj.datos || !sol.datos) return <p className="vacio">Cargando pendientes…</p>;
  return (
    <section className="pendientes">
      <p className="pend-lead">{total ? `${total} ${total === 1 ? 'cosa espera' : 'cosas esperan'} tu revisión. Lo más antiguo va primero.` : 'No tienes nada pendiente de revisar.'}</p>
      {grupo('Entregas por validar', [...rec.datos].reverse(), (r) => (
        <div key={r.id_recepcion} className="pend-fila">
          <div><b>{r.sucursal} · entrega del {fechaCorta(r.fecha_hora)}</b><p>Capturó {r.nutriologo} · {Number(r.diferencias) ? <span className="dif">{r.diferencias} {Number(r.diferencias) === 1 ? 'diferencia' : 'diferencias'}</span> : 'sin diferencias'} · {r.fotos} {Number(r.fotos) === 1 ? 'foto' : 'fotos'}</p></div>
          <button className="btn prim chico" onClick={() => abrir('recepcion', r)}>Revisar y validar</button>
        </div>
      ))}
      {grupo('Ajustes de stock por aprobar', [...aj.datos].reverse(), (a) => (
        <div key={a.id_movimiento} className={'pend-fila' + (a.foto ? ' con-foto' : '')}>
          {a.foto && <img src={a.foto} alt={'Foto del conteo de ' + a.producto} />}
          <div><b>{a.producto} · {a.sucursal}</b><p>{a.causa === 'conteo' && a.stock_fisico !== null && a.stock_fisico !== undefined ? `Conteo del ${fechaCorta(a.fecha_cierre)}: había ${a.stock_sistema} en el sistema y se contaron ${a.stock_fisico}` : `${CAUSA_AJ[a.causa]} registrada por ${a.registro}${a.motivo ? ': «' + a.motivo + '»' : ''}`} · <span className={a.cantidad < 0 ? 'dif' : 'mas'}>{a.cantidad > 0 ? '+' : ''}{a.cantidad}</span></p></div>
          <button className="btn chico" onClick={() => abrir('ajuste', a)}>{a.foto ? 'Ver foto y decidir' : 'Decidir'}</button>
        </div>
      ))}
      {grupo('Solicitudes por confirmar', [...sol.datos].reverse(), (x) => (
        <div key={x.id_solicitud} className="pend-fila">
          <div><b>{x.sucursal} pide {x.piezas} {Number(x.piezas) === 1 ? 'pieza' : 'piezas'} de {x.productos} {Number(x.productos) === 1 ? 'producto' : 'productos'}</b><p>Envió {x.nutriologo} el {fechaCorta(x.fecha_hora)}</p></div>
          <button className="btn chico" onClick={() => abrir('solicitud', x)}>Revisar y confirmar</button>
        </div>
      ))}
      {grupo('Productos en rojo', criticos, (e) => (
        <div key={e.id_sucursal + '-' + e.id_producto} className="pend-fila">
          <div><b>{e.producto} · {e.sucursal}</b><p>Quedan {e.stock_actual}; el mínimo es {e.stock_minimo}.</p></div>
          <button className="btn chico" onClick={() => abrir('existencia', e)}>Ver existencias</button>
        </div>
      ))}
    </section>
  );
}

function ConsultarAvisos() {
  const [f, setF] = useState({ no_leidos: '' });
  const [aviso, setAviso] = useElegido('aviso');
  const [ejecutar] = useAccion();
  const { ir, usuario } = useMesa();
  const d = useDatos(() => get('/nucleo/avisos' + qs(f)), [f.no_leidos]);
  const leer = (a) => { if (!a.leido) ejecutar(() => post(`/nucleo/avisos/${a.id_aviso}/leido`)); };
  const puede = (dest) => dest && (usuario.permisos || []).includes(dest[1]);
  const atender = {
    t: '', clase: () => 'col-acciones',
    v: (a) => {
      const dest = DESTINO_AVISO[a.motivo];
      if (puede(dest)) return <button type="button" className="btn chico" onClick={(e) => { e.stopPropagation(); leer(a); ir(...dest); }}>Ir a revisar</button>;
      return EN_LA_APP[a.motivo] ? <span className="ayuda">{EN_LA_APP[a.motivo]}</span> : null;
    },
  };
  const conPendientes = (usuario.permisos || []).includes('inventario.ajustes_y_aprobacion') && !soloConsulta(usuario, 'inventario.ajustes_y_aprobacion');
  return (
    <div>
      {conPendientes && <Pendientes />}
      {conPendientes && <h3 className="avisos-titulo">Avisos recibidos</h3>}
      <Filtros campos={[{ k: 'no_leidos', t: 'mostrar', tipo: 'select', vacio: 'Todos los avisos', opciones: [['1', 'Solo los no leídos']] }]} valores={f} cambiar={setF} />
      <Libro columnas={[...COL_AVISO, atender]} filas={d.datos} clave={(a) => a.id_aviso} elegido={aviso && aviso.id_aviso}
        onElegir={(a) => { setAviso(a); leer(a); }} vacio="No tienes avisos." />
      <p className="aclaracion">Al abrir un aviso se marca como leído. «Ir a revisar» lleva a la pantalla donde se atiende.</p>
    </div>
  );
}
function AvisosCoordinadora() {
  return <NotaSistema que="La coordinadora recibe un aviso automáticamente cuando hay algo pendiente de revisar:"
    pasos={['Una entrega de mercancía por validar.', 'Una merma o un daño por aprobar.', 'Un conteo del sábado con diferencias o una solicitud de mercancía por confirmar.']} />;
}
function AvisosNutriologo() {
  return <NotaSistema que="El nutriólogo recibe un aviso automáticamente cuando:"
    pasos={['Un producto de su sucursal llega a su stock mínimo o a su punto crítico.', 'Un producto de su sucursal está próximo a vencer.', 'La coordinadora le devuelve un conteo o una entrega para corregir.']} />;
}
function MarcarLeido() {
  return (
    <EnUso tipo="aviso" etiqueta="aviso" ident="id_aviso" clave={(a) => a.id_aviso} texto={(a) => `${a.motivo}: ${a.mensaje}`}
      cargar={() => get('/nucleo/avisos?no_leidos=1')} columnas={COL_AVISO}>
      {(a, setA) => (
        <div>
          <div className="datos"><div className="campo fijo">leído<div className="valor">{a.leido ? 'sí (ya estaba leído)' : 'sí'}</div></div></div>
          <div className="acciones"><Accion texto="Marcar como leído" exito="Aviso marcado como leído." hacer={() => post(`/nucleo/avisos/${a.id_aviso}/leido`)} despues={() => setA({ ...a, leido: 1 })} /></div>

        </div>
      )}
    </EnUso>
  );
}
function HistorialAvisos() {
  const l = useListas();
  const [f, setF] = useState({});
  const d = useDatos(() => get('/nucleo/avisos/historial' + qs(f)), [f.id_usuario, f.proceso]);
  return (
    <div>
      <Filtros campos={[{ k: 'id_usuario', t: 'destinatario', tipo: 'select', vacio: 'Todos', opciones: opciones(l.usuarios, 'id_usuario', 'nombre_completo') },
        { k: 'proceso', t: 'área', tipo: 'select', vacio: 'Todas', opciones: Object.entries(AREA) }]} valores={f} cambiar={setF} />
      <Libro columnas={[{ t: 'destinatario', k: 'destinatario' }, ...COL_AVISO]} filas={d.datos} clave={(a) => a.id_aviso} limite={150} />

    </div>
  );
}

// =================================================================== Usuarios y roles
const COL_USR = [
  { t: 'nombre completo', v: (u) => <b>{u.nombre_completo}</b> },
  { t: 'correo', k: 'correo' },
  { t: 'rol', v: (u) => ROLES[u.rol] || u.rol },
  { t: 'sucursal', v: (u) => u.sucursal || '—' },
  { t: 'activo', v: (u) => <SiNo v={u.activo} /> },
];
const USUARIO = { tipo: 'usuario', etiqueta: 'usuario', ident: 'usuario', clave: (u) => u.id_usuario, texto: (u) => `${u.nombre_completo} · ${ROLES[u.rol] || u.rol}`, cargar: (t) => get('/nucleo/usuarios' + qs({ texto: t })), columnas: COL_USR, buscar: 'nombre o correo' };
function ConsultarUsuarios() {
  const l = useListas();
  const [f, setF] = useState({});
  const [u, setU] = useElegido('usuario');
  const d = useDatos(() => get('/nucleo/usuarios' + qs(f)), [f.texto, f.id_rol, f.id_sucursal, f.activo]);
  return (
    <div>
      <Filtros valores={f} cambiar={setF} campos={[
        { k: 'texto', t: 'nombre o correo' },
        { k: 'id_rol', t: 'rol', tipo: 'select', vacio: 'Todos', opciones: opciones(l.roles, 'id_rol', (r) => ROLES[r.nombre]) },
        { k: 'id_sucursal', t: 'sucursal', tipo: 'select', vacio: 'Todas', opciones: opciones(l.sucursales, 'id_sucursal', 'nombre') },
        { k: 'activo', t: 'activo', tipo: 'select', vacio: 'Todos', opciones: [['1', 'Activos'], ['0', 'Dados de baja']] }]} />
      <Libro columnas={COL_USR} filas={d.datos} clave={(x) => x.id_usuario} elegido={u && u.id_usuario} onElegir={setU} />
    </div>
  );
}
const camposUsuario = (l) => [
  { k: 'nombre_completo', t: 'nombre completo' },
  { k: 'correo', t: 'correo', tipo: 'correo' },
  { k: 'id_rol', t: 'rol', tipo: 'select', opciones: opciones(l.roles, 'id_rol', (r) => ROLES[r.nombre]) },
  { k: 'id_sucursal', t: 'sucursal', tipo: 'select', vacio: 'Sin sucursal', opciones: opciones(l.sucursales, 'id_sucursal', 'nombre'), confirmar: true },
];
function AltaUsuario() {
  const l = useListas();
  const { elegir } = useMesa();
  return <Forma id={['id_usuario', null]} boton="Dar de alta usuario" exito="Usuario dado de alta." clave="alta"
    campos={[...camposUsuario(l).slice(0, 2), { k: 'contrasena', t: 'contraseña temporal', tipo: 'clave', ayuda: 'Al menos 8 caracteres.' }, ...camposUsuario(l).slice(2),
      { t: 'fecha de alta', der: true, v: fechaCorta(hoyTxt()) }, { t: 'debe cambiarla al entrar', fijo: 'sí' }]}
    onEnviar={(v) => post('/nucleo/usuarios', v)} despues={(r, v, setV) => { elegir('usuario', { ...v, id_usuario: r.id_usuario, activo: 1 }); setV({}); limpiarListas(); }} />;
}
function ModificarUsuario() {
  const l = useListas();
  return (
    <EnUso {...USUARIO}>
      {(u, setU) => <Forma id={['id_usuario', u.id_usuario]} clave={u.id_usuario} inicial={u} boton="Guardar cambios" exito="Usuario modificado."
        campos={camposUsuario(l)} onEnviar={(v) => put(`/nucleo/usuarios/${u.id_usuario}`, v)} despues={(r, v) => setU({ ...u, ...v })} />}
    </EnUso>
  );
}
function Restablecer() {
  const [temporal, setTemporal] = useState(null);
  return (
    <EnUso {...USUARIO}>
      {(u) => (
        <div>
          <Forma id={['id_usuario', u.id_usuario]} clave={u.id_usuario} boton="Restablecer contraseña" exito="Contraseña restablecida."
            campos={[{ k: 'contrasena', t: 'contraseña temporal', tipo: 'texto', opcional: true, ayuda: 'Si la dejas vacía, el sistema genera una.' }, { t: 'debe cambiarla al entrar', fijo: 'sí' }]}
            nota="La persona la cambia al entrar, en Cambiar contraseña."
            onEnviar={(v) => post(`/nucleo/usuarios/${u.id_usuario}/restablecer`, quitarVacios(v))} despues={(r, v, setV) => { setTemporal(r.temporal); setV({}); }} />
          {temporal && <p className="aclaracion" style={{ fontStyle: 'normal' }}>Contraseña temporal para {u.nombre_completo}: <b className="mono">{temporal}</b></p>}
        </div>
      )}
    </EnUso>
  );
}
function BajaUsuario() {
  return (
    <EnUso {...USUARIO}>
      {(u, setU) => (
        <div>
          <div className="datos"><div className="campo fijo">Estado actual<div className="valor">{u.activo ? 'Activo' : 'Dado de baja'}</div></div></div>
          <div className="acciones"><Accion peligro={!!u.activo} texto={u.activo ? 'Dar de baja usuario' : 'Reactivar usuario'} exito={u.activo ? 'Usuario dado de baja.' : 'Usuario reactivado.'}
            hacer={() => post(`/nucleo/usuarios/${u.id_usuario}/activo`)} despues={() => setU({ ...u, activo: u.activo ? 0 : 1 })} /></div>
          <p className="aclaracion">Un usuario con historial no se borra.</p>
        </div>
      )}
    </EnUso>
  );
}
function ConsultarRoles() {
  const d = useDatos(() => get('/nucleo/roles'), []);
  const [r, setR] = useElegido('rol');
  return (
    <div>
      <Libro columnas={[{ t: 'nombre', v: (x) => <b>{ROLES[x.nombre] || x.nombre}</b> }, { t: 'descripción', k: 'descripcion' }, { t: 'usuarios activos', k: 'usuarios', num: true }]}
        filas={d.datos} clave={(x) => x.id_rol} elegido={r && r.id_rol} onElegir={setR} />

    </div>
  );
}
function PermisosRol() {
  return (
    <EnUso tipo="rol" etiqueta="rol" ident="id_rol" clave={(x) => x.id_rol} texto={(x) => ROLES[x.nombre] || x.nombre} cargar={() => get('/nucleo/roles')}
      columnas={[{ t: 'nombre', v: (x) => ROLES[x.nombre] || x.nombre }]}>
      {(rol) => <TablaPermisos rol={rol} />}
    </EnUso>
  );
}
function TablaPermisos({ rol }) {
  const d = useDatos(() => get(`/nucleo/roles/${rol.id_rol}/permisos`), [rol.id_rol]);
  return (
    <div>
      <Libro columnas={[{ t: 'secciones a las que tiene acceso', v: (p) => SECCION[p.clave] || p.descripcion }]}
        filas={d.datos} clave={(p) => p.id_permiso} />

    </div>
  );
}

// =================================================================== Sucursales
const COL_SUC = [
  { t: 'nombre', v: (s) => <b>{s.nombre}</b> },
  { t: 'dirección', v: (s) => s.direccion || '—' },
  { t: 'horario', v: (s) => <span className="mono">{hhmm(s.hora_apertura)}–{hhmm(s.hora_cierre)}</span> },
  { t: 'duración de la cita', v: (s) => `${s.duracion_cita_min} min` },
  { t: 'activa', v: (s) => <SiNo v={s.activa} /> },
];
const SUCURSAL = { tipo: 'sucursal', etiqueta: 'sucursal', ident: 'sucursal', clave: (s) => s.id_sucursal, texto: (s) => s.nombre, cargar: () => get('/nucleo/sucursales'), columnas: COL_SUC };
const CAMPOS_SUC = [
  { k: 'nombre', t: 'nombre' }, { k: 'direccion', t: 'dirección', opcional: true },
  { k: 'hora_apertura', t: 'hora de apertura', tipo: 'hora' }, { k: 'hora_cierre', t: 'hora de cierre', tipo: 'hora' },
  { k: 'duracion_cita_min', t: 'duración de la cita (minutos)', tipo: 'numero', min: 10, max: 120 },
];
function ConsultarSucursales() {
  const [f, setF] = useState({});
  const [s, setS] = useElegido('sucursal');
  const d = useDatos(() => get('/nucleo/sucursales' + qs(f)), [f.texto, f.activa]);
  return (
    <div>
      <Filtros valores={f} cambiar={setF} campos={[{ k: 'texto', t: 'nombre' }, { k: 'activa', t: 'activa', tipo: 'select', vacio: 'Todas', opciones: [['1', 'Activas'], ['0', 'Dadas de baja']] }]} />
      <Libro columnas={COL_SUC} filas={d.datos} clave={(x) => x.id_sucursal} elegido={s && s.id_sucursal} onElegir={setS} />
    </div>
  );
}
function AltaSucursal() {
  const { elegir } = useMesa();
  return <Forma id={['id_sucursal', null]} clave="alta" inicial={{ hora_apertura: '08:00', hora_cierre: '20:00', duracion_cita_min: 30 }} boton="Dar de alta sucursal" exito="Sucursal dada de alta."
    campos={CAMPOS_SUC} nota="El horario y la duración definen las horas disponibles para agendar citas."
    onEnviar={(v) => post('/nucleo/sucursales', v)} despues={(r, v, setV) => { elegir('sucursal', { ...v, id_sucursal: r.id_sucursal, activa: 1 }); setV({ hora_apertura: '08:00', hora_cierre: '20:00', duracion_cita_min: 30 }); limpiarListas(); }} />;
}
function ModificarSucursal() {
  return <EnUso {...SUCURSAL}>{(s, setS) => <Forma id={['id_sucursal', s.id_sucursal]} clave={s.id_sucursal} inicial={{ ...s, hora_apertura: hhmm(s.hora_apertura), hora_cierre: hhmm(s.hora_cierre) }}
    boton="Guardar cambios" exito="Sucursal modificada." campos={CAMPOS_SUC} onEnviar={(v) => put(`/nucleo/sucursales/${s.id_sucursal}`, v)} despues={(r, v) => { setS({ ...s, ...v }); limpiarListas(); }} />}</EnUso>;
}
function BajaSucursal() {
  return (
    <EnUso {...SUCURSAL}>
      {(s, setS) => (
        <div>
          <div className="datos"><div className="campo fijo">Estado actual<div className="valor">{s.activa ? 'Activa' : 'Dada de baja'}</div></div></div>
          <div className="acciones"><Accion peligro={!!s.activa} texto={s.activa ? 'Dar de baja sucursal' : 'Reactivar sucursal'} exito="Cambios guardados." hacer={() => post(`/nucleo/sucursales/${s.id_sucursal}/activa`)} despues={() => { setS({ ...s, activa: s.activa ? 0 : 1 }); limpiarListas(); }} /></div>
          <p className="aclaracion">Una sucursal con historial no se borra.</p>
        </div>
      )}
    </EnUso>
  );
}

// =================================================================== Parámetros del sistema
const COL_PAR = [
  { t: 'parámetro', v: (p) => <b>{p.descripcion}</b> },
  { t: 'valor', v: (p) => <b className="mono">{p.valor}</b> },
  { t: 'mínimo y máximo', v: (p) => <span className="mono">{p.minimo}–{p.maximo}</span> },
  { t: 'unidad', k: 'unidad' },
  { t: 'último cambio', v: (p) => (p.modifico ? `${p.modifico}, ${fechaHora(p.fecha_modificacion)}` : '—') },
];
function ConsultarParametros() {
  const d = useDatos(() => get('/nucleo/parametros'), []);
  const [p, setP] = useElegido('parametro');
  return <div><Libro columnas={COL_PAR} filas={d.datos} clave={(x) => x.clave} elegido={p && p.clave} onElegir={setP} />
    <p className="aclaracion">Los cambios se aplican de inmediato.</p></div>;
}
function ModificarParametro() {
  const { usuario } = useMesa();
  return (
    <EnUso tipo="parametro" etiqueta="parámetro" ident="clave" clave={(p) => p.clave} texto={(p) => p.descripcion} cargar={() => get('/nucleo/parametros')} columnas={COL_PAR}>
      {(p, setP) => <Forma clave={p.clave} inicial={{ valor: p.valor }} boton="Guardar valor" exito="Parámetro actualizado."
        campos={[{ k: 'valor', t: `valor (dentro de su mínimo y máximo: ${p.minimo}–${p.maximo} ${p.unidad || ''})`, tipo: 'numero', min: p.minimo, max: p.maximo },
          { t: 'modificado por', der: true, v: usuario.nombre }, { t: 'fecha de modificación', der: true, v: 'al guardar' }]}
        onEnviar={(v) => put(`/nucleo/parametros/${p.clave}`, v)} despues={(r, v) => setP({ ...p, valor: v.valor, modifico: usuario.nombre })} />}
    </EnUso>
  );
}

// =================================================================== Bitácora de acceso
function RegistroAccesos() {
  return <NotaSistema que="Cada vez que alguien consulta o modifica el expediente de un paciente, queda registrado quién lo hizo, cuándo y qué hizo. Puedes revisarlo en Consultar accesos a pacientes." />;
}
function ConsultarAccesos() {
  const l = useListas();
  const [f, setF] = useState({ desde: '', hasta: '' });
  const d = useDatos(() => get('/nucleo/bitacora' + qs(f)), [f.desde, f.hasta, f.id_usuario, f.id_paciente, f.accion]);
  return (
    <div>
      <Filtros valores={f} cambiar={setF} campos={[
        { k: 'desde', t: 'desde', tipo: 'fecha' }, { k: 'hasta', t: 'hasta', tipo: 'fecha' },
        { k: 'id_usuario', t: 'usuario', tipo: 'select', vacio: 'Todos', opciones: opciones(l.usuarios, 'id_usuario', 'nombre_completo') },
        { k: 'id_paciente', t: 'paciente', tipo: 'numero' },
        { k: 'accion', t: 'acción', tipo: 'select', vacio: 'Todas', opciones: [['consulta', 'Consulta'], ['edicion', 'Edición']] }]} />
      <Libro columnas={[{ t: 'fecha y hora', v: (b) => <span className="mono">{fechaHora(b.fecha_hora)}</span> }, { t: 'usuario', k: 'usuario' },
        { t: 'paciente', v: (b) => `${b.nombre} ${b.apellido_paterno}` }, { t: 'acción', v: (b) => <Estado e={b.accion === 'edicion' ? 'pendiente' : 'confirmada'} texto={b.accion === 'edicion' ? 'Edición' : 'Consulta'} /> }]}
        filas={d.datos} clave={(b) => b.id_bitacora} limite={200} />
      <p className="aclaracion">Estos registros no se pueden modificar ni borrar.</p>
    </div>
  );
}

export default {
  'nucleo.inicio_de_sesion': { iniciar_sesion: IniciarSesion, cambiar_contrasena: CambiarContrasena, cerrar_sesion: CerrarSesion },
  'nucleo.notificaciones': { consultar_avisos: ConsultarAvisos, avisos_coordinadora: AvisosCoordinadora, avisos_nutriologo: AvisosNutriologo, marcar_leido: MarcarLeido, historial_avisos: HistorialAvisos },
  'nucleo.usuarios_y_roles': { consultar_usuarios: ConsultarUsuarios, alta_usuario: AltaUsuario, modificar_usuario: ModificarUsuario, restablecer: Restablecer, baja_usuario: BajaUsuario, consultar_roles: ConsultarRoles, permisos_rol: PermisosRol },
  'nucleo.sucursales': { consultar_sucursales: ConsultarSucursales, alta_sucursal: AltaSucursal, modificar_sucursal: ModificarSucursal, baja_sucursal: BajaSucursal },
  'nucleo.parametros_del_sistema': { consultar_parametros: ConsultarParametros, modificar_parametro: ModificarParametro },
  'nucleo.bitacora_de_acceso': { registro_accesos: RegistroAccesos, consultar_accesos: ConsultarAccesos },
};
