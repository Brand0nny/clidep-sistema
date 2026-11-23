// MÓDULO RECEPCIÓN (proceso 1.0): Pacientes · Agenda de citas · Recordatorios y recuperación.
import React, { useEffect, useMemo, useState } from 'react';
import { get, post, put, del, qs } from '../api.js';
import { useDatos, fechaHora, fechaCorta, fechaLarga, hoyTxt, sumarDias, hhmm, nombreP, Estado, EstadoCita } from '../ui.jsx';
import { useMesa, Forma, Accion, Libro, Filtros, EnUso, NotaSistema, SiNo, opciones, useElegido, AccionesFila } from '../motor.jsx';
import { useListas, quitarVacios, PACIENTE, COL_PACIENTE } from './comun.jsx';

const SEXO = [['F', 'Femenino'], ['M', 'Masculino']];
const TURNO = [['matutino', 'Matutino'], ['vespertino', 'Vespertino']];
const diasDesde = (f) => (f ? Math.round((new Date(hoyTxt() + 'T12:00:00') - new Date(String(f).slice(0, 10) + 'T12:00:00')) / 86400000) : null);

// =================================================================== Pacientes
function ConsultarPacientes() {
  const [busqueda] = useElegido('busqueda');            // lo escrito en «Buscar paciente» de la barra
  const [f, setF] = useState({ texto: (busqueda && busqueda.texto) || '', activo: '' });
  useEffect(() => { if (busqueda) setF((x) => ({ ...x, texto: busqueda.texto })); }, [busqueda && busqueda.n]);   // eslint-disable-line react-hooks/exhaustive-deps
  const [p, setP] = useElegido('paciente');
  const d = useDatos(() => get('/recepcion/pacientes' + qs({ texto: f.texto, activo: f.activo || undefined })), [f.texto, f.activo]);
  return (
    <div>
      <Filtros valores={f} cambiar={setF} campos={[{ k: 'texto', t: 'buscar por folio, nombre completo o teléfono', ejemplo: 'CLD-00045 o Lucía Salinas Elizondo' }, { k: 'activo', t: 'activo', tipo: 'select', vacio: 'Activos', opciones: [['0', 'Dados de baja'], ['todos', 'Todos']] }]} />
      <Libro columnas={[...COL_PACIENTE, { t: 'última cita', v: (x) => fechaCorta(x.ultima_cita) }, { t: 'próxima cita', v: (x) => fechaCorta(x.proxima_cita) }, { t: 'activo', v: (x) => <SiNo v={x.activo} /> }]}
        filas={d.datos} clave={(x) => x.id_paciente} elegido={p && p.id_paciente} onElegir={setP} />

    </div>
  );
}
const CAMPOS_FICHA = [
  { k: 'nombre', t: 'nombre(s)' }, { k: 'apellido_paterno', t: 'apellido paterno' }, { k: 'apellido_materno', t: 'apellido materno', opcional: true },
  { k: 'fecha_nacimiento', t: 'fecha de nacimiento', tipo: 'fecha' }, { k: 'sexo', t: 'sexo', tipo: 'select', opciones: SEXO },
  { k: 'ocupacion', t: 'ocupación', opcional: true }, { k: 'turno', t: 'turno', tipo: 'select', vacio: 'Sin turno', opciones: TURNO },
];
function AltaPaciente() {
  const { elegir } = useMesa();
  return <Forma id={['id_paciente', null]} clave="alta" boton="Dar de alta paciente" exito={(r) => `Paciente dado de alta con el folio ${r.folio}.`}
    campos={[...CAMPOS_FICHA.slice(0, 5), { k: 'telefono', t: 'teléfono (WhatsApp)', tipo: 'tel' }, { k: 'correo', t: 'correo', tipo: 'correo', opcional: true },
      { k: 'emergencia_nombre', t: 'contacto de emergencia: nombre', opcional: true }, { k: 'emergencia_telefono', t: 'contacto de emergencia: teléfono', tipo: 'tel', opcional: true },
      ...CAMPOS_FICHA.slice(5), { k: 'canal_captacion', t: 'canal de captación', confirmar: true }, { t: 'fecha de registro', der: true, v: fechaCorta(hoyTxt()) }]}
    nota="Registra al paciente en su primera cita."
    onEnviar={(v) => post('/recepcion/pacientes', quitarVacios(v))} despues={(r, v, setV) => { elegir('paciente', { ...v, id_paciente: r.id_paciente, folio: r.folio, activo: 1, tipo_paciente: 'primera_vez' }); setV({}); }} />;
}
function EditarPaciente({ campos, exito, nota }) {
  return (
    <EnUso {...PACIENTE}>
      {(p, setP) => <Forma id={['id_paciente', p.id_paciente]} clave={p.id_paciente} inicial={p} boton="Guardar cambios" exito={exito} campos={campos} nota={nota}
        onEnviar={(v) => put(`/recepcion/pacientes/${p.id_paciente}`, Object.fromEntries(campos.filter((c) => c.k).map((c) => [c.k, v[c.k] ?? null])))} despues={(r, v) => setP({ ...p, ...v })} />}
    </EnUso>
  );
}
const ModificarPaciente = () => <EditarPaciente campos={CAMPOS_FICHA} exito="Datos del paciente modificados." />;
const ModificarContacto = () => <EditarPaciente exito="Datos de contacto modificados." campos={[{ k: 'telefono', t: 'teléfono', tipo: 'tel' }, { k: 'correo', t: 'correo', tipo: 'correo', opcional: true }]} />;
const ModificarEmergencia = () => <EditarPaciente exito="Contacto de emergencia modificado." campos={[{ k: 'emergencia_nombre', t: 'nombre' }, { k: 'emergencia_telefono', t: 'teléfono', tipo: 'tel' }]} />;
function Colaborador() {
  return (
    <EnUso {...PACIENTE}>
      {(p, setP) => (
        <Forma id={['id_paciente', p.id_paciente]} clave={p.id_paciente} inicial={{ convenio: p.convenio || '' }} boton={p.es_colaborador ? 'Quitar como colaborador' : 'Marcar como colaborador'}
          exito="Cambios guardados." campos={[{ t: 'es colaborador', fijo: p.es_colaborador ? 'Sí' : 'No' }, ...(p.es_colaborador ? [] : [{ k: 'convenio', t: 'convenio', confirmar: true }])]}
          onEnviar={(v) => post(`/recepcion/pacientes/${p.id_paciente}/colaborador`, v)} despues={(r, v) => setP({ ...p, es_colaborador: r.es_colaborador ? 1 : 0, convenio: r.es_colaborador ? v.convenio : null })} />
      )}
    </EnUso>
  );
}
function BajaPaciente() {
  return (
    <EnUso {...PACIENTE} cargar={(t) => get('/recepcion/pacientes' + qs({ texto: t, activo: 'todos' }))}>
      {(p, setP) => (
        <div>
          <div className="datos"><div className="campo fijo">Estado actual<div className="valor">{p.activo ? 'Activo' : 'Dado de baja'}</div></div></div>
          <div className="acciones"><Accion peligro={!!p.activo} texto={p.activo ? 'Dar de baja paciente' : 'Reactivar paciente'} exito="Cambios guardados." hacer={() => post(`/recepcion/pacientes/${p.id_paciente}/activo`)} despues={() => setP({ ...p, activo: p.activo ? 0 : 1 })} /></div>
          <p className="aclaracion">Un paciente dado de baja deja de aparecer en la agenda, los recordatorios y la recuperación. Su expediente se conserva.</p>
        </div>
      )}
    </EnUso>
  );
}
function EliminarPaciente() {
  return (
    <EnUso {...PACIENTE}>
      {(p, setP) => (
        <div>
          <div className="acciones"><Accion peligro texto="Eliminar paciente registrado por error" confirmar={`¿Eliminar a ${nombreP(p)}? Se borran también sus citas y recordatorios.`}
            exito="Paciente eliminado." hacer={() => del(`/recepcion/pacientes/${p.id_paciente}`)} despues={() => setP(null)} /></div>
          <p className="aclaracion">Solo se puede eliminar si nunca tuvo consulta; se borran también sus citas y recordatorios. Si ya tuvo consultas, dalo de baja.</p>
        </div>
      )}
    </EnUso>
  );
}
function TipoPaciente() {
  const [p] = useElegido('paciente');
  const par = useDatos(() => get('/nucleo/parametros'), []);
  const dias = par.datos && (par.datos.find((x) => x.clave === 'dias_abandono') || {}).valor;
  return (
    <NotaSistema que="El tipo de cada paciente se asigna automáticamente según sus citas y consultas:"
      pasos={['Primera vez: todavía no ha tenido consulta.', 'Seguimiento: ya tuvo al menos una consulta.', `Abandono: no tiene cita próxima y lleva más de ${dias || 'los'} días sin venir.`]}>
      {p && <div className="en-uso"><span className="en-uso-etq">Seleccionado</span><span className="que">{nombreP(p)}</span>{p.tipo_paciente && <Estado e={p.tipo_paciente} />}</div>}
    </NotaSistema>
  );
}

// =================================================================== Agenda de citas
function useSucursal() {
  const { usuario } = useMesa();
  const l = useListas();
  const [s, setS] = useState(usuario.id_sucursal || '');
  const efectiva = usuario.id_sucursal || s || (l.sucursales[0] && l.sucursales[0].id_sucursal) || '';
  return [efectiva, setS, !usuario.id_sucursal, l];
}
const estadoCita = (c) => (c.id_consulta ? <Estado e="atendida" texto="Atendida" /> : <EstadoCita e={c.estado} />);
const COL_CITA = [
  { t: 'hora', v: (c) => <b className="mono">{hhmm(c.hora)}</b> },
  { t: 'paciente', v: (c) => <span><b>{nombreP(c)}</b> {c.tipo_paciente && <Estado e={c.tipo_paciente} />}</span> },
  { t: 'nutriólogo', k: 'nutriologo' },
  { t: 'estado', v: estadoCita },
  { t: 'qué se aplica', v: (c) => (c.aplica_producto ? (c.aplica_producto.includes(`${Number(c.aplica_dosis)} mg`) ? c.aplica_producto : `${c.aplica_producto} · ${Number(c.aplica_dosis)} mg`) : '—') },
  { t: 'recordatorio', v: (c) => (c.estado_recordatorio ? <Estado e={c.estado_recordatorio} texto={c.estado_recordatorio === 'pendiente' ? 'Pendiente' : 'Enviado'} /> : '—') },
];
// Agenda del día: como la agenda de papel del mostrador, una columna por nutriólogo y una línea amarilla en la hora actual.
// «Lista» muestra las mismas citas en tabla.
const POR_HORA = 60;                                   // alto de una hora en la agenda, en píxeles
const minutos = (h) => { const [a, b] = String(h).split(':'); return Number(a) * 60 + Number(b); };
function AgendaDia() {
  const [suc, setSuc, elige, l] = useSucursal();
  const { accionesFila } = useMesa();
  const [f, setF] = useState({ fecha: hoyTxt(), id_usuario: '', estado: '' });
  const [vista, setVista] = useState('agenda');
  const [cita, setCita] = useElegido('cita');
  const [, setPac] = useElegido('paciente');
  const d = useDatos(() => (suc ? get('/recepcion/citas' + qs({ ...f, id_sucursal: suc })) : Promise.resolve([])), [suc, f.fecha, f.id_usuario, f.estado]);
  const citas = d.datos || [];
  const elegir = (c) => { setCita(c); setPac(c); };
  const vivas = citas.filter((c) => c.estado !== 'cancelada');
  // Cada cita cuenta en un solo grupo, así la suma siempre cuadra con el total.
  const grupo = (c) => (c.id_consulta ? 'atendida' : c.estado);
  const cuantas = (g) => vivas.filter((c) => grupo(c) === g).length;
  const partes = [
    [cuantas('atendida'), 'atendida', 'atendidas'],
    [cuantas('confirmada'), 'confirmada', 'confirmadas'],
    [cuantas('pendiente'), 'sin confirmar', 'sin confirmar', true],
    [cuantas('no_asistio'), 'no asistió', 'no asistieron'],
    [citas.length - vivas.length, 'cancelada', 'canceladas'],
  ].filter(([n]) => n > 0);
  return (
    <div>
      <Filtros valores={{ ...f, id_sucursal: suc }} cambiar={(v) => { if (elige && v.id_sucursal !== suc) setSuc(v.id_sucursal); setF(v); }} campos={[
        { k: 'fecha', t: 'fecha', tipo: 'fecha', dias: true },
        ...(elige ? [{ k: 'id_sucursal', t: 'sucursal', tipo: 'select', opciones: opciones(l.sucursales, 'id_sucursal', 'nombre') }] : []),
        { k: 'id_usuario', t: 'nutriólogo', tipo: 'select', vacio: 'Todos', opciones: opciones(l.nutriologos.filter((n) => Number(n.id_sucursal) === Number(suc)), 'id_usuario', 'nombre_completo') },
        { k: 'estado', t: 'estado', tipo: 'select', vacio: 'Todos', opciones: [['pendiente', 'Sin confirmar'], ['confirmada', 'Confirmada'], ['cancelada', 'Cancelada'], ['no_asistio', 'No asistió']] }]} />
      <div className="agenda-cab">
        <p><b>{fechaLarga(f.fecha).replace(/^./, (x) => x.toUpperCase())}</b>{d.datos && <span> — {vivas.length === 1 ? '1 cita' : `${vivas.length} citas`}{partes.length > 0 && ': '}{partes.map(([n, uno, varios, fuerte], i) => <React.Fragment key={uno}>{i > 0 && (i === partes.length - 1 ? ' y ' : ', ')}{fuerte ? <b>{n} {n === 1 ? uno : varios}</b> : `${n} ${n === 1 ? uno : varios}`}</React.Fragment>)}.</span>}</p>
        <div className="vista-sel" role="group" aria-label="Forma de ver la agenda">
          <button className={vista === 'agenda' ? 'activa' : ''} onClick={() => setVista('agenda')}>Por nutriólogo</button>
          <button className={vista === 'lista' ? 'activa' : ''} onClick={() => setVista('lista')}>Lista</button>
        </div>
      </div>
      {vista === 'lista'
        ? <Libro columnas={COL_CITA} filas={d.datos} clave={(c) => c.id_cita} elegido={cita && cita.id_cita} onElegir={elegir} vacio="No hay citas ese día." />
        : <Columnas citas={f.estado === 'cancelada' ? citas : vivas} fecha={f.fecha} sucursal={l.sucursales.find((x) => Number(x.id_sucursal) === Number(suc))}
            nutriologos={l.nutriologos.filter((n) => Number(n.id_sucursal) === Number(suc) && (!f.id_usuario || Number(n.id_usuario) === Number(f.id_usuario)))}
            elegida={cita && cita.id_cita} elegir={elegir} acciones={accionesFila} cargando={!d.datos} />}
    </div>
  );
}
function Columnas({ citas, fecha, sucursal, nutriologos, elegida, elegir, acciones, cargando }) {
  if (cargando) return <p className="vacio">Cargando…</p>;
  const dur = Number((sucursal && sucursal.duracion_cita_min) || 45);
  const horas = citas.map((c) => minutos(c.hora));
  const desde = Math.floor(Math.min(minutos((sucursal && sucursal.hora_apertura) || '09:00'), ...horas) / 60) * 60;
  const hasta = Math.ceil(Math.max(minutos((sucursal && sucursal.hora_cierre) || '19:00'), ...horas.map((h) => h + dur)) / 60) * 60;
  const y = (m) => ((m - desde) / 60) * POR_HORA;
  const ahora = new Date();
  const mAhora = ahora.getHours() * 60 + ahora.getMinutes();
  const esHoy = fecha === hoyTxt() && mAhora >= desde && mAhora <= hasta;
  // Una columna por nutriólogo de la sucursal (y por cualquiera que tenga cita ese día aunque ya no esté en la lista).
  const cols = [...nutriologos.map((n) => ({ id: Number(n.id_usuario), nombre: n.nombre_completo }))];
  for (const c of citas) if (!cols.some((x) => x.id === Number(c.id_usuario))) cols.push({ id: Number(c.id_usuario), nombre: c.nutriologo });
  if (!cols.length) return <p className="vacio">No hay nutriólogos en esta sucursal.</p>;
  const alto = y(hasta);
  return (
    <div className="agenda" style={{ '--cols': cols.length }}>
      <div className="agenda-esq" />
      {cols.map((n) => <div key={n.id} className="agenda-nutri">{n.nombre}<span>{citas.filter((c) => Number(c.id_usuario) === n.id).length || 'sin'} citas</span></div>)}
      <div className="agenda-horas" style={{ height: alto }}>
        {Array.from({ length: (hasta - desde) / 60 + 1 }, (_, i) => <span key={i} style={{ top: i * POR_HORA }}>{`${(desde / 60) + i}:00`}</span>)}
      </div>
      {cols.map((n) => (
        <div key={n.id} className="agenda-col" style={{ height: alto, backgroundSize: `100% ${POR_HORA}px` }}>
          {citas.filter((c) => Number(c.id_usuario) === n.id).map((c) => {
            const estado = c.id_consulta ? 'atendida' : c.estado;
            const acc = acciones ? acciones(c) : [];
            return (
              <div key={c.id_cita} className={'cita-bloque c-' + estado + (elegida === c.id_cita ? ' elegida' : '')} style={{ top: y(minutos(c.hora)) + 2, minHeight: Math.max(58, (dur / 60) * POR_HORA - 4) }} onClick={() => elegir(c)}>
                <div className="cita-txt">
                  <b>{nombreP(c)}</b>
                  <span>{hhmm(c.hora)} · {c.aplica_producto ? (c.aplica_producto.includes(`${Number(c.aplica_dosis)} mg`) ? c.aplica_producto : `${c.aplica_producto} ${Number(c.aplica_dosis)} mg`) : c.tipo_paciente === 'primera_vez' ? 'primera vez' : 'consulta'} · {c.id_consulta ? 'atendida' : <EstadoCita e={c.estado} />}</span>
                </div>
                {acc.length > 0 && <div onClick={(e) => e.stopPropagation()}><AccionesFila fila={c} acciones={acc} elegir={() => elegir(c)} /></div>}
              </div>
            );
          })}
        </div>
      ))}
      {esHoy && <div className="agenda-ahora" style={{ top: `calc(var(--cab-agenda) + ${y(mAhora)}px)` }}><span>{`${ahora.getHours()}:${String(ahora.getMinutes()).padStart(2, '0')}`}</span></div>}
    </div>
  );
}
function CitasPaciente() {
  return (
    <EnUso {...PACIENTE}>
      {(p) => <TablaCitasPaciente p={p} />}
    </EnUso>
  );
}
function TablaCitasPaciente({ p }) {
  const d = useDatos(() => get(`/recepcion/pacientes/${p.id_paciente}/citas`), [p.id_paciente]);
  const [cita, setCita] = useElegido('cita');
  const hoy = hoyTxt();
  const futuras = (d.datos || []).filter((c) => c.fecha >= hoy && ['pendiente', 'confirmada'].includes(c.estado) && !c.id_consulta);
  const proxima = futuras.length ? futuras[futuras.length - 1] : null;
  return (
    <div>
      <div className="datos" style={{ marginBottom: 16 }}>
        <div className="campo derivado">citas anteriores<div className="valor">{(d.datos || []).filter((c) => c.fecha < hoy).length}</div></div>
        <div className="campo derivado">próxima cita<div className="valor">{proxima ? `${fechaCorta(proxima.fecha)} ${hhmm(proxima.hora)}` : '—'}</div></div>
      </div>
      <Libro columnas={[{ t: 'fecha', v: (c) => <span className="mono">{fechaCorta(c.fecha)}</span> }, COL_CITA[0], COL_CITA[2], COL_CITA[3]]} filas={d.datos} clave={(c) => c.id_cita} elegido={cita && cita.id_cita} onElegir={(c) => setCita({ ...c, ...p })} vacio="Sin citas." />

    </div>
  );
}
function horarios(s) {
  if (!s) return [];
  const a = (h) => { const [x, y] = String(h).split(':'); return Number(x) * 60 + Number(y); };
  const out = []; const dur = Number(s.duracion_cita_min) || 30;
  for (let m = a(s.hora_apertura); m + dur <= a(s.hora_cierre); m += dur) out.push(`${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`);
  return out;
}
function Agendar() {
  const [suc, setSuc, elige, l] = useSucursal();
  const s = l.sucursales.find((x) => Number(x.id_sucursal) === Number(suc));
  const [, setCita] = useElegido('cita');
  return (
    <EnUso {...PACIENTE}>
      {(p) => (
        <Forma id={['id_cita', null]} clave={p.id_paciente + '-' + suc} inicial={{ fecha: hoyTxt() }} boton="Agendar cita" exito="Cita agendada; su recordatorio quedó pendiente."
          campos={[
            { t: 'paciente', fijo: nombreP(p) },
            elige ? null : { t: 'sucursal', fijo: s ? s.nombre : suc },
            { k: 'id_usuario', t: 'nutriólogo', tipo: 'select', opciones: opciones(l.nutriologos.filter((n) => Number(n.id_sucursal) === Number(suc)), 'id_usuario', 'nombre_completo') },
            { k: 'fecha', t: 'fecha', tipo: 'fecha', min: hoyTxt() },
            { k: 'hora', t: `hora (según el horario de la sucursal${s ? `: ${hhmm(s.hora_apertura)}–${hhmm(s.hora_cierre)}` : ''})`, tipo: 'select', opciones: horarios(s).map((h) => [h, h]) },
            { t: 'estado inicial', fijo: 'Sin confirmar' }]}
          extra={elige ? <div className="filtros" style={{ marginTop: 14 }}><label className="campo"><span>Sucursal</span><select value={suc} onChange={(e) => setSuc(e.target.value)}>{l.sucursales.map((x) => <option key={x.id_sucursal} value={x.id_sucursal}>{x.nombre}</option>)}</select></label></div> : null}
          onEnviar={(v) => post('/recepcion/citas', { ...v, id_paciente: p.id_paciente, id_sucursal: suc })}
          despues={(r, v) => setCita({ ...p, id_cita: r.id_cita, fecha: v.fecha, hora: v.hora, estado: 'pendiente', id_sucursal: suc })} />
      )}
    </EnUso>
  );
}
// Cita en uso: se elige de la agenda de una fecha.
function CitaEnUso({ children, filtro }) {
  const [suc] = useSucursal();
  const [fecha, setFecha] = useState(hoyTxt());
  const [cita] = useElegido('cita');
  return (
    <div>
      {!cita && <div className="filtros"><label className="campo">fecha de la agenda<input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></label></div>}
      <EnUso tipo="cita" etiqueta="cita" ident="id_cita" clave={(c) => c.id_cita} deps={[fecha, suc]}
        texto={(c) => `${nombreP(c)} · ${fechaCorta(c.fecha)} ${hhmm(c.hora)}${c.nutriologo ? ' · ' + c.nutriologo : ''}`}
        cargar={() => get('/recepcion/citas' + qs({ fecha, id_sucursal: suc })).then((x) => (filtro ? x.filter(filtro) : x))} columnas={COL_CITA}>
        {children}
      </EnUso>
    </div>
  );
}
function QueSeAplica() {
  const [cita] = useElegido('cita');
  return (
    <NotaSistema que="Cada cita muestra el medicamento y la dosis que le corresponden al paciente según el tratamiento que le asignó su nutriólogo.">
      {cita && <div className="en-uso"><span className="en-uso-etq">Cita seleccionada</span><span className="que">{nombreP(cita)}</span>
        <span>{cita.aplica_producto ? `${cita.aplica_producto} (${Number(cita.aplica_dosis)} mg)` : 'Sin tratamiento vigente'}</span></div>}
    </NotaSistema>
  );
}
function CambioEstado({ estado, texto, exito, nota, filtro }) {
  return (
    <CitaEnUso filtro={filtro}>
      {(c, setC) => (
        <div>
          <div className="datos"><div className="campo fijo">Estado<div className="valor"><EstadoCita e={c.estado} />&nbsp;→&nbsp;<EstadoCita e={estado} /></div></div></div>
          <div className="acciones"><Accion peligro={estado !== 'confirmada'} texto={texto} exito={exito} hacer={() => post(`/recepcion/citas/${c.id_cita}/estado`, { estado })} despues={() => setC({ ...c, estado })} /></div>
          {nota && <p className="aclaracion">{nota}</p>}
        </div>
      )}
    </CitaEnUso>
  );
}
const abierta = (c) => ['pendiente', 'confirmada'].includes(c.estado) && !c.id_consulta;
const ConfirmarCita = () => <CambioEstado estado="confirmada" texto="Confirmar cita" exito="Cita confirmada." filtro={(c) => c.estado === 'pendiente' && !c.id_consulta} />;
const CancelarCita = () => <CambioEstado estado="cancelada" texto="Cancelar cita" exito="Cita cancelada." filtro={abierta} />;
const NoAsistio = () => <CambioEstado estado="no_asistio" texto="Marcar no asistió" exito="Cita marcada como no asistida." filtro={abierta} nota="Solo después de la hora de la cita." />;
function Reagendar() {
  const [suc] = useSucursal();
  const l = useListas();
  const s = l.sucursales.find((x) => Number(x.id_sucursal) === Number(suc));
  return (
    <CitaEnUso filtro={abierta}>
      {(c, setC) => (
        <Forma id={['id_cita', c.id_cita]} clave={c.id_cita} inicial={{ fecha: c.fecha, hora: hhmm(c.hora), id_usuario: c.id_usuario }} boton="Reagendar cita" exito="Cita reagendada; su recordatorio vuelve a quedar pendiente."
          campos={[{ k: 'fecha', t: 'fecha nueva', tipo: 'fecha', min: hoyTxt() }, { k: 'hora', t: 'hora nueva', tipo: 'select', opciones: horarios(s).map((h) => [h, h]) },
            { k: 'id_usuario', t: 'nutriólogo', tipo: 'select', opciones: opciones(l.nutriologos.filter((n) => Number(n.id_sucursal) === Number(suc)), 'id_usuario', 'nombre_completo') }]}
          onEnviar={(v) => put(`/recepcion/citas/${c.id_cita}`, v)} despues={(r, v) => setC({ ...c, ...v, estado: 'pendiente' })} />
      )}
    </CitaEnUso>
  );
}

// =================================================================== Recordatorios y recuperación
const COL_REC = [
  { t: 'cita', v: (r) => <span className="mono">{fechaCorta(r.fecha)} {hhmm(r.hora)}</span> },
  { t: 'paciente', v: (r) => <b>{nombreP(r)}</b> },
  { t: 'teléfono', k: 'telefono', clase: () => 'nowrap' },
  { t: 'nutriólogo', k: 'nutriologo' },
  { t: 'estado', v: (r) => <Estado e={r.estado} texto={r.estado === 'pendiente' ? 'Pendiente' : 'Enviado'} /> },
  { t: 'fecha de envío', v: (r) => (r.fecha_envio ? fechaHora(r.fecha_envio) : '—') },
];
function ConsultarRecordatorios() {
  const [suc, setSuc, elige, l] = useSucursal();
  const [f, setF] = useState({ fecha: sumarDias(hoyTxt(), 1), estado: '' });
  const [r, setR] = useElegido('recordatorio');
  const d = useDatos(() => get('/recepcion/recordatorios' + qs({ ...f, id_sucursal: suc })), [suc, f.fecha, f.estado]);
  return (
    <div>
      <Filtros valores={{ ...f, id_sucursal: suc }} cambiar={(v) => { if (elige && v.id_sucursal !== suc) setSuc(v.id_sucursal); setF(v); }} campos={[
        { k: 'fecha', t: 'fecha de la cita', tipo: 'fecha' },
        ...(elige ? [{ k: 'id_sucursal', t: 'sucursal', tipo: 'select', opciones: opciones(l.sucursales, 'id_sucursal', 'nombre') }] : []),
        { k: 'estado', t: 'estado', tipo: 'select', vacio: 'Todos', opciones: [['pendiente', 'Pendiente'], ['enviado', 'Enviado']] }]} />
      <Libro columnas={COL_REC} filas={d.datos} clave={(x) => x.id_recordatorio} elegido={r && r.id_recordatorio} onElegir={setR} vacio="No hay citas con recordatorio ese día." />

    </div>
  );
}
function RecordatorioEnUso({ children }) {
  const [suc] = useSucursal();
  const [fecha, setFecha] = useState(sumarDias(hoyTxt(), 1));
  const [r] = useElegido('recordatorio');
  return (
    <div>
      {!r && <div className="filtros"><label className="campo">fecha de la cita<input type="date" value={fecha} onChange={(e) => setFecha(e.target.value)} /></label></div>}
      <EnUso tipo="recordatorio" etiqueta="recordatorio" ident="id_recordatorio" clave={(x) => x.id_recordatorio} deps={[fecha, suc]}
        texto={(x) => `${nombreP(x)} · cita ${fechaCorta(x.fecha)} ${hhmm(x.hora)}`} cargar={() => get('/recepcion/recordatorios' + qs({ fecha, id_sucursal: suc, estado: 'pendiente' }))} columnas={COL_REC}>
        {children}
      </EnUso>
    </div>
  );
}
function EnviarWhatsapp() {
  return (
    <RecordatorioEnUso>
      {(r) => <WhatsApp r={r} />}
    </RecordatorioEnUso>
  );
}
function WhatsApp({ r }) {
  const d = useDatos(() => get(`/recepcion/recordatorios/${r.id_recordatorio}/whatsapp`), [r.id_recordatorio]);
  const w = d.datos;
  return (
    <div>
      <div className="datos">
        <div className="campo derivado">teléfono del paciente<div className="valor">{w ? w.telefono : '…'}</div></div>
        <div className="campo derivado ancho">texto del mensaje<div className="valor">{w ? w.mensaje : '…'}</div></div>
      </div>
      <div className="acciones">{w && <a className="btn prim" href={w.enlace} target="_blank" rel="noreferrer">Abrir WhatsApp con el mensaje</a>}</div>
      <p className="aclaracion">Se abre WhatsApp con el mensaje listo para enviar. Después, márcalo en Confirmar envío.</p>
    </div>
  );
}
function ConfirmarEnvio() {
  return (
    <RecordatorioEnUso>
      {(r, setR) => (
        <div>
          <div className="datos">
            <div className="campo fijo">Paciente<div className="valor">{nombreP(r)}</div></div>
            <div className="campo fijo">Canal<div className="valor">WhatsApp</div></div>
            <div className="campo fijo ancho">mensaje<div className="valor" style={{ fontFamily: 'var(--letra)', fontWeight: 400 }}>{r.mensaje}</div></div>
            <div className="campo derivado">fecha de envío<div className="valor">{r.fecha_envio ? fechaHora(r.fecha_envio) : 'al confirmar'}</div></div>
            <div className="campo fijo">Estado<div className="valor"><Estado e={r.estado} texto={r.estado === 'pendiente' ? 'Pendiente' : 'Enviado'} />&nbsp;→&nbsp;<Estado e="enviado" texto="Enviado" /></div></div>
          </div>
          <div className="acciones"><Accion texto="Confirmar envío" exito="Recordatorio marcado como enviado." hacer={() => post(`/recepcion/recordatorios/${r.id_recordatorio}/enviado`)} despues={() => setR({ ...r, estado: 'enviado', fecha_envio: 'ahora' })} /></div>
        </div>
      )}
    </RecordatorioEnUso>
  );
}
const COL_ABANDONO = [
  { t: 'folio', v: (p) => <span className="mono">{p.id_paciente}</span> },
  { t: 'paciente', v: (p) => <b>{nombreP(p)}</b> },
  { t: 'teléfono', k: 'telefono', clase: () => 'nowrap' },
  { t: 'días sin cita', v: (p) => diasDesde(p.ultima_cita), num: true },
  { t: 'intentos de recuperación', v: (p) => (p.intentos ? `${p.intentos} ${Number(p.intentos) === 1 ? 'intento' : 'intentos'} · último: ${(Object.fromEntries(RESULTADOS)[p.ultimo_resultado] || 'sin resultado').toLowerCase()}` : 'Ninguno') },
];
function Abandono() {
  const d = useDatos(() => get('/recepcion/abandono'), []);
  const [p, setP] = useElegido('paciente');
  return (
    <div>
      <Libro columnas={COL_ABANDONO} filas={d.datos} clave={(x) => x.id_paciente} elegido={p && p.id_paciente} onElegir={setP} vacio="No hay pacientes en abandono." />

    </div>
  );
}
const RESULTADOS = [['agendo_cita', 'Agendó cita'], ['no_contesto', 'No contestó'], ['no_le_interesa', 'No le interesa'], ['otro', 'Otro']];
function RegistrarIntento() {
  return (
    <EnUso {...PACIENTE} cargar={() => get('/recepcion/abandono')} columnas={COL_ABANDONO} buscar={null}>
      {(p) => <Forma id={['id_intento', null]} clave={p.id_paciente} boton="Registrar intento" exito="Intento de recuperación registrado."
        campos={[{ t: 'paciente', fijo: nombreP(p) }, { t: 'fecha del intento', der: true, v: fechaCorta(hoyTxt()) },
          { k: 'resultado', t: 'resultado', tipo: 'select', opciones: RESULTADOS, confirmar: true },
          { k: 'motivo', t: 'motivo (obligatorio si es otro)', tipo: 'area', opcional: true }]}
        onEnviar={(v) => post(`/recepcion/pacientes/${p.id_paciente}/intentos`, quitarVacios(v))} despues={(r, v, setV) => setV({})} />}
    </EnUso>
  );
}
function HistorialIntentos() {
  return <EnUso {...PACIENTE}>{(p) => <TablaIntentos p={p} />}</EnUso>;
}
function TablaIntentos({ p }) {
  const d = useDatos(() => get(`/recepcion/pacientes/${p.id_paciente}/intentos`), [p.id_paciente]);
  const etiqueta = useMemo(() => Object.fromEntries(RESULTADOS), []);
  return (
    <div>
      <Libro columnas={[{ t: 'fecha', v: (i) => fechaCorta(i.fecha_intento) }, { t: 'resultado', v: (i) => etiqueta[i.resultado] || '—' }, { t: 'motivo', v: (i) => i.motivo || '—' }]}
        filas={d.datos} clave={(i) => i.id_intento} vacio="Sin intentos registrados." />

    </div>
  );
}

export default {
  'recepcion.pacientes': { consultar_pacientes: ConsultarPacientes, alta_paciente: AltaPaciente, modificar_paciente: ModificarPaciente, modificar_contacto: ModificarContacto, modificar_emergencia: ModificarEmergencia, colaborador: Colaborador, baja_paciente: BajaPaciente, eliminar_paciente: EliminarPaciente, tipo_paciente: TipoPaciente },
  'recepcion.agenda_de_citas': { agenda_dia: AgendaDia, citas_paciente: CitasPaciente, agendar: Agendar, que_se_aplica: QueSeAplica, confirmar_cita: ConfirmarCita, reagendar: Reagendar, cancelar_cita: CancelarCita, no_asistio: NoAsistio },
  'recepcion.recordatorios_y_recuperacion': { consultar_recordatorios: ConsultarRecordatorios, enviar_whatsapp: EnviarWhatsapp, confirmar_envio: ConfirmarEnvio, abandono: Abandono, registrar_intento: RegistrarIntento, historial_intentos: HistorialIntentos },
};
