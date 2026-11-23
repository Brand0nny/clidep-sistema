// Piezas con las que se arma cada submenú: los datos del diagrama (identificador, datos capturados, derivados,
// por confirmar), el libro de registros, los filtros, el registro en uso y la explicación de lo que hace el sistema.
import React, { createContext, useContext, useEffect, useState } from 'react';
import { useAccion, useDatos, Estado, hoyTxt, sumarDias } from './ui.jsx';
import { Auto, Puntos } from './iconos.jsx';

// ---------- contexto del módulo: registros elegidos y navegación entre submenús
export const Ctx = createContext(null);
export const useMesa = () => useContext(Ctx);
export const cap = (s) => (typeof s === 'string' && s ? s.charAt(0).toUpperCase() + s.slice(1) : s);

// Registro en uso de un tipo (paciente, cita, producto…): se comparte entre los submenús del módulo.
export function useElegido(tipo) {
  const m = useMesa();
  return [m.sel[tipo] || null, (r) => m.elegir(tipo, r)];
}

// ---------- campos
function Control({ c, valor, cambiar, deshabilitado }) {
  const comun = { value: valor ?? '', disabled: deshabilitado || c.soloLectura, onChange: (e) => cambiar(c.k, e.target.value), placeholder: c.ejemplo || '' };
  if (c.tipo === 'select') {
    return (
      <select {...comun}>
        <option value="">{c.vacio || 'Elige…'}</option>
        {(c.opciones || []).map((o) => <option key={o[0]} value={o[0]}>{o[1]}</option>)}
      </select>
    );
  }
  if (c.tipo === 'area') return <textarea {...comun} />;
  if (c.tipo === 'casilla') return <span className="casilla"><input type="checkbox" checked={!!Number(valor) || valor === true} disabled={deshabilitado} onChange={(e) => cambiar(c.k, e.target.checked ? 1 : 0)} />{c.texto || 'Sí'}</span>;
  const tipo = { numero: 'number', decimal: 'number', fecha: 'date', hora: 'time', correo: 'email', tel: 'tel', clave: 'password' }[c.tipo] || 'text';
  return <input type={tipo} step={c.tipo === 'decimal' ? (c.paso || '0.01') : c.tipo === 'hora' ? 900 : undefined} min={c.min} max={c.max} {...comun} />;
}

// Campo según el diagrama: der (derivado, lo calcula el sistema), fijo («estado = pendiente»), confirmar (por confirmar).
export function Dato({ c, valor, cambiar, deshabilitado }) {
  if (c.der) return <div className={'campo derivado' + (c.ancho ? ' ancho' : '')}>{cap(c.t)}<div className="valor">{c.v ?? valor ?? '—'}</div></div>;
  if (c.fijo) return <div className={'campo fijo' + (c.ancho ? ' ancho' : '')}>{cap(c.t)}<div className="valor">{c.fijo}</div></div>;
  return (
    <label className={'campo' + (c.ancho || c.tipo === 'area' ? ' ancho' : '')}>
      <span>{cap(c.t)}{(c.opcional || c.confirmar) && <span className="marca-dato">opcional</span>}</span>
      <Control c={c} valor={valor} cambiar={cambiar} deshabilitado={deshabilitado} />
      {c.ayuda && <span className="ayuda">{c.ayuda}</span>}
    </label>
  );
}

// Formulario de un submenú: identificador + datos + botón. La escritura es una transacción en el servidor.
export function Forma({ id, campos, inicial = {}, boton = 'Guardar', exito, onEnviar, despues, nota, peligro, clave, extra, alCambiar }) {
  const m = useMesa();
  const [v, setV] = useState(inicial);
  const [ejecutar, ocupado] = useAccion();
  useEffect(() => { setV(inicial); }, [clave]);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (alCambiar) alCambiar(v); }, [v]);   // eslint-disable-line react-hooks/exhaustive-deps
  const cambiar = (k, x) => setV((o) => ({ ...o, [k]: x }));
  async function enviar(e) {
    e.preventDefault();
    const r = await ejecutar(() => onEnviar(v), exito);
    if (r !== undefined && despues) despues(r, v, setV);
    if (r !== undefined && m.alTerminar) m.alTerminar();
  }
  return (
    <form onSubmit={enviar}>
      <div className="datos">{campos.filter(Boolean).map((c, i) => <Dato key={c.k || c.t + i} c={typeof c.v === 'function' ? { ...c, v: c.v(v) } : c} valor={v[c.k]} cambiar={cambiar} deshabilitado={m.soloConsulta} />)}</div>
      {extra}
      {nota && <p className="aclaracion">{nota}</p>}
      <div className="acciones">
        <button className={'btn ' + (peligro ? 'alerta' : 'prim')} disabled={ocupado || m.soloConsulta}>{ocupado ? 'Guardando…' : boton}</button>
        {m.soloConsulta && <span className="solo-consulta">Tu rol solo puede consultar esta información</span>}
      </div>
    </form>
  );
}

// Botón de una acción sobre el registro en uso (confirmar, cancelar, dar de baja…).
export function Accion({ texto, exito, hacer, despues, peligro, confirmar }) {
  const m = useMesa();
  const [ejecutar, ocupado] = useAccion();
  async function clic() {
    if (confirmar && !window.confirm(confirmar)) return;
    const r = await ejecutar(hacer, exito);
    if (r !== undefined && despues) despues(r);
    if (r !== undefined && m.alTerminar) m.alTerminar();
  }
  return <button type="button" className={'btn ' + (peligro ? 'alerta' : 'prim')} disabled={ocupado || m.soloConsulta} onClick={clic}>{ocupado ? 'Guardando…' : texto}</button>;
}

// ---------- libro de registros (tabla)
export function Libro({ columnas, filas, clave, elegido, onElegir, vacio = 'No hay registros con esos filtros.', limite }) {
  const m = useMesa();
  const acciones = onElegir && m && m.accionesFila ? m.accionesFila : null;
  if (acciones) columnas = [...columnas, { t: '', clase: () => 'col-acciones', v: (f) => <AccionesFila fila={f} acciones={acciones(f)} elegir={() => onElegir(f)} /> }];
  if (!filas) return <p className="vacio">Cargando…</p>;
  if (!filas.length) return <p className="vacio">{vacio}</p>;
  const vista = limite ? filas.slice(0, limite) : filas;
  return (
    <>
      <div className="libro-caja">
        <table className="libro">
          <thead><tr>{columnas.map((c, i) => <th key={i} className={c.num ? 'num' : ''}>{cap(c.t)}</th>)}</tr></thead>
          <tbody>
            {vista.map((f, i) => {
              const k = clave ? clave(f) : i;
              return (
                <tr key={k} className={(onElegir ? 'elegible' : '') + (elegido !== undefined && elegido !== null && elegido === k ? ' elegida' : '')} onClick={onElegir ? () => onElegir(f) : undefined}>
                  {columnas.map((c, j) => <td key={j} className={(c.num ? 'num ' : '') + (c.clase ? c.clase(f) : '')}>{c.v ? c.v(f) : (f[c.k] ?? '—')}</td>)}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="cuenta">{filas.length} registro{filas.length === 1 ? '' : 's'}{limite && filas.length > limite ? ` (se muestran ${limite})` : ''}{onElegir && !acciones ? '. Selecciona uno para continuar.' : ''}</p>
    </>
  );
}

// Acciones rápidas de una fila: botón directo (la acción principal) y menú «⋯» con las demás.
export function AccionesFila({ fila, acciones, elegir }) {
  const [abierto, setAbierto] = useState(null);   // posición del menú (fijo en la ventana, para que la tabla no lo recorte)
  const caja = React.useRef(null);
  useEffect(() => {
    if (!abierto) return undefined;
    const fuera = (e) => { if (caja.current && !caja.current.contains(e.target)) setAbierto(null); };
    const esc = (e) => { if (e.key === 'Escape') setAbierto(null); };
    const cerrar = () => setAbierto(null);
    document.addEventListener('mousedown', fuera); document.addEventListener('keydown', esc);
    window.addEventListener('scroll', cerrar, true); window.addEventListener('resize', cerrar);
    return () => { document.removeEventListener('mousedown', fuera); document.removeEventListener('keydown', esc); window.removeEventListener('scroll', cerrar, true); window.removeEventListener('resize', cerrar); };
  }, [abierto]);
  const abrir = (e) => {
    if (abierto) return setAbierto(null);
    const r = e.currentTarget.getBoundingClientRect();
    const alto = acciones.length * 44 + 16;
    const arriba = r.bottom + alto + 8 > window.innerHeight && r.top > alto;
    setAbierto({ right: Math.max(8, window.innerWidth - r.right), ...(arriba ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }) });
  };
  if (!acciones.length) return null;
  const principal = acciones.find((a) => a.principal);
  const correr = (a) => { setAbierto(null); elegir(); a.abrir(); };
  return (
    <div className="acciones-fila" ref={caja} onClick={(e) => e.stopPropagation()}>
      {principal && <button type="button" className="btn chico" onClick={() => correr(principal)}>{principal.corto}</button>}
      <button type="button" className="icono-fila" aria-label="Más acciones" aria-expanded={!!abierto} onClick={abrir}><Puntos tam={18} /></button>
      {abierto && (
        <div className="menu-fila" role="menu" style={abierto}>
          {acciones.map((a) => <button key={a.id} type="button" role="menuitem" onClick={() => correr(a)}>{a.t}</button>)}
        </div>
      )}
    </div>
  );
}

// Filtros de una consulta (los del diagrama: «(filtro)» y «(búsqueda)»).
export function Filtros({ campos, valores, cambiar }) {
  return (
    <div className="filtros">
      {campos.map((c) => {
        const cambia = (k, x) => cambiar({ ...valores, [k]: x });
        // Fecha de un día (agenda, citas): flechas para el día anterior y el siguiente, y «Hoy».
        if (c.dias) {
          const f = valores[c.k] || hoyTxt();
          return (
            <div key={c.k} className="campo campo-dia">
              <span>{cap(c.t)}</span>
              <div className="dia-nav">
                <button type="button" className="btn chico" aria-label="Día anterior" onClick={() => cambia(c.k, sumarDias(f, -1))}>‹</button>
                <Control c={c} valor={valores[c.k]} cambiar={cambia} />
                <button type="button" className="btn chico" aria-label="Día siguiente" onClick={() => cambia(c.k, sumarDias(f, 1))}>›</button>
                <button type="button" className="btn chico" disabled={f === hoyTxt()} onClick={() => cambia(c.k, hoyTxt())}>Hoy</button>
              </div>
            </div>
          );
        }
        return (
          <label key={c.k} className={'campo' + (c.tipo === 'texto' || !c.tipo ? ' texto' : '')}>
            <span>{cap(c.t)}</span>
            <Control c={c} valor={valores[c.k]} cambiar={cambia} />
          </label>
        );
      })}
    </div>
  );
}

// Género de la palabra principal (para «otra cita», «una sucursal», «otro conteo»).
const femenino = (t) => /(a|ión|d|al)$/.test(String(t).split(' ')[0]);

// Registro con el que trabaja el submenú. Si no hay, se elige aquí mismo de la lista.

export function EnUso({ tipo, etiqueta, ident, texto, children, cargar, columnas, clave, buscar, deps = [] }) {
  const [reg, setReg] = useElegido(tipo);
  const [cambiando, setCambiando] = useState(false);
  if (reg && !cambiando) {
    return (
      <>
        <div className="en-uso">
          <span className="en-uso-etq">{femenino(etiqueta) ? 'Seleccionada' : 'Seleccionado'}</span>
          <span className="que">{texto(reg)}</span>
          {reg.folio ? <span className="folio">Folio {reg.folio}</span> : /^\d+$/.test(String(clave(reg))) && <span className="folio">#{clave(reg)}</span>}
          <button type="button" className="btn quieto chico" onClick={() => setCambiando(true)}>Elegir {femenino(etiqueta) ? 'otra' : 'otro'} {etiqueta}</button>
        </div>
        {typeof children === 'function' ? children(reg, setReg) : children}
      </>
    );
  }
  return <Elegir etiqueta={etiqueta} cargar={cargar} columnas={columnas} clave={clave} buscar={buscar} deps={deps} onElegir={(r) => { setReg(r); setCambiando(false); }} />;
}
function Elegir({ etiqueta, cargar, columnas, clave, buscar, onElegir, deps }) {
  const [texto, setTexto] = useState('');
  const d = useDatos(() => cargar(texto), [texto, ...deps]);
  return (
    <div>
      <p className="elegir-titulo">Selecciona {femenino(etiqueta) ? 'una' : 'un'} {etiqueta}</p>
      {buscar && <div className="filtros"><label className="campo texto"><span>{cap(buscar)}</span><input value={texto} onChange={(e) => setTexto(e.target.value)} autoFocus /></label></div>}
      <Libro columnas={columnas} filas={d.datos} clave={clave} onElegir={onElegir} limite={40} />
    </div>
  );
}

// Submenú que hace el sistema solo: qué hace, con qué datos y, si existe, lo último que hizo.
export function NotaSistema({ que, pasos, children }) {
  return (
    <div>
      <div className="nota-sistema">
        <div className="nota-cab"><Auto tam={18} /><p>{que}</p></div>
        {pasos && <ul>{pasos.map((p) => <li key={p}>{p}</li>)}</ul>}
      </div>
      {children && <div className="nota-sigue">{children}</div>}
    </div>
  );
}

export const SiNo = ({ v, si = 'Sí', no = 'No' }) => <Estado e={Number(v) ? 'si' : 'no'} texto={Number(v) ? si : no} />;
export const opciones = (filas, k, t) => (filas || []).map((f) => [f[k], typeof t === 'function' ? t(f) : f[t]]);
