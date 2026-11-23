// Datos que comparten varios módulos para sus campos de selección (vienen del Núcleo común) y pequeñas utilidades.
import React from 'react';
import { get } from '../api.js';
import { useDatos, nombreP, Estado } from '../ui.jsx';

let cache = null;
export function useListas() {
  const d = useDatos(() => (cache ? Promise.resolve(cache) : get('/nucleo/listas').then((x) => (cache = x))), []);
  return d.datos || { sucursales: [], nutriologos: [], usuarios: [], roles: [] };
}
export const limpiarListas = () => { cache = null; };

export const quitarVacios = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v !== null && v !== undefined));
export const COL_PACIENTE = [
  { t: 'folio', v: (p) => <span className="folio-paciente">{p.folio || '—'}</span>, clase: () => 'nowrap' },
  { t: 'paciente', v: (p) => <b>{nombreP(p)}</b> },
  { t: 'teléfono', k: 'telefono', clase: () => 'nowrap' },
  { t: 'tipo', v: (p) => (p.tipo_paciente ? <Estado e={p.tipo_paciente} /> : '—') },
];
// Para elegir un paciente desde cualquier submódulo (la ficha es de Recepción; aquí solo se lee).
export const PACIENTE = {
  tipo: 'paciente', etiqueta: 'paciente', ident: 'paciente', buscar: 'folio, nombre completo o teléfono',
  clave: (p) => p.id_paciente, texto: (p) => nombreP(p),
  cargar: (t) => get('/recepcion/pacientes?texto=' + encodeURIComponent(t || '')), columnas: COL_PACIENTE,
};
export const num = (x, d = 0) => (x === null || x === undefined || x === '' ? '—' : Number(x).toLocaleString('es-MX', { maximumFractionDigits: d }));
