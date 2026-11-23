// Piezas de interfaz propias del sistema (sin bibliotecas de componentes).
import React, { useEffect, useState, useCallback, useRef, createContext, useContext } from 'react';
import { alCambiar } from './api.js';
import { Bien, Error as Err } from './iconos.jsx';

// ---------- avisos emergentes
const CtxToast = createContext(() => {});
export function ProveedorToast({ children }) {
  const [lista, setLista] = useState([]);
  const mostrar = useCallback((texto, tipo = 'bien') => {
    const id = Math.random();
    setLista((l) => [...l, { id, texto, tipo }]);
    setTimeout(() => setLista((l) => l.filter((x) => x.id !== id)), tipo === 'error' ? 6500 : 3800);
  }, []);
  return (
    <CtxToast.Provider value={mostrar}>
      {children}
      <div className="avisos-emergentes" role="status" aria-live="polite">
        {lista.map((t) => <div key={t.id} className={'toast ' + t.tipo}>{t.tipo === 'error' ? <Err tam={18} /> : <Bien tam={18} />}<span>{t.texto}</span></div>)}
      </div>
    </CtxToast.Provider>
  );
}
export const useToast = () => useContext(CtxToast);

// Ejecuta una acción de escritura y muestra su resultado (la transacción terminó en COMMIT o en ROLLBACK).
export function useAccion() {
  const toast = useToast();
  const [ocupado, setOcupado] = useState(false);
  const ejecutar = useCallback(async (fn, exito) => {
    setOcupado(true);
    try {
      const r = await fn();
      if (exito) toast(typeof exito === 'function' ? exito(r) : exito, 'bien');
      return r;
    } catch (e) {
      toast(e.simulada ? 'Falla simulada: no se guardó nada.' : e.message, 'error');
      return undefined;
    } finally { setOcupado(false); }
  }, [toast]);
  return [ejecutar, ocupado];
}

// Carga datos y los vuelve a pedir cuando cambian las dependencias o cuando cualquier vista escribe.
export function useDatos(fn, deps = [], { cada } = {}) {
  const [estado, setEstado] = useState({ datos: null, cargando: true, error: null });
  const fnRef = useRef(fn); fnRef.current = fn;
  const cargar = useCallback(async () => {
    try { const d = await fnRef.current(); setEstado({ datos: d, cargando: false, error: null }); }
    catch (e) { setEstado((s) => ({ ...s, cargando: false, error: e.message })); }
  }, []);
  useEffect(() => { setEstado((s) => ({ ...s, cargando: true })); cargar(); }, deps);   // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => alCambiar(cargar), [cargar]);
  useEffect(() => { if (!cada) return undefined; const t = setInterval(cargar, cada); return () => clearInterval(t); }, [cada, cargar]);
  return { ...estado, recargar: cargar };
}

// ---------- formatos
export const nombreP = (p) => [p.nombre, p.apellido_paterno, p.apellido_materno].filter(Boolean).join(' ');
export const hhmm = (h) => String(h || '').slice(0, 5);
const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
export function fechaCorta(f) { if (!f) return '—'; const [a, m, d] = String(f).slice(0, 10).split('-'); return `${Number(d)} ${MESES[Number(m) - 1]}${a !== String(new Date().getFullYear()) ? ' ' + a : ''}`; }
export function fechaLarga(f) { const d = new Date(String(f).slice(0, 10) + 'T12:00:00'); return `${DIAS[d.getDay()]} ${d.getDate()} de ${['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'][d.getMonth()]}`; }
export function fechaHora(f) { if (!f) return '—'; return fechaCorta(f) + ' ' + String(f).slice(11, 16); }
export const hoyTxt = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export function sumarDias(f, n) { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() + n); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }
export const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16); }));
export const UNIDAD = { vial: 'viales', disparo: 'disparos', pieza: 'piezas' };
export const TIPOS = {
  suplemento_polvo: 'Suplementos en polvo', pastilla: 'Pastillas', shaker: 'Shakers', medicamento: 'Medicamentos', insumo_medico: 'Insumos médicos', equipo: 'Equipo (básculas)',
};
const ESTADOS = {
  pendiente: 'Pendiente', confirmada: 'Confirmada', cancelada: 'Cancelada', no_asistio: 'No asistió', atendida: 'Atendida', consulta: 'En consulta',
  capturada: 'Por validar', validada: 'Validada', devuelta: 'Devuelta', devuelto: 'Devuelto', cerrado: 'Cerrado', abierto: 'Abierto', enviada: 'Por confirmar', surtida: 'Surtida',
  aprobado: 'Aprobado', rechazado: 'Rechazado', critico: 'Crítico', bajo: 'Bajo', normal: 'Normal', 'sin nivel': 'Sin nivel', enviado: 'Enviado', abierta: 'Abierta', cerrada: 'Cerrada',
  exitosa: 'Exitosa', fallida: 'Fallida', 'en curso': 'En curso', vigente: 'Vigente', 'por vencer': 'Por vencer', 'crítico': 'Crítico', vencido: 'Vencido', agotado: 'Agotado',
  activo: 'Vigente', finalizado: 'Finalizado', si: 'Sí', no: 'No', dano: 'Daño', merma: 'Merma', conteo: 'Conteo', venta: 'Venta', aplicacion: 'Aplicación', recepcion: 'Recepción', entrada: 'Entrada', salida: 'Salida', ajuste: 'Ajuste', primera_vez: 'Primera vez', seguimiento: 'Seguimiento', abandono: 'Abandono',
};
// «1 diferencia», «3 diferencias».
export const cuenta = (n, uno, varios) => `${n} ${Number(n) === 1 ? uno : varios}`;

// Estado de una cita: «pendiente» se muestra como «Sin confirmar».
export const EstadoCita = ({ e }) => <Estado e={e} texto={e === 'pendiente' ? 'Sin confirmar' : undefined} />;
export function Estado({ e, texto }) {
  const cls = { 'sin nivel': 'sin', 'por vencer': 'por-vencer', 'crítico': 'critico', 'en curso': 'pendiente' }[e] || e;
  return <span className={'estado e-' + cls}>{texto || ESTADOS[e] || e}</span>;
}

// ---------- piezas
export function Campo({ etiqueta, children, className = '' }) {
  return <label className={'campo ' + className}>{etiqueta}{children}</label>;
}
export function Vacio({ children }) { return <p className="vacio">{children}</p>; }
export function Cargando({ estado, children }) {
  if (estado.error) return <p className="vacio" style={{ color: 'var(--critico)' }}>{estado.error}</p>;
  if (estado.datos === null) return <p className="vacio">Cargando…</p>;
  return children;
}
export function TituloSeccion({ titulo, extra, nivel = 2 }) {
  const H = 'h' + nivel;
  return <div className="titulo-seccion"><H>{titulo}</H>{extra}</div>;
}

// Formulario controlado sencillo.
export function useForm(inicial) {
  const [v, setV] = useState(inicial);
  const campo = (k, extra = {}) => ({ value: v[k] ?? '', onChange: (e) => setV((x) => ({ ...x, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })), ...extra });
  return [v, setV, campo];
}

// Gráfica de barras agrupadas en SVG (relación semanal y similares).
export function Barras({ datos, series, alto = 220, etiqueta }) {
  const max = Math.max(1, ...datos.flatMap((d) => series.map((s) => Number(d[s.k]) || 0)));
  const ancho = Math.max(1, datos.length);
  const g = 100 / ancho;
  return (
    <figure style={{ margin: 0 }}>
      <svg viewBox={`0 0 100 ${alto / 4}`} width="100%" height={alto} preserveAspectRatio="none" role="img" aria-label={etiqueta}>
        {[0.25, 0.5, 0.75, 1].map((f) => <line key={f} x1="0" x2="100" y1={(alto / 4) * (1 - f)} y2={(alto / 4) * (1 - f)} stroke="var(--linea)" strokeWidth="0.2" />)}
        {datos.map((d, i) => series.map((s, j) => {
          const h = ((Number(d[s.k]) || 0) / max) * (alto / 4 - 2);
          const w = (g * 0.78) / series.length;
          return <rect key={i + '-' + j} x={i * g + g * 0.11 + j * w} y={alto / 4 - h} width={w * 0.92} height={h} rx="0.35" fill={s.color}><title>{`${s.t}: ${d[s.k]}`}</title></rect>;
        }))}
      </svg>
      <div style={{ display: 'grid', gridTemplateColumns: `repeat(${ancho}, minmax(0,1fr))`, fontSize: 12, color: 'var(--tinta-3)', textAlign: 'center', fontVariantNumeric: 'tabular-nums', marginTop: 6 }}>
        {datos.map((d, i) => <span key={i}>{d.etiqueta}</span>)}
      </div>
    </figure>
  );
}
export function BarrasH({ datos, color = 'var(--marca)', formato = (x) => x }) {
  const max = Math.max(1, ...datos.map((d) => Number(d.v) || 0));
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      {datos.map((d) => (
        <div key={d.t} style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 170px) minmax(0, 1fr) 54px', gap: 10, alignItems: 'center', fontSize: 13.5 }}>
          <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.t}</span>
          <span style={{ background: 'var(--lila-2)', borderRadius: 99, height: 10 }}><span style={{ display: 'block', height: '100%', width: `${(Number(d.v) / max) * 100}%`, background: d.color || color, borderRadius: 99 }} /></span>
          <b style={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>{formato(d.v)}</b>
        </div>
      ))}
    </div>
  );
}
export function Linea({ valores, alto = 64, etiqueta }) {
  if (!valores.length) return null;
  const lo = Math.min(...valores), hi = Math.max(...valores), n = valores.length;
  const pts = valores.map((v, i) => [n === 1 ? 50 : 4 + (i * 92) / (n - 1), 6 + ((hi - v) * (alto - 12)) / ((hi - lo) || 1)]);
  return (
    <svg viewBox={`0 0 100 ${alto}`} width="100%" height={alto} preserveAspectRatio="none" role="img" aria-label={etiqueta}>
      <polyline points={pts.map((p) => p.join(',')).join(' ')} fill="none" stroke="var(--marca)" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
      {pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r={i === n - 1 ? 2.4 : 1.4} fill={i === n - 1 ? 'var(--atencion)' : 'var(--marca)'} />)}
    </svg>
  );
}
export function descargarCSV(nombre, columnas, filas) {
  const esc = (v) => { const s = v === null || v === undefined ? '' : String(v); return /[",\n;]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s; };
  const txt = '﻿' + [columnas.map((c) => esc(c.t)).join(','), ...filas.map((f) => columnas.map((c) => esc(typeof c.v === 'function' ? c.v(f) : f[c.k])).join(','))].join('\r\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([txt], { type: 'text/csv;charset=utf-8' }));
  a.download = nombre; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
