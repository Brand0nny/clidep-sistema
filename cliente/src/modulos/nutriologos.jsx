// MÓDULO NUTRIÓLOGOS (proceso 2.0): Consulta y mediciones · Expediente clínico · Protocolos y dosis ·
// Aplicación de inyectables · Historial del paciente.
import React, { useState } from 'react';
import { get, post, put, del, qs } from '../api.js';
import { useDatos, fechaHora, fechaCorta, hoyTxt, hhmm, nombreP, Estado, Linea, EstadoCita } from '../ui.jsx';
import { useMesa, Forma, Accion, Libro, Filtros, EnUso, NotaSistema, SiNo, opciones, useElegido } from '../motor.jsx';
import { useListas, PACIENTE, num } from './comun.jsx';

// =================================================================== Consulta y mediciones
const COL_CITA_DIA = [
  { t: 'hora', v: (c) => <b className="mono">{hhmm(c.hora)}</b> },
  { t: 'paciente', v: (c) => <span><b>{nombreP(c)}</b> {Number(c.primera) === 1 ? <span className="marca-primera">Primera consulta</span> : c.tipo_paciente && <Estado e={c.tipo_paciente} />}</span> },
  { t: 'nutriólogo', k: 'nutriologo' },
  { t: 'cita', v: (c) => <EstadoCita e={c.estado} /> },
  { t: 'consulta', v: (c) => (c.id_consulta ? <Estado e={c.estado_consulta} /> : '—') },
];
function useCitasDia(fecha) {
  const { usuario } = useMesa();
  const l = useListas();
  const [suc, setSuc] = useState('');
  const s = usuario.rol === 'nutriologo' ? '' : (suc || (l.sucursales[0] && l.sucursales[0].id_sucursal) || '');
  const d = useDatos(() => get('/nutriologos/citas-del-dia' + qs({ fecha, id_sucursal: s })), [fecha, s]);
  return { d, s, setSuc, l, elige: usuario.rol !== 'nutriologo' };
}
function CitasDia() {
  const [fecha, setFecha] = useState(hoyTxt());
  const { d, s, setSuc, l, elige } = useCitasDia(fecha);
  const [cita, setCita] = useElegido('cita');
  const { elegir } = useMesa();
  return (
    <div>
      <Filtros valores={{ fecha, id_sucursal: s }} cambiar={(v) => { setFecha(v.fecha); if (elige) setSuc(v.id_sucursal); }}
        campos={[{ k: 'fecha', t: 'fecha', tipo: 'fecha', dias: true }, ...(elige ? [{ k: 'id_sucursal', t: 'sucursal', tipo: 'select', opciones: opciones(l.sucursales, 'id_sucursal', 'nombre') }] : [])]} />
      <Libro columnas={elige ? COL_CITA_DIA : COL_CITA_DIA.filter((c) => c.t !== 'nutriólogo')} filas={d.datos && d.datos} clave={(c) => c.id_cita} elegido={cita && cita.id_cita}
        onElegir={(c) => { setCita(c); elegir('paciente', c); elegir('consulta', c.id_consulta ? { ...c } : null); }} vacio="No hay citas ese día." />

    </div>
  );
}
function CitaDelDia({ children }) {
  const { d } = useCitasDia(hoyTxt());
  return (
    <EnUso tipo="cita" etiqueta="cita del día" ident="id_cita" clave={(c) => c.id_cita} texto={(c) => `${hhmm(c.hora)} · ${nombreP(c)}`}
      cargar={async () => (d.datos || []).filter((c) => !c.id_consulta && ['pendiente', 'confirmada'].includes(c.estado))} deps={[d.datos]} columnas={COL_CITA_DIA}>
      {children}
    </EnUso>
  );
}
function AbrirConsulta() {
  const { elegir } = useMesa();
  return (
    <CitaDelDia>
      {(c) => (c.id_consulta ? <p className="aclaracion">Esta cita ya tiene la consulta #{c.id_consulta}.</p> : (
        <Forma id={['id_consulta', null]} clave={c.id_cita} boton="Abrir consulta" exito="Consulta abierta."
          campos={[{ t: 'paciente', fijo: nombreP(c) }, { t: 'hora de la cita', fijo: hhmm(c.hora) }, { k: 'notas', t: 'notas del nutriólogo', tipo: 'area', opcional: true }]}
          onEnviar={(v) => post('/nutriologos/consultas', { id_cita: c.id_cita, notas: v.notas })}
          despues={(r) => { elegir('cita', { ...c, id_consulta: r.id_consulta, estado_consulta: 'abierta' }); elegir('consulta', { ...c, id_consulta: r.id_consulta, estado_consulta: 'abierta' }); }} />
      ))}
    </CitaDelDia>
  );
}
// Consulta en uso: se elige entre las citas del día que ya tienen consulta.
function ConsultaEnUso({ children, soloAbiertas }) {
  const { d } = useCitasDia(hoyTxt());
  return (
    <EnUso tipo="consulta" etiqueta="consulta" ident="id_consulta" clave={(c) => c.id_consulta} texto={(c) => `${nombreP(c)} · ${hhmm(c.hora)}`}
      cargar={async () => (d.datos || []).filter((c) => c.id_consulta && (!soloAbiertas || c.estado_consulta === 'abierta'))} deps={[d.datos]} columnas={COL_CITA_DIA}>
      {(c, setC) => <Consulta c={c} setC={setC}>{children}</Consulta>}
    </EnUso>
  );
}
function Consulta({ c, setC, children }) {
  const d = useDatos(() => get(`/nutriologos/consultas/${c.id_consulta}`), [c.id_consulta]);
  if (!d.datos) return <p className="vacio">{d.error || 'Cargando la consulta…'}</p>;
  return children(d.datos, d.recargar, setC, c);
}
// Mediciones de la báscula de bioimpedancia y la estatura. El IMC es derivado: lo calcula el sistema con peso y estatura.
export function calcularImc(m = {}) {
  const p = Number(m.peso_kg); const e = Number(m.estatura_cm);
  return p > 0 && e > 0 ? Math.round((p * 10000) / (e * e) * 10) / 10 : null;
}
// Clasificación de la OMS para adultos.
export function claseImc(i) {
  if (i === null || i === undefined) return '';
  return i < 18.5 ? 'bajo peso' : i < 25 ? 'peso normal' : i < 30 ? 'sobrepeso' : i < 35 ? 'obesidad grado I' : i < 40 ? 'obesidad grado II' : 'obesidad grado III';
}
const textoImc = (m) => { const i = calcularImc(m); return i === null ? 'Escribe peso y estatura' : `${num(i, 1)} (${claseImc(i)})`; };
const unidadPlural = (u, n) => (n === 1 || !u ? u : /[aeiou]$/.test(u) ? u + 's' : u + 'es');
const MEDIDAS = [
  { k: 'peso_kg', t: 'peso (kg)', tipo: 'decimal', paso: '0.1', min: 20, max: 350 },
  { k: 'estatura_cm', t: 'estatura (cm)', tipo: 'decimal', paso: '0.1', min: 50, max: 250 },
  { t: 'IMC', der: true, v: textoImc },
  { k: 'porcentaje_grasa', t: '% de grasa', tipo: 'decimal', paso: '0.1', min: 0, max: 100 },
  { k: 'porcentaje_musculo', t: '% de músculo', tipo: 'decimal', paso: '0.1', min: 0, max: 100 },
  { k: 'grasa_visceral', t: 'grasa visceral', tipo: 'numero', min: 1, max: 59, ayuda: 'Nivel de 1 a 59 que da la báscula.' },
];
const soloMedidas = (v) => Object.fromEntries(MEDIDAS.filter((m) => m.k).map((m) => [m.k, v[m.k] === '' ? null : v[m.k]]));
// Si no hay medición de hoy, la estatura se toma de la consulta anterior (rara vez cambia en un adulto).
const inicialMedidas = (x) => x.medicion || (x.anterior && x.anterior.estatura_cm ? { estatura_cm: x.anterior.estatura_cm } : {});
function RegistrarMediciones() {
  return (
    <ConsultaEnUso soloAbiertas>
      {(x, recargar) => (
        <Forma id={['id_medicion', x.medicion ? x.medicion.id_medicion : null]} clave={x.consulta.id_consulta} inicial={inicialMedidas(x)} boton="Guardar mediciones" exito="Mediciones guardadas."
          campos={[{ t: 'paciente', fijo: nombreP(x.paciente) }, ...MEDIDAS]} onEnviar={(v) => put(`/nutriologos/consultas/${x.consulta.id_consulta}`, soloMedidas(v))} despues={recargar} />
      )}
    </ConsultaEnUso>
  );
}
function Comparar() {
  return (
    <ConsultaEnUso>
      {(x) => {
        const a = { ...(x.medicion || {}), imc: calcularImc(x.medicion || {}) };
        const b = { ...(x.anterior || {}), imc: calcularImc(x.anterior || {}) };
        // baja = es bueno que baje (verde); sube = es bueno que suba (el músculo)
        const fila = (t, k, d, sentido) => {
          const hay = (o) => o[k] !== null && o[k] !== undefined && o[k] !== '';
          const dif = hay(a) && hay(b) ? Number(a[k]) - Number(b[k]) : null;
          const bueno = dif === null || dif === 0 || !sentido ? null : (sentido === 'baja' ? dif < 0 : dif > 0);
          return [<div key={t + 'a'}><b>{t}</b></div>, <div key={t + 'b'}>{num(a[k], d)}</div>, <div key={t + 'c'}>{num(b[k], d)}</div>,
            <div key={t + 'd'} style={{ color: bueno === null ? undefined : bueno ? 'var(--bien)' : 'var(--critico)' }}>{dif === null ? '—' : (dif > 0 ? '+' : '') + num(dif, d)}</div>];
        };
        return (
          <div>
            <div className="comparacion">
              <div className="cab">Medida</div><div className="cab">Hoy</div><div className="cab">Anterior{b.fecha_hora ? ' (' + fechaCorta(b.fecha_hora) + ')' : ''}</div><div className="cab">Diferencia</div>
              {fila('peso (kg)', 'peso_kg', 1, 'baja')}{fila('IMC', 'imc', 1, 'baja')}{fila('% de grasa', 'porcentaje_grasa', 1, 'baja')}
              {fila('% de músculo', 'porcentaje_musculo', 1, 'sube')}{fila('grasa visceral', 'grasa_visceral', 0, 'baja')}{fila('estatura (cm)', 'estatura_cm', 1)}
            </div>
            {!x.anterior && <p className="aclaracion">Es su primera medición: no hay una anterior con qué comparar.</p>}
          </div>
        );
      }}
    </ConsultaEnUso>
  );
}
function ModificarMediciones() {
  return (
    <ConsultaEnUso soloAbiertas>
      {(x, recargar) => (
        <Forma id={['id_consulta', x.consulta.id_consulta]} clave={x.consulta.id_consulta} inicial={{ ...(x.medicion || {}), notas: x.consulta.notas || '' }} boton="Guardar cambios" exito="Mediciones y notas modificadas."
          campos={[...MEDIDAS, { k: 'notas', t: 'notas del nutriólogo', tipo: 'area' }]} nota="Solo se puede modificar mientras la consulta está abierta."
          onEnviar={(v) => put(`/nutriologos/consultas/${x.consulta.id_consulta}`, { ...soloMedidas(v), notas: v.notas })} despues={recargar} />
      )}
    </ConsultaEnUso>
  );
}
function CerrarConsulta() {
  return (
    <ConsultaEnUso soloAbiertas>
      {(x, recargar, setC, c) => (
        <div>

          <div className="acciones"><Accion texto="Cerrar consulta" exito="Consulta cerrada." confirmar="Después ya no se corrige. ¿Cerrar la consulta?" hacer={() => post(`/nutriologos/consultas/${x.consulta.id_consulta}/cerrar`)} despues={() => setC(null)} /></div>
          <p className="aclaracion">Una vez cerrada, la consulta ya no se puede modificar.</p>
        </div>
      )}
    </ConsultaEnUso>
  );
}

// =================================================================== Expediente clínico
function Expediente({ p, children }) {
  const d = useDatos(() => get(`/nutriologos/expedientes/${p.id_paciente}`), [p.id_paciente]);
  if (!d.datos) return <p className="vacio">{d.error || 'Cargando el expediente…'}</p>;
  return children(d.datos, d.recargar);
}
function ConsultarExpediente() {
  return (
    <EnUso {...PACIENTE}>
      {(p) => <Expediente p={p}>{(x) => (
        <div>
          <div className="datos">
            <div className="campo fijo">tipo de sangre<div className="valor">{x.paciente.tipo_sangre || 'sin registrar'}</div></div>
            <div className="campo derivado">alergias<div className="valor">{x.alergias.map((a) => a.nombre).join(', ') || 'ninguna'}</div></div>
            <div className="campo derivado">padecimientos<div className="valor">{x.padecimientos.map((a) => a.nombre).join(', ') || 'ninguno'}</div></div>
          </div>

        </div>
      )}</Expediente>}
    </EnUso>
  );
}
function Relacion({ clase }) {
  const esA = clase === 'alergia';
  const cat = useDatos(() => get(`/nutriologos/${esA ? 'alergias' : 'padecimientos'}?activo=1`), []);
  return (
    <EnUso {...PACIENTE}>
      {(p) => <Expediente p={p}>{(x, recargar) => {
        const lista = esA ? x.alergias : x.padecimientos;
        const idk = esA ? 'id_alergia' : 'id_padecimiento';
        const ruta = `/nutriologos/expedientes/${p.id_paciente}/${esA ? 'alergias' : 'padecimientos'}`;
        return (
          <div>
            <Libro columnas={[{ t: 'nombre', v: (a) => <b>{a.nombre}</b> },
              esA ? { t: 'tipo', k: 'tipo' } : { t: 'fecha de diagnóstico', v: (a) => fechaCorta(a.fecha_diagnostico) },
              esA ? { t: 'observación', v: (a) => <EditarRel valor={a.observacion} hacer={(v) => put(`${ruta}/${a[idk]}`, { observacion: v })} despues={recargar} /> }
                : { t: 'modificar fecha', v: (a) => <EditarRel tipo="date" valor={a.fecha_diagnostico} hacer={(v) => put(`${ruta}/${a[idk]}`, { fecha_diagnostico: v })} despues={recargar} /> },
              { t: '', v: (a) => <Accion peligro texto="Quitar" exito="Quitado del expediente." hacer={() => del(`${ruta}/${a[idk]}`)} despues={recargar} /> }]}
              filas={lista} clave={(a) => a[idk]} vacio={esA ? 'Sin alergias registradas.' : 'Sin padecimientos registrados.'} />
            <h3>Agregar {esA ? 'alergia' : 'padecimiento'}</h3>
            <Forma clave={p.id_paciente + '-' + lista.length} boton="Agregar" exito="Agregado al expediente."
              campos={[{ k: idk, t: esA ? 'alergia del catálogo' : 'padecimiento del catálogo', tipo: 'select', vacio: '— No está en el catálogo: agregar nueva —', opciones: opciones((cat.datos || []).filter((c) => !lista.some((l) => l[idk] === c[idk])), idk, (c) => (esA ? `${c.nombre} (${c.tipo})` : c.nombre)) },
                { k: 'nombre', t: 'nombre (solo si es nueva)', opcional: true }, esA ? { k: 'tipo', t: 'tipo (cutánea, respiratoria, alimentaria, a fármacos…)', opcional: true } : null,
                esA ? { k: 'observacion', t: 'observación', tipo: 'area', opcional: true } : { k: 'fecha_diagnostico', t: 'fecha de diagnóstico', tipo: 'fecha', opcional: true }]}
              nota={esA ? 'Si la alergia no aparece en la lista, escribe su nombre y tipo para agregarla.' : 'Si el padecimiento no aparece en la lista, escribe su nombre para agregarlo.'}
              onEnviar={(v) => post(ruta, v)} despues={(r, v, setV) => { setV({}); recargar(); cat.recargar(); }} />
          </div>
        );
      }}</Expediente>}
    </EnUso>
  );
}
function EditarRel({ valor, hacer, despues, tipo = 'text' }) {
  const [v, setV] = useState(valor || '');
  const { soloConsulta } = useMesa();
  return (
    <span style={{ display: 'flex', gap: 6 }}>
      <input className="entrada" type={tipo} value={v ? String(v).slice(0, tipo === 'date' ? 10 : 200) : ''} onChange={(e) => setV(e.target.value)} disabled={soloConsulta} style={{ minHeight: 34, maxWidth: 220 }} />
      {String(v || '') !== String(valor || '').slice(0, tipo === 'date' ? 10 : 200) && <Accion texto="Guardar" exito="Cambios guardados." hacer={() => hacer(v || null)} despues={despues} />}
    </span>
  );
}
function Sangre() {
  return (
    <EnUso {...PACIENTE}>
      {(p) => <Expediente p={p}>{(x, recargar) => (
        <Forma id={['id_paciente', p.id_paciente]} clave={p.id_paciente} inicial={{ tipo_sangre: x.paciente.tipo_sangre || '' }} boton="Guardar tipo de sangre" exito="Tipo de sangre guardado."
          campos={[{ k: 'tipo_sangre', t: 'tipo de sangre', tipo: 'select', vacio: 'Sin registrar', opciones: ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', 'O+', 'O-'].map((t) => [t, t]) }]}
          onEnviar={(v) => put(`/nutriologos/expedientes/${p.id_paciente}/sangre`, v)} despues={recargar} />
      )}</Expediente>}
    </EnUso>
  );
}
const ENTRADA = (clase) => ({
  tipo: 'entrada', etiqueta: 'alergia o padecimiento', ident: 'folio', clave: (e) => `${e.clase}-${e.id}`, texto: (e) => `${e.clase === 'alergia' ? 'Alergia' : 'Padecimiento'}: ${e.nombre}${e.tipo ? ' (' + e.tipo + ')' : ''}`,
  cargar: async (t) => {
    const a = clase !== 'padecimiento' ? (await get('/nutriologos/alergias' + qs({ texto: t }))).map((x) => ({ ...x, clase: 'alergia', id: x.id_alergia })) : [];
    const b = clase !== 'alergia' ? (await get('/nutriologos/padecimientos' + qs({ texto: t }))).map((x) => ({ ...x, clase: 'padecimiento', id: x.id_padecimiento })) : [];
    return [...a, ...b];
  },
  buscar: 'nombre',
  columnas: [{ t: 'catálogo', v: (e) => (e.clase === 'alergia' ? 'Alergia' : 'Padecimiento') }, { t: 'nombre', v: (e) => <b>{e.nombre}</b> }, { t: 'tipo', v: (e) => e.tipo || '—' }, { t: 'pacientes', k: 'pacientes', num: true }, { t: 'activo', v: (e) => <SiNo v={e.activo} /> }],
});
function CatalogoAP() {
  const [f, setF] = useState({ clase: 'alergia', texto: '', tipo: '', activo: '' });
  const [e, setE] = useElegido('entrada');
  const d = useDatos(() => get(`/nutriologos/${f.clase === 'alergia' ? 'alergias' : 'padecimientos'}` + qs({ texto: f.texto, tipo: f.tipo, activo: f.activo })).then((x) => x.map((y) => ({ ...y, clase: f.clase, id: y.id_alergia || y.id_padecimiento }))), [f.clase, f.texto, f.tipo, f.activo]);
  return (
    <div>
      <Filtros valores={f} cambiar={setF} campos={[{ k: 'clase', t: 'catálogo', tipo: 'select', vacio: 'Alergias', opciones: [['alergia', 'Alergias'], ['padecimiento', 'Padecimientos']] },
        { k: 'texto', t: 'nombre' }, ...(f.clase === 'alergia' ? [{ k: 'tipo', t: 'tipo (solo alergias)' }] : []),
        { k: 'activo', t: 'activo', tipo: 'select', vacio: 'Todos', opciones: [['1', 'Activos'], ['0', 'Dados de baja']] }]} />
      <Libro columnas={ENTRADA().columnas} filas={d.datos} clave={(x) => `${x.clase}-${x.id}`} elegido={e && `${e.clase}-${e.id}`} onElegir={setE} />
    </div>
  );
}
function AltaAP() {
  const { elegir } = useMesa();
  return <Forma id={['id_alergia o id_padecimiento', null]} clave="alta" inicial={{ clase: 'alergia' }} boton="Dar de alta" exito="Agregado al catálogo."
    campos={[{ k: 'clase', t: 'catálogo', tipo: 'select', opciones: [['alergia', 'Alergia'], ['padecimiento', 'Padecimiento']] }, { k: 'nombre', t: 'nombre' }, { k: 'tipo', t: 'tipo (solo alergias)', opcional: true }]}
    onEnviar={(v) => post(`/nutriologos/${v.clase === 'padecimiento' ? 'padecimientos' : 'alergias'}`, v.clase === 'padecimiento' ? { nombre: v.nombre } : { nombre: v.nombre, tipo: v.tipo })}
    despues={(r, v, setV) => { elegir('entrada', { ...v, id: r.id_alergia || r.id_padecimiento, activo: 1 }); setV({ clase: v.clase }); }} />;
}
function ModificarAP() {
  return (
    <EnUso {...ENTRADA()}>
      {(e, setE) => <Forma id={[e.clase === 'alergia' ? 'id_alergia' : 'id_padecimiento', e.id]} clave={`${e.clase}-${e.id}`} inicial={e} boton="Guardar cambios" exito="Cambios guardados."
        campos={[{ k: 'nombre', t: 'nombre' }, ...(e.clase === 'alergia' ? [{ k: 'tipo', t: 'tipo (solo alergias)' }] : [])]}
        onEnviar={(v) => put(`/nutriologos/${e.clase === 'alergia' ? 'alergias' : 'padecimientos'}/${e.id}`, e.clase === 'alergia' ? { nombre: v.nombre, tipo: v.tipo } : { nombre: v.nombre })} despues={(r, v) => setE({ ...e, ...v })} />}
    </EnUso>
  );
}
function BajaAP() {
  return (
    <EnUso {...ENTRADA()}>
      {(e, setE) => (
        <div>
          <div className="datos"><div className="campo fijo">Estado actual<div className="valor">{e.activo ? 'Activo' : 'Dado de baja'}</div></div></div>
          <div className="acciones"><Accion peligro={!!e.activo} texto={e.activo ? 'Dar de baja' : 'Reactivar'} exito="Cambios guardados."
            hacer={() => post(`/nutriologos/${e.clase === 'alergia' ? 'alergias' : 'padecimientos'}/${e.id}/baja`)} despues={(r) => setE(r.borrada ? null : { ...e, activo: e.activo ? 0 : 1 })} /></div>
          <p className="aclaracion">Si algún paciente la tiene registrada, solo se da de baja y se conserva en su expediente.</p>
        </div>
      )}
    </EnUso>
  );
}

// =================================================================== Protocolos y dosis
const COL_EQ = [
  { t: 'medicamento', v: (e) => <b>{e.producto}</b> },
  { t: 'dosis mg', v: (e) => num(e.dosis_mg, 3), num: true },
  { t: 'unidades', v: (e) => `${Number(e.unidades_consumidas)} ${e.unidad_base}${Number(e.unidades_consumidas) === 1 ? '' : 's'}` },
  { t: 'activa', v: (e) => <SiNo v={e.activa} /> },
  { t: 'protocolos', k: 'protocolos', num: true },
];
const EQUIVALENCIA = { tipo: 'equivalencia', etiqueta: 'equivalencia', ident: 'equivalencia', clave: (e) => e.id_equivalencia, texto: (e) => `${e.producto} · ${Number(e.dosis_mg)} mg`, cargar: () => get('/nutriologos/equivalencias'), columnas: COL_EQ };
function useMedicamentos() { return useDatos(() => get('/inventario/productos?tipo=medicamento'), []).datos || []; }
function ConsultarEquivalencias() {
  const meds = useMedicamentos();
  const [f, setF] = useState({});
  const [e, setE] = useElegido('equivalencia');
  const d = useDatos(() => get('/nutriologos/equivalencias' + qs(f)), [f.id_producto, f.activa]);
  return (
    <div>
      <Filtros valores={f} cambiar={setF} campos={[{ k: 'id_producto', t: 'medicamento', tipo: 'select', vacio: 'Todos', opciones: opciones(meds, 'id_producto', 'nombre') }, { k: 'activa', t: 'activa', tipo: 'select', vacio: 'Todas', opciones: [['1', 'Activas'], ['0', 'Dadas de baja']] }]} />
      <Libro columnas={COL_EQ} filas={d.datos} clave={(x) => x.id_equivalencia} elegido={e && e.id_equivalencia} onElegir={setE} />
    </div>
  );
}
function AltaEquivalencia() {
  const meds = useMedicamentos();
  const { elegir } = useMesa();
  return <Forma id={['id_equivalencia', null]} clave="alta" boton="Dar de alta equivalencia" exito="Equivalencia dada de alta."
    campos={[{ k: 'id_producto', t: 'producto (medicamento)', tipo: 'select', opciones: opciones(meds, 'id_producto', 'nombre') }, { k: 'dosis_mg', t: 'dosis mg (0.25, 0.50…)', tipo: 'decimal', paso: '0.001' }, { k: 'unidades_consumidas', t: 'unidades (1 disparo…)', tipo: 'decimal', paso: '0.01' }]}
    onEnviar={(v) => post('/nutriologos/equivalencias', v)} despues={(r, v, setV) => { const m = meds.find((x) => Number(x.id_producto) === Number(v.id_producto)); elegir('equivalencia', { ...v, id_equivalencia: r.id_equivalencia, producto: m && m.nombre, unidad_base: m && m.unidad_base, activa: 1 }); setV({}); }} />;
}
function ModificarEquivalencia() {
  return <EnUso {...EQUIVALENCIA}>{(e, setE) => <Forma id={['id_equivalencia', e.id_equivalencia]} clave={e.id_equivalencia} inicial={e} boton="Guardar cambios" exito="Equivalencia modificada."
    campos={[{ k: 'dosis_mg', t: 'dosis mg', tipo: 'decimal', paso: '0.001' }, { k: 'unidades_consumidas', t: 'unidades', tipo: 'decimal', paso: '0.01' }]}
    onEnviar={(v) => put(`/nutriologos/equivalencias/${e.id_equivalencia}`, v)} despues={(r, v) => setE({ ...e, ...v })} />}</EnUso>;
}
function BajaEquivalencia() {
  return (
    <EnUso {...EQUIVALENCIA}>
      {(e, setE) => (
        <div>
          <div className="datos"><div className="campo fijo">Estado actual<div className="valor">{e.activa ? 'Activa' : 'Dada de baja'}</div></div></div>
          <div className="acciones"><Accion peligro={!!e.activa} texto={e.activa ? 'Dar de baja equivalencia' : 'Reactivar equivalencia'} exito="Cambios guardados." hacer={() => post(`/nutriologos/equivalencias/${e.id_equivalencia}/activa`)} despues={() => setE({ ...e, activa: e.activa ? 0 : 1 })} /></div>
          <p className="aclaracion">Una equivalencia dada de baja ya no aparece al asignar protocolos.</p>
        </div>
      )}
    </EnUso>
  );
}
function Vigente({ p, children }) {
  const d = useDatos(() => get(`/nutriologos/protocolos/vigente/${p.id_paciente}`), [p.id_paciente]);
  if (!d.datos) return <p className="vacio">Cargando…</p>;
  return children(d.datos.sin_protocolo ? null : d.datos, d.recargar);
}
function DatosVigente({ v }) {
  return (
    <div className="datos">
      <div className="campo derivado">Medicamento y dosis<div className="valor">{v.producto}, {num(v.dosis_mg, 3)} mg</div></div>
      <div className="campo derivado">unidades por aplicación<div className="valor">{Number(v.unidades_consumidas)} {v.unidad_base}</div></div>
      <div className="campo fijo">fecha de inicio<div className="valor">{fechaCorta(v.fecha_inicio)}</div></div>
      <div className="campo derivado">última aplicación<div className="valor">{v.ultima_aplicacion ? fechaHora(v.ultima_aplicacion) : 'ninguna'}</div></div>
    </div>
  );
}
function ProtocoloVigente() {
  return <EnUso {...PACIENTE}>{(p) => <Vigente p={p}>{(v) => (v ? <DatosVigente v={v} /> : <p className="vacio">El paciente no tiene protocolo vigente.</p>)}</Vigente>}</EnUso>;
}
function useEquivalenciasActivas() { return useDatos(() => get('/nutriologos/equivalencias?activa=1'), []).datos || []; }
function AsignarProtocolo() {
  const eqs = useEquivalenciasActivas();
  const { usuario } = useMesa();
  return (
    <EnUso {...PACIENTE}>
      {(p) => <Vigente p={p}>{(v, recargar) => (v ? <p className="aclaracion">{nombreP(p)} ya tiene un protocolo vigente. Para cambiarlo usa Subir dosis o Finalizar protocolo.</p> : (
        <Forma id={['id_protocolo', null]} clave={p.id_paciente} boton="Asignar protocolo" exito="Protocolo asignado."
          campos={[{ t: 'paciente', fijo: nombreP(p) }, { t: 'nutriólogo', der: true, v: usuario.nombre },
            { k: 'id_equivalencia', t: 'medicamento y dosis', tipo: 'select', opciones: opciones(eqs, 'id_equivalencia', (e) => `${e.producto} ${Number(e.dosis_mg)} mg (${Number(e.unidades_consumidas)} ${unidadPlural(e.unidad_base, Number(e.unidades_consumidas))} por aplicación)`) },
            { t: 'fecha de inicio', der: true, v: fechaCorta(hoyTxt()) }]}
          onEnviar={(x) => post('/nutriologos/protocolos', { id_paciente: p.id_paciente, id_equivalencia: x.id_equivalencia })} despues={recargar} />
      ))}</Vigente>}
    </EnUso>
  );
}
function SubirDosis() {
  const eqs = useEquivalenciasActivas();
  return (
    <EnUso {...PACIENTE}>
      {(p) => <Vigente p={p}>{(v, recargar) => (!v ? <p className="vacio">Sin protocolo vigente: asígnale uno primero.</p> : (
        <div>
          <DatosVigente v={v} />
          <h3>Nuevo protocolo</h3>
          <Forma id={['id_protocolo', null]} clave={v.id_protocolo} boton="Subir dosis" exito="Dosis subida: el protocolo anterior quedó finalizado."
            campos={[{ k: 'id_equivalencia', t: 'nueva equivalencia', tipo: 'select', opciones: opciones(eqs.filter((e) => e.id_equivalencia !== v.id_equivalencia), 'id_equivalencia', (e) => `${e.producto} · ${Number(e.dosis_mg)} mg`) }, { t: 'fecha de inicio', der: true, v: fechaCorta(hoyTxt()) }]}
            nota="El protocolo actual se finaliza y se inicia uno nuevo con la dosis elegida." onEnviar={(x) => post(`/nutriologos/protocolos/${v.id_protocolo}/subir`, x)} despues={recargar} />
        </div>
      ))}</Vigente>}
    </EnUso>
  );
}
function FinalizarProtocolo() {
  return (
    <EnUso {...PACIENTE}>
      {(p) => <Vigente p={p}>{(v, recargar) => (!v ? <p className="vacio">Sin protocolo vigente.</p> : (
        <div>
          <DatosVigente v={v} />
          <div className="acciones"><Accion peligro texto="Finalizar protocolo" exito="Protocolo finalizado." hacer={() => post(`/nutriologos/protocolos/${v.id_protocolo}/finalizar`)} despues={recargar} /></div>
        </div>
      ))}</Vigente>}
    </EnUso>
  );
}

// =================================================================== Aplicación de inyectables
function ConsultarAplicaciones() {
  const [p] = useElegido('paciente');
  const [f, setF] = useState({ fecha: '', del_paciente: '' });
  const d = useDatos(() => get('/nutriologos/aplicaciones' + qs({ fecha: f.fecha, id_paciente: f.del_paciente && p ? p.id_paciente : '' })), [f.fecha, f.del_paciente, p && p.id_paciente]);
  return (
    <div>
      <Filtros valores={f} cambiar={setF} campos={[{ k: 'fecha', t: 'fecha', tipo: 'fecha' }, { k: 'del_paciente', t: 'paciente', tipo: 'select', vacio: 'Todos', opciones: p ? [['1', `${p.id_paciente} · ${nombreP(p)}`]] : [] }]} />
      <Libro columnas={[{ t: 'fecha y hora', v: (a) => <span className="mono">{fechaHora(a.fecha_hora)}</span> }, { t: 'paciente', v: (a) => <b>{a.nombre} {a.apellido_paterno}</b> },
        { t: 'medicamento', k: 'producto' }, { t: 'dosis mg', v: (a) => num(a.dosis_aplicada_mg, 3), num: true }, { t: 'unidades', k: 'unidades', num: true }, { t: 'lote', v: (a) => <span className="mono">{a.lote || '—'}</span> }, { t: 'nutriólogo', k: 'nutriologo' }]}
        filas={d.datos} clave={(a) => a.id_aplicacion} limite={100} />

    </div>
  );
}
function AplicarDosis() {
  const { elegir, sel } = useMesa();
  return (
    <ConsultaEnUso soloAbiertas>
      {(x, recargar) => {
        const pr = x.protocolo;
        if (x.aplicacion) return <p className="aclaracion">En esta consulta ya se aplicó {x.aplicacion.producto} {num(x.aplicacion.dosis_aplicada_mg, 3)} mg ({fechaHora(x.aplicacion.fecha_hora)}).</p>;
        if (!pr) return <p className="vacio">El paciente no tiene protocolo vigente (Protocolos y dosis › Asignar protocolo).</p>;
        return (
          <Forma id={['id_aplicacion', null]} clave={x.consulta.id_consulta} boton={`Aplicar ${pr.producto} ${num(pr.dosis_mg, 3)} mg`} exito="Dosis aplicada y descontada del inventario."
            campos={[{ t: 'paciente', fijo: nombreP(x.paciente) }, { t: 'dosis', der: true, v: `${pr.producto}, ${num(pr.dosis_mg, 3)} mg` },
              { t: 'unidades a descontar', der: true, v: `${Number(pr.unidades_consumidas)} ${pr.unidad_base}` }, { t: 'insumos', der: true, v: (pr.consumibles || []).map((c) => c.nombre).join(', ') || 'ninguno' }, { t: 'fecha y hora', der: true, v: 'al aplicar' }]}
            nota="Al aplicar la dosis se descuentan del inventario el medicamento y sus insumos."
            onEnviar={() => post('/nutriologos/aplicaciones', { id_consulta: x.consulta.id_consulta })} despues={(r) => { elegir('ultimaAplicacion', r); recargar(); }} />
        );
      }}
    </ConsultaEnUso>
  );
}
function UltimaAplicacion({ cual }) {
  const [u] = useElegido('ultimaAplicacion');
  if (!u) return null;
  return (
    <div className="en-uso">
      <span className="en-uso-etq">Última dosis aplicada</span>
      {cual === 'consumibles'
        ? <span className="que">{u.insumos.length ? u.insumos.map((i) => `${i.insumo}: ${i.cantidad}`).join(', ') : 'Este medicamento no tiene consumibles registrados.'}</span>
        : <span className="que">{Number(u.unidades_descontadas) === 1 ? 'Se descontó 1 unidad' : `Se descontaron ${u.unidades_descontadas} unidades`}. Quedan: {u.stock.map((x) => `${x.producto} ${x.stock_actual}`).join(', ')}.</span>}
    </div>
  );
}
function UltimasAplicaciones() {
  const d = useDatos(() => get('/nutriologos/aplicaciones'), []);
  return (
    <div>
      <h3>Últimas dosis aplicadas</h3>
      <Libro columnas={[{ t: 'fecha y hora', v: (a) => fechaHora(a.fecha_hora) }, { t: 'paciente', v: (a) => `${a.nombre} ${a.apellido_paterno}` }, { t: 'medicamento', k: 'producto' }, { t: 'unidades descontadas', k: 'unidades', num: true }, { t: 'lote', v: (a) => a.lote || '—' }]}
        filas={d.datos} clave={(a) => a.id_aplicacion} limite={15} vacio="Todavía no hay dosis aplicadas." />
    </div>
  );
}
const DescuentoConsumibles = () => (
  <NotaSistema que="Al aplicar una dosis también se descuentan del inventario los insumos que se usan en cada aplicación (por ejemplo, jeringa o torunda). Los insumos de cada medicamento se definen en Inventario › Medicamentos.">
    <UltimaAplicacion cual="consumibles" />
  </NotaSistema>
);
const SalidaInventario = () => (
  <NotaSistema que="Al aplicar una dosis, el medicamento se descuenta automáticamente del inventario de la sucursal, tomando primero el lote que vence antes. Si el producto llega a su mínimo, se avisa al nutriólogo.">
    <UltimaAplicacion cual="salida" />
    <UltimasAplicaciones />
  </NotaSistema>
);

// =================================================================== Historial del paciente
function Historial({ p, children }) {
  const d = useDatos(() => get(`/nutriologos/historial/${p.id_paciente}`), [p.id_paciente]);
  if (!d.datos) return <p className="vacio">Cargando…</p>;
  return children(d.datos);
}
function Evolucion() {
  return (
    <EnUso {...PACIENTE}>
      {(p) => <Historial p={p}>{(h) => (
        <div>
          {h.evolucion.filter((m) => m.peso_kg !== null).length > 1 && <div style={{ marginBottom: 14 }}><p className="pequeno tenue">Peso por consulta (kg)</p><Linea valores={h.evolucion.filter((m) => m.peso_kg !== null).map((m) => Number(m.peso_kg))} alto={80} etiqueta="Evolución del peso" /></div>}
          <Libro columnas={[{ t: 'consulta', v: (m) => fechaHora(m.fecha_hora) }, { t: 'peso (kg)', v: (m) => num(m.peso_kg, 1), num: true }, { t: 'IMC', v: (m) => num(m.imc, 1), num: true },
            { t: '% de grasa', v: (m) => num(m.porcentaje_grasa, 1), num: true }, { t: '% de músculo', v: (m) => num(m.porcentaje_musculo, 1), num: true }, { t: 'grasa visceral', v: (m) => num(m.grasa_visceral), num: true }]}
            filas={h.evolucion} clave={(m) => m.fecha_hora} vacio="Sin mediciones." />
        </div>
      )}</Historial>}
    </EnUso>
  );
}
function Previas() {
  return (
    <EnUso {...PACIENTE}>
      {(p) => <Historial p={p}>{(h) => (
        <div>
          <h3 style={{ marginTop: 0 }}>Protocolos</h3>
          <Libro columnas={[{ t: 'inicio', v: (x) => fechaCorta(x.fecha_inicio) }, { t: 'medicamento', k: 'producto' }, { t: 'dosis mg', v: (x) => num(x.dosis_mg, 3), num: true }, { t: 'estado', v: (x) => <Estado e={x.estado} /> }]} filas={h.protocolos} clave={(x) => x.id_protocolo} vacio="Sin protocolos." />
          <h3>Aplicaciones y dosis</h3>
          <Libro columnas={[{ t: 'fecha y hora', v: (a) => <span className="mono">{fechaHora(a.fecha_hora)}</span> }, { t: 'medicamento', k: 'producto' }, { t: 'dosis mg', v: (a) => num(a.dosis_aplicada_mg, 3), num: true }]} filas={h.aplicaciones} clave={(a) => a.fecha_hora} vacio="Sin aplicaciones." />
        </div>
      )}</Historial>}
    </EnUso>
  );
}

export default {
  'nutriologos.consulta_y_mediciones': { citas_dia: CitasDia, abrir_consulta: AbrirConsulta, registrar_mediciones: RegistrarMediciones, comparar: Comparar, modificar_mediciones: ModificarMediciones, cerrar_consulta: CerrarConsulta },
  'nutriologos.expediente_clinico': { consultar_expediente: ConsultarExpediente, alergias: () => <Relacion clase="alergia" />, padecimientos: () => <Relacion clase="padecimiento" />, sangre: Sangre, catalogo_ap: CatalogoAP, alta_ap: AltaAP, modificar_ap: ModificarAP, baja_ap: BajaAP },
  'nutriologos.protocolos_y_dosis': { consultar_equivalencias: ConsultarEquivalencias, alta_equivalencia: AltaEquivalencia, modificar_equivalencia: ModificarEquivalencia, baja_equivalencia: BajaEquivalencia, protocolo_vigente: ProtocoloVigente, asignar_protocolo: AsignarProtocolo, subir_dosis: SubirDosis, finalizar_protocolo: FinalizarProtocolo },
  'nutriologos.aplicacion_de_inyectables': { consultar_aplicaciones: ConsultarAplicaciones, aplicar_dosis: AplicarDosis, descuento_consumibles: DescuentoConsumibles, salida_inventario: SalidaInventario },
  'nutriologos.historial_del_paciente': { evolucion: Evolucion, previas: Previas },
};
