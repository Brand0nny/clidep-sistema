// MÓDULO INVENTARIO. Bloques en el orden del diagrama:
// Catálogo de productos → Inventario → Compras → Reportes y dashboard → API.
import React, { useState } from 'react';
import { get, post, put, del, qs } from '../api.js';
import { useDatos, fechaHora, fechaCorta, hoyTxt, sumarDias, nombreP, Estado, UNIDAD, TIPOS, Barras, BarrasH, cuenta } from '../ui.jsx';
import { useMesa, Forma, Accion, Libro, Filtros, EnUso, NotaSistema, SiNo, opciones, useElegido } from '../motor.jsx';
import { useListas, quitarVacios, PACIENTE, num } from './comun.jsx';
import { descargarXlsx } from '../xlsx.js';

const TIPOS_OPC = Object.entries(TIPOS);
const unidad = (u, n) => (Number(n) === 1 ? u : UNIDAD[u] || u);
function useSucursalInv() {
  const { usuario } = useMesa();
  const l = useListas();
  const [s, setS] = useState('');
  return { fija: usuario.id_sucursal || null, s: usuario.id_sucursal || s, setS, l, opc: opciones(l.sucursales, 'id_sucursal', 'nombre') };
}
const campoSucursal = (su, vacio = 'Todas') => (su.fija ? [] : [{ k: 'id_sucursal', t: 'sucursal', tipo: 'select', vacio, opciones: su.opc }]);

// =================================================================== CATÁLOGO DE PRODUCTOS
const COL_PROD = [
  { t: 'nombre', v: (p) => <b>{p.nombre}</b> },
  { t: 'tipo de producto', v: (p) => TIPOS[p.tipo_producto] },
  { t: 'unidad', k: 'unidad_base' },
  { t: 'movimientos', k: 'movimientos', num: true },
  { t: 'activo', v: (p) => <SiNo v={p.activo} /> },
];
const CLAVE_TIPO = { suplemento_polvo: 'inventario.suplementos_en_polvo', pastilla: 'inventario.pastillas', shaker: 'inventario.shakers', medicamento: 'inventario.medicamentos', insumo_medico: 'inventario.insumos_medicos', equipo: 'inventario.equipo_basculas' };
function BuscarCatalogo() {
  const { ir, elegir } = useMesa();
  const [f, setF] = useState({ texto: '', tipo: '', activo: '' });
  const [p, setP] = useElegido('producto');
  const d = useDatos(() => get('/inventario/productos' + qs(f)), [f.texto, f.tipo, f.activo]);
  return (
    <div>
      <Filtros valores={f} cambiar={setF} campos={[{ k: 'texto', t: 'nombre' }, { k: 'tipo', t: 'tipo de producto', tipo: 'select', vacio: 'Todos', opciones: TIPOS_OPC }, { k: 'activo', t: 'activo', tipo: 'select', vacio: 'Todos', opciones: [['1', 'Activos'], ['0', 'Dados de baja']] }]} />
      <Libro columnas={COL_PROD} filas={d.datos} clave={(x) => x.id_producto} elegido={p && p.id_producto} onElegir={setP} />
      {p && <div className="acciones"><button className="btn" onClick={() => { elegir('producto_' + p.tipo_producto, p); ir('modificar', CLAVE_TIPO[p.tipo_producto]); }}>Abrir {p.nombre} en {TIPOS[p.tipo_producto]}</button></div>}

    </div>
  );
}
const PRODUCTO = { tipo: 'producto', etiqueta: 'producto', ident: 'producto', clave: (p) => p.id_producto, texto: (p) => `${p.nombre} · ${TIPOS[p.tipo_producto]}`, cargar: (t) => get('/inventario/productos' + qs({ texto: t, activo: 1 })), columnas: COL_PROD, buscar: 'nombre' };
function Presentaciones() {
  return <EnUso {...PRODUCTO}>{(p) => <ListaPresentaciones p={p} />}</EnUso>;
}
function ListaPresentaciones({ p }) {
  const d = useDatos(() => get('/inventario/presentaciones?id_producto=' + p.id_producto), [p.id_producto]);
  return (
    <div>
      <Libro columnas={[{ t: 'nombre (caja, pluma)', v: (x) => <b>{x.nombre}</b> }, { t: 'factor de conversión', v: (x) => `${x.factor_conversion} ${unidad(p.unidad_base, x.factor_conversion)}` },
        { t: '', v: (x) => <Accion peligro texto="Quitar" exito="Presentación quitada." hacer={() => del('/inventario/presentaciones/' + x.id_presentacion)} despues={d.recargar} /> }]} filas={d.datos} clave={(x) => x.id_presentacion} vacio="Sin presentaciones." />
      <h3>Agregar presentación</h3>
      <Forma id={['id_presentacion', null]} clave={p.id_producto + '-' + (d.datos || []).length} boton="Agregar presentación" exito="Presentación agregada."
        campos={[{ k: 'nombre', t: 'nombre (caja, pluma)' }, { k: 'factor_conversion', t: `factor de conversión (${UNIDAD[p.unidad_base] || p.unidad_base} por presentación)`, tipo: 'numero', min: 1 }]}
        onEnviar={(v) => post('/inventario/presentaciones', { ...v, id_producto: p.id_producto })} despues={(r, v, setV) => { setV({}); d.recargar(); }} />
    </div>
  );
}

// Submódulos por tipo de producto: Consultar · Dar de alta · Modificar · Dar de baja o reactivar (+ Consumibles en Medicamentos).
const TIPO_CFG = {
  suplemento_polvo: { pl: 'suplementos', filtros: [{ k: 'servicios', t: 'servicios', tipo: 'numero' }, { k: 'sabor', t: 'sabor' }], campos: [{ k: 'servicios', t: 'servicios', tipo: 'numero' }, { k: 'sabor', t: 'sabor' }], col: [{ t: 'servicios', k: 'servicios', num: true }, { t: 'sabor', k: 'sabor' }] },
  pastilla: { pl: 'pastillas', filtros: [{ k: 'tipo_pastilla', t: 'tipo' }], campos: [{ k: 'tipo_pastilla', t: 'tipo' }], col: [{ t: 'tipo', k: 'tipo_pastilla' }] },
  shaker: { pl: 'shakers', filtros: [{ k: 'color', t: 'color' }], campos: [{ k: 'color', t: 'color' }], col: [{ t: 'color', k: 'color' }] },
  medicamento: { pl: 'medicamentos', filtros: [{ k: 'envase', t: 'envase', tipo: 'select', vacio: 'Todos', opciones: [['vial', 'Vial'], ['pluma', 'Pluma']] }],
    campos: [{ k: 'envase', t: 'envase (vial, pluma)', tipo: 'select', opciones: [['vial', 'Vial'], ['pluma', 'Pluma']] }, { k: 'concentracion_mg', t: 'concentración mg', tipo: 'decimal', paso: '0.001' }, { k: 'disparos_por_pluma', t: 'disparos por pluma (p. ej. 16)', tipo: 'numero', opcional: true }],
    col: [{ t: 'envase', k: 'envase' }, { t: 'concentración mg', v: (p) => num(p.concentracion_mg, 3), num: true }, { t: 'disparos por pluma', v: (p) => p.disparos_por_pluma || '—', num: true }], nota: 'El inventario se lleva por vial o por disparo, según el envase.' },
  insumo_medico: { pl: 'insumos', filtros: [{ k: 'tipo_insumo', t: 'tipo' }], campos: [{ k: 'tipo_insumo', t: 'tipo' }], col: [{ t: 'tipo', k: 'tipo_insumo' }] },
  equipo: { pl: 'básculas', filtros: [{ k: 'tipo_bascula', t: 'tipo' }], campos: [{ k: 'tipo_bascula', t: 'tipo de báscula' }, { k: 'numero_serie', t: 'número de serie', confirmar: true }], col: [{ t: 'tipo de báscula', k: 'tipo_bascula' }, { t: 'número de serie', v: (p) => p.numero_serie || '—' }] },
};
const columnasTipo = (tipo) => [COL_PROD[0], ...TIPO_CFG[tipo].col, COL_PROD[2], COL_PROD[4]];
const productoTipo = (tipo) => ({ ...PRODUCTO, tipo: 'producto_' + tipo, etiqueta: TIPOS[tipo].toLowerCase().replace(/s( |$)/g, '$1').trim(), cargar: (t) => get('/inventario/productos' + qs({ texto: t, tipo })), columnas: columnasTipo(tipo) });
function ConsultarTipo() {
  const { sub } = useMesa(); const tipo = sub.tipo; const cfg = TIPO_CFG[tipo];
  const [f, setF] = useState({ texto: '', activo: '' });
  const [p, setP] = useElegido('producto_' + tipo);
  const d = useDatos(() => get('/inventario/productos' + qs({ ...f, tipo })), [tipo, ...Object.values(f)]);
  return (
    <div>
      <Filtros valores={f} cambiar={setF} campos={[{ k: 'texto', t: 'nombre' }, ...cfg.filtros, { k: 'activo', t: 'activo', tipo: 'select', vacio: 'Todos', opciones: [['1', 'Activos'], ['0', 'Dados de baja']] }]} />
      <Libro columnas={columnasTipo(tipo)} filas={d.datos} clave={(x) => x.id_producto} elegido={p && p.id_producto} onElegir={setP} />
    </div>
  );
}
function AltaTipo() {
  const { sub, elegir } = useMesa(); const tipo = sub.tipo; const cfg = TIPO_CFG[tipo];
  return <Forma id={['id_producto', null]} clave={tipo} boton={sub.submenus[1].t} exito="Producto dado de alta. Agrégalo a cada sucursal desde Existencias y alertas."
    campos={[{ k: 'nombre', t: 'nombre' }, ...cfg.campos]} nota={cfg.nota}
    onEnviar={(v) => post('/inventario/productos', { ...quitarVacios(v), tipo_producto: tipo })} despues={(r, v, setV) => { elegir('producto_' + tipo, { ...v, id_producto: r.id_producto, tipo_producto: tipo, activo: 1 }); setV({}); }} />;
}
function ModificarTipo() {
  const { sub } = useMesa(); const tipo = sub.tipo; const cfg = TIPO_CFG[tipo];
  return <EnUso {...productoTipo(tipo)}>{(p, setP) => <Forma id={['id_producto', p.id_producto]} clave={p.id_producto} inicial={p} boton="Guardar cambios" exito="Producto modificado."
    campos={[{ k: 'nombre', t: 'nombre' }, ...cfg.campos.map((c) => ({ ...c, t: c.t.replace(/ \(.*\)$/, '').replace(' (texto libre)', '') }))]}
    onEnviar={(v) => put('/inventario/productos/' + p.id_producto, Object.fromEntries(['nombre', ...cfg.campos.map((c) => c.k)].map((k) => [k, v[k] ?? null])))} despues={(r, v) => setP({ ...p, ...v })} />}</EnUso>;
}
function BajaTipo() {
  const { sub } = useMesa(); const tipo = sub.tipo;
  return (
    <EnUso {...productoTipo(tipo)}>
      {(p, setP) => (
        <div>
          <div className="datos"><div className="campo fijo">Estado actual<div className="valor">{p.activo ? 'Activo' : 'Dado de baja'}</div></div></div>
          <div className="acciones"><Accion peligro={!!p.activo} texto={sub.submenus[3].t.replace('Dar de baja o reactivar', p.activo ? 'Dar de baja' : 'Reactivar')} exito="Cambios guardados."
            hacer={() => post(`/inventario/productos/${p.id_producto}/activo`)} despues={(r) => setP(r.borrado ? null : { ...p, activo: p.activo ? 0 : 1 })} /></div>
          <p className="aclaracion">Si el producto ya tuvo movimientos, solo se da de baja y su historial se conserva.</p>
        </div>
      )}
    </EnUso>
  );
}
function Consumibles() {
  return <EnUso {...productoTipo('medicamento')} ident="id_medicamento">{(m) => <ListaConsumibles m={m} />}</EnUso>;
}
function ListaConsumibles({ m }) {
  const d = useDatos(() => get('/inventario/consumibles?id_medicamento=' + m.id_producto), [m.id_producto]);
  const ins = useDatos(() => get('/inventario/productos?tipo=insumo_medico&activo=1'), []);
  return (
    <div>
      <Libro columnas={[{ t: 'insumo', v: (x) => <b>{x.insumo}</b> },
        { t: 'cantidad por aplicación', v: (x) => <CantidadConsumible x={x} despues={d.recargar} /> },
        { t: '', v: (x) => <Accion peligro texto="Quitar" exito="Insumo quitado." hacer={() => del(`/inventario/consumibles/${x.id_medicamento}/${x.id_insumo}`)} despues={d.recargar} /> }]}
        filas={d.datos} clave={(x) => x.id_insumo} vacio="Este medicamento no tiene consumibles registrados." />
      <h3>Agregar consumible</h3>
      <Forma clave={m.id_producto + '-' + (d.datos || []).length} boton="Agregar consumible" exito="Insumo agregado."
        campos={[{ k: 'id_insumo', t: 'insumo', tipo: 'select', opciones: opciones((ins.datos || []).filter((i) => !(d.datos || []).some((x) => x.id_insumo === i.id_producto)), 'id_producto', 'nombre') }, { k: 'cantidad', t: 'cantidad por aplicación', tipo: 'decimal', confirmar: true, opcional: true }]}
        nota="Si no indicas la cantidad, se descuenta 1 por aplicación." onEnviar={(v) => post('/inventario/consumibles', { ...quitarVacios(v), id_medicamento: m.id_producto })} despues={(r, v, setV) => { setV({}); d.recargar(); }} />
    </div>
  );
}
function CantidadConsumible({ x, despues }) {
  const [v, setV] = useState(x.cantidad ?? '');
  const { soloConsulta } = useMesa();
  return <span style={{ display: 'flex', gap: 6 }}><input className="entrada" type="number" step="0.01" value={v} placeholder="1" disabled={soloConsulta} onChange={(e) => setV(e.target.value)} />
    {String(v) !== String(x.cantidad ?? '') && <Accion texto="Guardar" exito="Cantidad modificada." hacer={() => put(`/inventario/consumibles/${x.id_medicamento}/${x.id_insumo}`, { cantidad: v === '' ? null : v })} despues={despues} />}</span>;
}

// =================================================================== INVENTARIO · Existencias y alertas
const COL_EX = [
  { t: 'sucursal', k: 'sucursal' },
  { t: 'producto', v: (e) => <b>{e.producto}</b> },
  { t: 'stock actual', v: (e) => `${e.stock_actual}`, num: true },
  { t: 'stock oficial', k: 'stock_oficial', num: true },
  { t: 'mínimo', k: 'stock_minimo', num: true },
  { t: 'crítico', k: 'punto_critico', num: true },
  { t: 'semáforo', v: (e) => <Estado e={e.semaforo} /> },
];
const EXISTENCIA = (su) => ({ tipo: 'existencia', etiqueta: 'producto de la sucursal', ident: 'id_sucursal · id_producto', clave: (e) => `${e.id_sucursal}·${e.id_producto}`, texto: (e) => `${e.producto} · ${e.sucursal}`,
  cargar: (t) => get('/inventario/existencias' + qs({ texto: t, id_sucursal: su.s })), columnas: COL_EX, buscar: 'producto', deps: [su.s] });
function ConsultarExistencias() {
  const su = useSucursalInv();
  const [f, setF] = useState({ texto: '', tipo: '', alerta: '' });
  const [e, setE] = useElegido('existencia');
  const d = useDatos(() => get('/inventario/existencias' + qs({ ...f, id_sucursal: su.s })), [su.s, f.texto, f.tipo, f.alerta]);
  return (
    <div>
      <Filtros valores={{ ...f, id_sucursal: su.s }} cambiar={(v) => { if (!su.fija) su.setS(v.id_sucursal); setF(v); }} campos={[...campoSucursal(su), { k: 'texto', t: 'producto' }, { k: 'tipo', t: 'tipo', tipo: 'select', vacio: 'Todos', opciones: TIPOS_OPC }, { k: 'alerta', t: 'solo en alerta', tipo: 'select', vacio: 'Todos', opciones: [['1', 'Solo bajo o crítico']] }]} />
      <Libro columnas={COL_EX} filas={d.datos} clave={(x) => `${x.id_sucursal}·${x.id_producto}`} elegido={e && `${e.id_sucursal}·${e.id_producto}`} onElegir={setE} limite={200} />
    </div>
  );
}
const NIVELES = [
  { k: 'stock_oficial', t: 'stock oficial', tipo: 'numero', min: 0 }, { k: 'stock_minimo', t: 'stock mínimo', tipo: 'numero', min: 0 },
  { k: 'stock_maximo', t: 'stock máximo', tipo: 'numero', min: 0, confirmar: true }, { k: 'punto_reorden', t: 'punto de reorden', tipo: 'numero', min: 0, confirmar: true },
  { k: 'punto_critico', t: 'punto crítico', tipo: 'numero', min: 0 },
];
function AltaEnSucursal() {
  const su = useSucursalInv();
  const [s, setS] = useState(su.s || '');
  const suc = su.fija || s || (su.l.sucursales[0] && su.l.sucursales[0].id_sucursal);
  const falt = useDatos(() => (suc ? get('/inventario/existencias/faltantes?id_sucursal=' + suc) : Promise.resolve([])), [suc]);
  return (
    <div>
      {!su.fija && <div className="filtros"><label className="campo"><span>Sucursal</span><select value={suc || ''} onChange={(e) => setS(e.target.value)}>{su.opc.map((o) => <option key={o[0]} value={o[0]}>{o[1]}</option>)}</select></label></div>}
      <Forma id={['id_sucursal', suc]} clave={suc + '-' + (falt.datos || []).length} boton="Dar de alta en la sucursal" exito="Producto dado de alta en la sucursal."
        campos={[{ k: 'id_producto', t: 'producto', tipo: 'select', vacio: (falt.datos || []).length ? 'Elige…' : 'Todos los productos activos ya están en la sucursal', opciones: opciones(falt.datos, 'id_producto', 'nombre') }, ...NIVELES]}
        nota="El producto empieza con stock 0 y aumenta al recibir mercancía." onEnviar={(v) => post('/inventario/existencias', { ...quitarVacios(v), id_sucursal: suc })} despues={(r, v, setV) => { setV({}); falt.recargar(); }} />
    </div>
  );
}
function ModificarNiveles() {
  const su = useSucursalInv();
  return <EnUso {...EXISTENCIA(su)}>{(e, setE) => <Forma id={['id_sucursal · id_producto', `${e.id_sucursal} · ${e.id_producto}`]} clave={`${e.id_sucursal}-${e.id_producto}`} inicial={e} boton="Guardar niveles" exito="Niveles modificados."
    campos={NIVELES} nota="Para corregir el stock actual, registra un ajuste o una merma." onEnviar={(v) => put(`/inventario/existencias/${e.id_sucursal}/${e.id_producto}`, Object.fromEntries(NIVELES.map((n) => [n.k, v[n.k] ?? null])))} despues={(r, v) => setE({ ...e, ...v })} />}</EnUso>;
}
function BajaDeSucursal() {
  const su = useSucursalInv();
  return (
    <EnUso {...EXISTENCIA(su)}>
      {(e, setE) => (
        <div>
          <div className="datos"><div className="campo fijo">Stock actual<div className="valor">{e.stock_actual}</div></div></div>
          <div className="acciones"><Accion peligro texto="Dar de baja de la sucursal" exito="Producto dado de baja de la sucursal." hacer={() => del(`/inventario/existencias/${e.id_sucursal}/${e.id_producto}`)} despues={() => setE(null)} /></div>
          <p className="aclaracion">Solo se puede dar de baja si su stock actual es 0. Su historial se conserva.</p>
        </div>
      )}
    </EnUso>
  );
}
function Alertas() {
  const su = useSucursalInv();
  const d = useDatos(() => get('/inventario/existencias' + qs({ alerta: 1, id_sucursal: su.s })), [su.s]);
  return (
    <NotaSistema que="Cuando un producto llega a su stock mínimo o a su punto crítico, el nutriólogo de la sucursal recibe un aviso automáticamente.">
      <h3 style={{ marginTop: 0 }}>Productos en alerta ahora</h3>
      <Libro columnas={COL_EX} filas={d.datos} clave={(x) => `${x.id_sucursal}·${x.id_producto}`} vacio="Ningún producto en alerta." />
    </NotaSistema>
  );
}

// =================================================================== INVENTARIO · Lotes y caducidad
const COL_LOTE = [
  { t: 'producto', v: (l) => <b>{l.producto}</b> },
  { t: 'código de lote', v: (l) => <span className="mono">{l.codigo}</span> },
  { t: 'fecha de caducidad', v: (l) => fechaCorta(l.fecha_caducidad) },
  { t: 'cantidad disponible', k: 'saldo', num: true },
  { t: 'estado', v: (l) => <Estado e={l.estado} /> },
];
const LOTE = { tipo: 'lote', etiqueta: 'lote', ident: 'lote', clave: (l) => l.id_lote, texto: (l) => `${l.producto} · ${l.codigo}`, cargar: () => get('/inventario/lotes'), columnas: COL_LOTE };
function ConsultarLotes() {
  const su = useSucursalInv();
  const prods = useDatos(() => get('/inventario/productos?activo=1'), []);
  const [f, setF] = useState({ id_producto: '' });
  const [l, setL] = useElegido('lote');
  const d = useDatos(() => get('/inventario/lotes' + qs({ ...f, id_sucursal: su.s })), [f.id_producto, su.s]);
  return (
    <div>
      <Filtros valores={{ ...f, id_sucursal: su.s }} cambiar={(v) => { if (!su.fija) su.setS(v.id_sucursal); setF(v); }} campos={[{ k: 'id_producto', t: 'producto', tipo: 'select', vacio: 'Todos', opciones: opciones(prods.datos, 'id_producto', 'nombre') }, ...campoSucursal(su)]} />
      <Libro columnas={COL_LOTE} filas={d.datos} clave={(x) => x.id_lote} elegido={l && l.id_lote} onElegir={setL} />
    </div>
  );
}
function AltaLote() {
  const prods = useDatos(() => get('/inventario/productos?activo=1'), []);
  const { elegir } = useMesa();
  return <Forma id={['id_lote', null]} clave="alta" boton="Dar de alta lote" exito="Lote dado de alta."
    campos={[{ k: 'id_producto', t: 'producto', tipo: 'select', opciones: opciones(prods.datos, 'id_producto', 'nombre') }, { k: 'codigo', t: 'código de lote' }, { k: 'fecha_caducidad', t: 'fecha de caducidad', tipo: 'fecha', ayuda: 'Obligatoria en medicamentos.' }]}
    onEnviar={(v) => post('/inventario/lotes', quitarVacios(v))} despues={(r, v, setV) => { elegir('lote', { ...v, id_lote: r.id_lote, producto: (prods.datos.find((p) => Number(p.id_producto) === Number(v.id_producto)) || {}).nombre }); setV({}); }} />;
}
function ModificarLote() {
  return <EnUso {...LOTE}>{(l, setL) => <Forma id={['id_lote', l.id_lote]} clave={l.id_lote} inicial={{ codigo: l.codigo, fecha_caducidad: l.fecha_caducidad ? String(l.fecha_caducidad).slice(0, 10) : '' }} boton="Guardar cambios" exito="Lote modificado."
    campos={[{ k: 'codigo', t: 'código de lote' }, { k: 'fecha_caducidad', t: 'fecha de caducidad', tipo: 'fecha' }]} 
    onEnviar={(v) => put('/inventario/lotes/' + l.id_lote, v)} despues={(r, v) => setL({ ...l, ...v })} />}</EnUso>;
}
function Proximos() {
  const su = useSucursalInv();
  const d = useDatos(() => get('/inventario/lotes/por-vencer' + qs({ id_sucursal: su.s })), [su.s]);
  const dias = (f) => Math.round((new Date(String(f).slice(0, 10) + 'T12:00:00') - new Date(hoyTxt() + 'T12:00:00')) / 86400000);
  return (
    <div>
      {!su.fija && <Filtros valores={{ id_sucursal: su.s }} cambiar={(v) => su.setS(v.id_sucursal)} campos={campoSucursal(su)} />}
      <Libro columnas={[COL_LOTE[0], COL_LOTE[1], { t: 'sucursal', v: (l) => l.sucursal }, { t: 'fecha de caducidad', v: (l) => fechaCorta(l.fecha_caducidad) },
        { t: 'días para vencer', v: (l) => dias(l.fecha_caducidad), num: true, clase: (l) => (dias(l.fecha_caducidad) < 0 || l.estado === 'crítico' ? 'neg' : '') }, { t: 'stock', k: 'stock', num: true }, { t: 'estado', v: (l) => <Estado e={l.estado} /> }]}
        filas={d.datos} clave={(l) => `${l.id_lote}-${l.id_sucursal}`} vacio="Ningún lote por vencer." />
      <p className="aclaracion">Los días de aviso se configuran en Núcleo común › Parámetros del sistema.</p>
    </div>
  );
}

// =================================================================== INVENTARIO · Movimientos
const COL_MOV = [
  { t: 'folio', v: (m) => <span className="mono">{m.id_movimiento}</span> },
  { t: 'fecha y hora', v: (m) => <span className="mono">{fechaHora(m.fecha_hora)}</span> },
  { t: 'tipo', v: (m) => <Estado e={m.tipo === 'entrada' ? 'confirmada' : m.tipo === 'salida' ? 'sin' : 'pendiente'} texto={{ entrada: 'Entrada', salida: 'Salida', ajuste: 'Ajuste' }[m.tipo] || m.tipo} /> },
  { t: 'motivo', v: (m) => m.motivo || '—' },
  { t: 'sucursal', k: 'sucursal' },
  { t: 'usuario', k: 'usuario' },
  { t: 'producto', v: (m) => <b>{m.producto}</b> },
  { t: 'lote', v: (m) => <span className="mono">{m.lote || '—'}</span> },
  { t: 'efecto en stock', v: (m) => (Number(m.efecto) > 0 ? '+' : '') + m.efecto, num: true, clase: (m) => (Number(m.efecto) < 0 ? 'neg' : Number(m.efecto) > 0 ? 'pos' : '') },
];
function ConsultarMovimientos() {
  const su = useSucursalInv();
  const [f, setF] = useState({ tipo: '', desde: sumarDias(hoyTxt(), -14), hasta: hoyTxt() });
  const d = useDatos(() => get('/inventario/movimientos' + qs({ ...f, id_sucursal: su.s })), [su.s, f.tipo, f.desde, f.hasta]);
  return (
    <div>
      <Filtros valores={{ ...f, id_sucursal: su.s }} cambiar={(v) => { if (!su.fija) su.setS(v.id_sucursal); setF(v); }} campos={[{ k: 'tipo', t: 'tipo', tipo: 'select', vacio: 'Entrada, salida y ajuste', opciones: [['entrada', 'Entrada'], ['salida', 'Salida'], ['ajuste', 'Ajuste']] }, ...campoSucursal(su), { k: 'desde', t: 'desde', tipo: 'fecha' }, { k: 'hasta', t: 'hasta', tipo: 'fecha' }]} />
      <Libro columnas={COL_MOV} filas={d.datos} clave={(m) => `${m.id_movimiento}-${m.renglon}`} limite={250} />
      <p className="aclaracion">Los ajustes pendientes de aprobación todavía no cambian el stock.</p>
    </div>
  );
}
function MovimientosDelSistema({ motivo, que, datos }) {
  const d = useDatos(() => get('/inventario/movimientos' + qs({ motivo, desde: sumarDias(hoyTxt(), -30) })), [motivo]);
  return <NotaSistema que={que}><h3>Últimos 30 días</h3><Libro columnas={COL_MOV} filas={d.datos} clave={(m) => `${m.id_movimiento}-${m.renglon}`} limite={60} /></NotaSistema>;
}
const EntradasRecepcion = () => <MovimientosDelSistema motivo="recepcion" que="Cuando la coordinadora valida una entrega de mercancía, lo recibido se suma automáticamente al stock de la sucursal." />;
const SalidasAplicacion = () => <MovimientosDelSistema motivo="aplicacion" que="Cuando el nutriólogo aplica una dosis, el medicamento y sus insumos se descuentan automáticamente del stock." />;
function Venta() {
  const su = useSucursalInv();
  const [s, setS] = useState('');
  const suc = su.fija || s || (su.l.sucursales[0] && su.l.sucursales[0].id_sucursal);
  const [p, setP] = useElegido('paciente');
  const [conPaciente, setConPaciente] = useState(false);
  const ex = useDatos(() => (suc ? get('/inventario/existencias?id_sucursal=' + suc) : Promise.resolve([])), [suc]);
  const vendibles = (ex.datos || []).filter((e) => ['suplemento_polvo', 'pastilla', 'shaker'].includes(e.tipo_producto) && e.activo);
  const [ren, setRen] = useState([{ id_producto: '', cantidad: 1 }]);
  const cambiar = (i, k, v) => setRen((r) => r.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  return (
    <div>
      <div className="datos">
        {su.fija ? <div className="campo fijo">Sucursal<div className="valor">{su.l.sucursales.find((x) => x.id_sucursal === su.fija)?.nombre || su.fija}</div></div>
          : <label className="campo"><span>Sucursal</span><select value={suc || ''} onChange={(e) => setS(e.target.value)}>{su.opc.map((o) => <option key={o[0]} value={o[0]}>{o[1]}</option>)}</select></label>}
        <label className="campo"><span>Paciente<span className="marca-dato">opcional</span></span><span className="casilla"><input type="checkbox" checked={conPaciente && !!p} disabled={!p} onChange={(e) => setConPaciente(e.target.checked)} />{p ? `Registrar a nombre de ${nombreP(p)}` : 'Elige un paciente abajo'}</span></label>
      </div>
      {!p && <details style={{ marginTop: 10 }}><summary className="pequeno">Elegir paciente (opcional)</summary><EnUso {...PACIENTE}>{() => null}</EnUso></details>}
      <h3>Productos</h3>
      <table className="libro"><thead><tr><th>Producto</th><th className="num">En existencia</th><th className="num">Cantidad</th><th /></tr></thead>
        <tbody>{ren.map((r, i) => {
          const e = vendibles.find((x) => Number(x.id_producto) === Number(r.id_producto));
          return <tr key={i}><td><select className="entrada" style={{ maxWidth: 360 }} value={r.id_producto} onChange={(x) => cambiar(i, 'id_producto', x.target.value)}><option value="">Elige…</option>{vendibles.map((v) => <option key={v.id_producto} value={v.id_producto}>{v.producto}</option>)}</select></td>
            <td className="num">{e ? e.stock_actual : '—'}</td><td className="num"><input className="entrada" type="number" min="1" value={r.cantidad} onChange={(x) => cambiar(i, 'cantidad', x.target.value)} /></td>
            <td>{ren.length > 1 && <button className="btn quieto chico" onClick={() => setRen((x) => x.filter((_, j) => j !== i))}>Quitar</button>}</td></tr>;
        })}</tbody></table>
      <div className="acciones">
        <button className="btn chico" onClick={() => setRen((r) => [...r, { id_producto: '', cantidad: 1 }])}>Agregar otro producto</button>
        <Accion texto="Registrar salida por venta" exito="Venta registrada."
          hacer={() => post('/inventario/ventas', { id_sucursal: suc, id_paciente: conPaciente && p ? p.id_paciente : null, renglones: ren.filter((r) => r.id_producto) })} despues={() => { setRen([{ id_producto: '', cantidad: 1 }]); ex.recargar(); }} />
      </div>
      <p className="aclaracion">Solo se venden suplementos, pastillas y shakers. Se descuenta primero del lote que vence antes.</p>
    </div>
  );
}
function Merma() {
  const su = useSucursalInv();
  const [s, setS] = useState('');
  const suc = su.fija || s || (su.l.sucursales[0] && su.l.sucursales[0].id_sucursal);
  const ex = useDatos(() => (suc ? get('/inventario/existencias?id_sucursal=' + suc) : Promise.resolve([])), [suc]);
  const [prod, setProd] = useState('');
  const lotes = useDatos(() => (prod ? get('/inventario/lotes' + qs({ id_producto: prod, id_sucursal: suc })) : Promise.resolve([])), [prod, suc]);
  return (
    <div>
      {!su.fija && <div className="filtros"><label className="campo"><span>Sucursal</span><select value={suc || ''} onChange={(e) => setS(e.target.value)}>{su.opc.map((o) => <option key={o[0]} value={o[0]}>{o[1]}</option>)}</select></label></div>}
      <Forma id={['id_movimiento', null]} clave={suc} boton="Registrar merma o daño" exito="Merma registrada. Queda pendiente de aprobación."
        campos={[{ t: 'registro', der: true, v: 'quien registra, al registrar' },
          { k: 'id_producto', t: 'producto', tipo: 'select', opciones: opciones((ex.datos || []).filter((e) => Number(e.stock_actual) > 0), 'id_producto', (e) => `${e.producto} (${e.stock_actual})`) },
          { k: 'id_lote', t: 'lote', tipo: 'select', vacio: 'El que vence primero', opciones: opciones((lotes.datos || []).filter((l) => Number(l.saldo) > 0), 'id_lote', (l) => `${l.codigo} · ${l.saldo}`), opcional: true },
          { k: 'cantidad', t: 'cantidad que se perdió', tipo: 'numero', min: 1 }, { k: 'causa', t: 'causa (merma, daño)', tipo: 'select', opciones: [['merma', 'Merma'], ['dano', 'Daño']] }, { k: 'motivo', t: 'motivo (qué pasó)', tipo: 'area' }]}
        nota="La coordinadora debe aprobarla para que se descuente del stock."
        onEnviar={(v) => post('/inventario/mermas', { ...quitarVacios(v), id_sucursal: suc })} despues={(r, v, setV) => { setV({}); setProd(''); }}
        alCambiar={(v) => { if ((v.id_producto || '') !== prod) setProd(v.id_producto || ''); }} />
    </div>
  );
}
// =================================================================== INVENTARIO · Conteo semanal
const COL_CONTEO = [
  { t: 'sucursal', k: 'sucursal' },
  { t: 'usuario', k: 'nutriologo' },
  { t: 'fecha de cierre', v: (c) => fechaCorta(c.fecha_cierre) },
  { t: 'estado', v: (c) => <Estado e={c.estado} /> },
  { t: 'diferencias', k: 'diferencias', num: true },
  { t: 'ajustes pendientes', k: 'pendientes', num: true },
];
const CONTEO = (estado) => ({ tipo: 'conteo', etiqueta: 'conteo', ident: 'conteo', clave: (c) => c.id_conteo, texto: (c) => `${c.sucursal} · ${fechaCorta(c.fecha_cierre)} · ${c.nutriologo}`, cargar: () => get('/inventario/conteos' + qs({ estado })), columnas: COL_CONTEO });
function CierreSabado() {
  const su = useSucursalInv();
  const [f, setF] = useState({ estado: '' });
  const [c, setC] = useElegido('conteo');
  const d = useDatos(() => get('/inventario/conteos' + qs({ ...f, id_sucursal: su.s })), [su.s, f.estado]);
  return (
    <div>
      <Filtros valores={{ ...f, id_sucursal: su.s }} cambiar={(v) => { if (!su.fija) su.setS(v.id_sucursal); setF(v); }} campos={[...campoSucursal(su), { k: 'estado', t: 'estado (abierto, devuelto, cerrado)', tipo: 'select', vacio: 'Todos', opciones: [['abierto', 'Abierto'], ['devuelto', 'Devuelto'], ['cerrado', 'Cerrado']] }]} />
      <Libro columnas={COL_CONTEO} filas={d.datos} clave={(x) => x.id_conteo} elegido={c && c.id_conteo} onElegir={setC} />
      <p className="aclaracion">Los conteos se capturan desde la App móvil.</p>
    </div>
  );
}
// Foto pequeña que se abre en grande.
const Miniatura = ({ url, texto }) => (url ? <a href={url} target="_blank" rel="noreferrer" onClick={(e) => e.stopPropagation()}><img className="miniatura" src={url} alt={texto} /></a> : '—');
function DetalleConteo({ c, children }) {
  const d = useDatos(() => get('/inventario/conteos/' + c.id_conteo), [c.id_conteo]);
  if (!d.datos) return <p className="vacio">Cargando…</p>;
  return children(d.datos, d.recargar);
}
function FotosConteo() {
  return (
    <EnUso {...CONTEO()}>
      {(c) => <DetalleConteo c={c}>{(x) => {
        const fotos = x.detalle.filter((r) => r.foto);
        return (
          <div>
            {fotos.length ? <div className="fotos">{fotos.map((r) => <figure key={r.id_producto}><a href={r.foto} target="_blank" rel="noreferrer"><img src={r.foto} alt={'Foto del conteo de ' + r.producto} /></a><figcaption>{r.producto} · físico {r.stock_fisico}</figcaption></figure>)}</div>
              : <p className="vacio">Este conteo no tiene fotos.</p>}

          </div>
        );
      }}</DetalleConteo>}
    </EnUso>
  );
}
function DiferenciasConteo() {
  return (
    <EnUso {...CONTEO()}>
      {(c) => <DetalleConteo c={c}>{(x) => (
        <Libro columnas={[{ t: 'producto', v: (r) => <b>{r.producto}</b> }, { t: 'stock del sistema al contar', k: 'stock_sistema', num: true }, { t: 'stock contado', k: 'stock_fisico', num: true },
          { t: 'diferencia', v: (r) => (r.diferencia > 0 ? '+' : '') + r.diferencia, num: true, clase: (r) => (r.diferencia < 0 ? 'neg' : r.diferencia > 0 ? 'pos' : '') }, { t: 'foto', v: (r) => <Miniatura url={r.foto} texto={'Foto del conteo de ' + r.producto} /> }, { t: 'ajuste', v: (r) => (r.estado_ajuste ? <Estado e={r.estado_ajuste} /> : '—') }]}
          filas={x.detalle} clave={(r) => r.id_producto} />
      )}</DetalleConteo>}
    </EnUso>
  );
}
function DevolverConteo() {
  return (
    <EnUso {...CONTEO('cerrado')}>
      {(c, setC) => <Forma id={['id_conteo', c.id_conteo]} clave={c.id_conteo} boton="Devolver conteo" peligro exito="Conteo devuelto a la nutrióloga."
        campos={[{ k: 'motivo', t: 'motivo de la devolución', tipo: 'area' }]} nota="La nutrióloga recibe un aviso para corregirlo y reenviarlo desde la app."
        onEnviar={(v) => post(`/inventario/conteos/${c.id_conteo}/devolver`, v)} despues={() => setC({ ...c, estado: 'devuelto' })} />}
    </EnUso>
  );
}

// =================================================================== INVENTARIO · Ajustes y aprobación
const CAUSA = { merma: 'Merma', dano: 'Daño', conteo: 'Conteo' };
const COL_AJ = [
  { t: 'folio', v: (a) => <span className="mono">{a.id_movimiento}</span> },
  { t: 'fecha', v: (a) => <span className="mono">{fechaHora(a.fecha_hora)}</span> },
  { t: 'sucursal', k: 'sucursal' },
  { t: 'causa', v: (a) => CAUSA[a.causa] },
  { t: 'conteo', v: (a) => a.id_conteo || '—' },
  { t: 'producto', v: (a) => <b>{a.producto}</b> },
  { t: 'cantidad (la diferencia)', v: (a) => (a.cantidad > 0 ? '+' : '') + a.cantidad, num: true, clase: (a) => (a.cantidad < 0 ? 'neg' : 'pos') },
  { t: 'estado', v: (a) => <Estado e={a.estado} /> },
];
function ConsultarAjustes() {
  const su = useSucursalInv();
  const [f, setF] = useState({ estado: 'pendiente', causa: '' });
  const [a, setA] = useElegido('ajuste');
  const d = useDatos(() => get('/inventario/ajustes' + qs({ ...f, id_sucursal: su.s })), [su.s, f.estado, f.causa]);
  return (
    <div>
      <Filtros valores={{ ...f, id_sucursal: su.s }} cambiar={(v) => { if (!su.fija) su.setS(v.id_sucursal); setF(v); }} campos={[...campoSucursal(su), { k: 'estado', t: 'estado (pendiente, aprobado, rechazado)', tipo: 'select', vacio: 'Todos', opciones: [['pendiente', 'Pendiente'], ['aprobado', 'Aprobado'], ['rechazado', 'Rechazado']] }, { k: 'causa', t: 'causa', tipo: 'select', vacio: 'Todas', opciones: Object.entries(CAUSA) }]} />
      <Libro columnas={COL_AJ} filas={d.datos} clave={(x) => x.id_movimiento} elegido={a && a.id_movimiento} onElegir={setA} />
    </div>
  );
}
function AjustesConteo() {
  const d = useDatos(() => get('/inventario/ajustes?causa=conteo&estado=pendiente'), []);
  return (
    <NotaSistema que="Al recibir el conteo del sábado, cada producto con diferencia genera un ajuste pendiente. El stock no cambia hasta que la coordinadora lo aprueba.">
      <h3>Ajustes del conteo pendientes</h3>
      <Libro columnas={COL_AJ} filas={d.datos} clave={(x) => x.id_movimiento} vacio="No hay ajustes del conteo pendientes." />
    </NotaSistema>
  );
}
function AprobarAjuste() {
  const { usuario } = useMesa();
  return (
    <EnUso tipo="ajuste" etiqueta="ajuste pendiente" ident="id_movimiento" clave={(a) => a.id_movimiento} texto={(a) => `${CAUSA[a.causa]} · ${a.producto} · ${a.cantidad > 0 ? '+' : ''}${a.cantidad} · ${a.sucursal}`} cargar={() => get('/inventario/ajustes?estado=pendiente')} columnas={COL_AJ}>
      {(a, setA) => (
        <div>
          <div className="datos">
            <div className="campo fijo">Producto<div className="valor">{a.producto}</div></div>
            <div className="campo fijo">Sucursal<div className="valor">{a.sucursal}</div></div>
            <div className="campo fijo">Causa<div className="valor">{CAUSA[a.causa]}{a.motivo ? ' · ' + a.motivo : ''}{a.fecha_cierre ? ' del ' + fechaCorta(a.fecha_cierre) : ''}</div></div>
            <div className="campo fijo">Registró<div className="valor">{a.registro} · {fechaHora(a.fecha_hora)}</div></div>
            {a.stock_fisico !== null && a.stock_fisico !== undefined && <div className="campo fijo">Al contar<div className="valor">el sistema tenía {a.stock_sistema} y se contaron {a.stock_fisico}</div></div>}
            <div className="campo fijo">Efecto en el stock<div className="valor"><b>{a.stock_actual} → {Number(a.stock_actual) + Number(a.cantidad)}</b>{' '}({a.cantidad > 0 ? '+' : ''}{a.cantidad})</div></div>
            <div className="campo fijo">Estado<div className="valor"><Estado e={a.estado} /></div></div>
          </div>
          {a.causa === 'conteo' && (a.foto
            ? <figure className="evidencia-grande"><a href={a.foto} target="_blank" rel="noreferrer"><img src={a.foto} alt={'Foto del conteo de ' + a.producto} /></a><figcaption>Foto que tomó la nutrióloga al contar (clic para ampliar)</figcaption></figure>
            : <p className="aclaracion">La nutrióloga no tomó foto de este producto al contar.</p>)}
          {a.estado === 'pendiente' && <div className="acciones">
            <Accion texto="Aprobar ajuste" exito="Ajuste aprobado: el stock cambió." hacer={() => post(`/inventario/ajustes/${a.id_movimiento}/aprobar`)} despues={() => setA({ ...a, estado: 'aprobado' })} />
            <Accion peligro texto="Rechazar ajuste" exito="Ajuste rechazado: el stock no cambia." hacer={() => post(`/inventario/ajustes/${a.id_movimiento}/rechazar`)} despues={() => setA({ ...a, estado: 'rechazado' })} />
          </div>}

        </div>
      )}
    </EnUso>
  );
}

// =================================================================== COMPRAS · Solicitudes de mercancía
const COL_SOL = [
  { t: 'folio', v: (s) => <span className="mono">{s.id_solicitud}</span> },
  { t: 'fecha y hora', v: (s) => <span className="mono">{fechaHora(s.fecha_hora)}</span> },
  { t: 'sucursal', k: 'sucursal' },
  { t: 'nutrióloga', k: 'nutriologo' },
  { t: 'estado', v: (s) => <Estado e={s.estado} texto={{ enviada: 'Enviada', cancelada: 'Cancelada', confirmada: 'Confirmada', surtida: 'Surtida' }[s.estado]} /> },
  { t: 'productos', k: 'productos', num: true },
  { t: 'piezas', k: 'piezas', num: true },
];
function SolicitudesSucursal() {
  const su = useSucursalInv();
  const [f, setF] = useState({ estado: '' });
  const [s, setS] = useElegido('solicitud');
  const d = useDatos(() => get('/inventario/solicitudes' + qs({ ...f, id_sucursal: su.s })), [su.s, f.estado]);
  return (
    <div>
      <Filtros valores={{ ...f, id_sucursal: su.s }} cambiar={(v) => { if (!su.fija) su.setS(v.id_sucursal); setF(v); }} campos={[...campoSucursal(su), { k: 'estado', t: 'estado (enviada, cancelada, confirmada, surtida)', tipo: 'select', vacio: 'Todos', opciones: [['enviada', 'Enviada'], ['cancelada', 'Cancelada'], ['confirmada', 'Confirmada'], ['surtida', 'Surtida']] }]} />
      <Libro columnas={COL_SOL} filas={d.datos} clave={(x) => x.id_solicitud} elegido={s && s.id_solicitud} onElegir={setS} />
    </div>
  );
}
function ConfirmarSolicitud() {
  const { usuario } = useMesa();
  return (
    <EnUso tipo="solicitud" etiqueta="solicitud por confirmar" ident="id_solicitud" clave={(s) => s.id_solicitud} texto={(s) => `${s.sucursal} · ${fechaHora(s.fecha_hora)}`} cargar={() => get('/inventario/solicitudes?estado=enviada')} columnas={COL_SOL}>
      {(s, setS) => <DetalleSolicitud s={s} setS={setS} usuario={usuario} />}
    </EnUso>
  );
}
function DetalleSolicitud({ s, setS, usuario }) {
  const d = useDatos(() => get('/inventario/solicitudes/' + s.id_solicitud), [s.id_solicitud]);
  const [aut, setAut] = useState({});
  if (!d.datos) return <p className="vacio">Cargando…</p>;
  const sol = d.datos.solicitud;
  return (
    <div>
      <Libro columnas={[{ t: 'producto', v: (x) => <b>{x.producto}</b> }, { t: 'cantidad solicitada', k: 'cantidad_solicitada', num: true }, { t: 'sugerida (al contar)', v: (x) => x.cantidad_sugerida ?? '—', num: true },
        { t: 'cantidad autorizada', v: (x) => (sol.estado === 'enviada' ? <input className="entrada" type="number" min="0" placeholder={String(x.cantidad_solicitada)} value={aut[x.id_producto] ?? ''} onChange={(e) => setAut({ ...aut, [x.id_producto]: e.target.value })} /> : (x.cantidad_autorizada ?? '—')), num: true }]}
        filas={d.datos.detalle} clave={(x) => x.id_producto} />
      <div className="datos" style={{ marginTop: 14 }}>

      </div>
      {sol.estado === 'enviada' ? <div className="acciones"><Accion texto="Confirmar solicitud" exito="Solicitud confirmada." hacer={() => post(`/inventario/solicitudes/${s.id_solicitud}/confirmar`, { autorizadas: aut })} despues={() => { setS({ ...s, estado: 'confirmada' }); d.recargar(); }} /></div>
        : <p className="aclaracion">Esta solicitud ya está {({ cancelada: 'cancelada', confirmada: 'confirmada', surtida: 'surtida' })[sol.estado] || sol.estado}.</p>}
      <p className="aclaracion">Si dejas vacía la cantidad autorizada, se autoriza lo solicitado.</p>
    </div>
  );
}

// =================================================================== COMPRAS · Recepción de mercancía
const COL_RECEP = [
  { t: 'folio', v: (r) => <span className="mono">{r.id_recepcion}</span> },
    { t: 'sucursal', k: 'sucursal' },
  { t: 'usuario', k: 'nutriologo' },
  { t: 'fecha y hora de captura', v: (r) => <span className="mono">{fechaHora(r.fecha_hora)}</span> },
  { t: 'estado', v: (r) => <Estado e={r.estado} texto={{ capturada: 'Capturada', devuelta: 'Devuelta', validada: 'Validada' }[r.estado]} /> },
  { t: 'diferencias', k: 'diferencias', num: true },
  { t: 'fotos', k: 'fotos', num: true },
];
const RECEPCION = (estado) => ({ tipo: 'recepcion', etiqueta: 'recepción', ident: 'recepción', clave: (r) => r.id_recepcion, texto: (r) => `${r.sucursal} · ${fechaHora(r.fecha_hora)} · ${r.nutriologo}`, cargar: () => get('/inventario/recepciones' + qs({ estado })), columnas: COL_RECEP });
function EntregaLunes() {
  const su = useSucursalInv();
  const [f, setF] = useState({ estado: '' });
  const [r, setR] = useElegido('recepcion');
  const d = useDatos(() => get('/inventario/recepciones' + qs({ ...f, id_sucursal: su.s })), [su.s, f.estado]);
  return (
    <div>
      <Filtros valores={{ ...f, id_sucursal: su.s }} cambiar={(v) => { if (!su.fija) su.setS(v.id_sucursal); setF(v); }} campos={[...campoSucursal(su), { k: 'estado', t: 'estado (capturada, devuelta, validada)', tipo: 'select', vacio: 'Todos', opciones: [['capturada', 'Capturada'], ['devuelta', 'Devuelta'], ['validada', 'Validada']] }]} />
      <Libro columnas={COL_RECEP} filas={d.datos} clave={(x) => x.id_recepcion} elegido={r && r.id_recepcion} onElegir={setR} />
      <p className="aclaracion">Las entregas se capturan desde la App móvil al recibir la mercancía.</p>
    </div>
  );
}
function DetalleRecepcion({ r, children }) {
  const d = useDatos(() => get('/inventario/recepciones/' + r.id_recepcion), [r.id_recepcion]);
  if (!d.datos) return <p className="vacio">Cargando…</p>;
  return children(d.datos);
}
const conDetalle = (estado, cuerpo) => () => <EnUso {...RECEPCION(estado)}>{(r, setR) => <DetalleRecepcion r={r}>{(x) => cuerpo(x, r, setR)}</DetalleRecepcion>}</EnUso>;
const dif = { t: 'diferencia', v: (x) => (x.diferencia > 0 ? '+' : '') + x.diferencia, num: true, clase: (x) => (x.diferencia < 0 ? 'neg' : x.diferencia > 0 ? 'pos' : '') };
const EsperadoRecibido = conDetalle(undefined, (x) => <Libro columnas={[{ t: 'producto', v: (d) => <b>{d.producto}</b> }, { t: 'cantidad esperada', k: 'cantidad_esperada', num: true }, { t: 'cantidad recibida', k: 'cantidad_recibida', num: true }, dif]} filas={x.detalle} clave={(d) => d.renglon} />);
const Sobrantes = conDetalle(undefined, (x) => <div><Libro columnas={[{ t: 'producto', v: (d) => <b>{d.producto}</b> }, dif, { t: 'observaciones', v: (d) => d.observaciones || '—' }]} filas={x.detalle.filter((d) => d.diferencia !== 0)} clave={(d) => d.renglon} vacio="Llegó exactamente lo esperado." /><p className="aclaracion">Negativo: faltante; positivo: sobrante.</p></div>);
const LoteRecibido = conDetalle(undefined, (x) => <div><Libro columnas={[{ t: 'producto', v: (d) => <b>{d.producto}</b> }, { t: 'lote', v: (d) => d.lote || '—' }, { t: 'caducidad', v: (d) => fechaCorta(d.fecha_caducidad) }, { t: 'recibido', k: 'cantidad_recibida', num: true }]} filas={x.detalle.filter((d) => d.cantidad_recibida > 0)} clave={(d) => d.renglon} /></div>);
const Evidencia = conDetalle(undefined, (x) => (
  <div>
    {x.evidencias.length ? <div className="fotos">{x.evidencias.map((e) => <figure key={e.id_evidencia}><a href={e.url_archivo} target="_blank" rel="noreferrer"><img src={e.url_archivo} alt="Evidencia de la entrega" /></a><figcaption>{fechaHora(e.fecha_subida)}</figcaption></figure>)}</div> : <p className="vacio">Sin evidencia fotográfica.</p>}
  </div>
));
const DevolverRecepcion = () => (
  <EnUso {...RECEPCION('capturada')}>
    {(r, setR) => <Forma id={['id_recepcion', r.id_recepcion]} clave={r.id_recepcion} peligro boton="Devolver recepción" exito="Recepción devuelta a la nutrióloga."
      campos={[{ k: 'motivo', t: 'motivo de la devolución', tipo: 'area' }]} nota="La nutrióloga recibe un aviso para corregirla y reenviarla desde la app."
      onEnviar={(v) => post(`/inventario/recepciones/${r.id_recepcion}/devolver`, v)} despues={() => setR({ ...r, estado: 'devuelta' })} />}
  </EnUso>
);
function ValidarRecepcion() {
  return (
    <EnUso {...RECEPCION('capturada')}>
      {(r, setR) => (
        <div>
          <div className="datos">
            <div className="campo fijo">Estado<div className="valor"><Estado e={r.estado} texto={{ capturada: 'Capturada', devuelta: 'Devuelta', validada: 'Validada' }[r.estado]} /></div></div>
            <div className="campo fijo">Capturó<div className="valor">{r.nutriologo} · {fechaHora(r.fecha_hora)}</div></div>
          </div>
          {/* Lo que se va a validar, sin abrir otras pantallas: esperado contra recibido, lote y evidencia. */}
          <DetalleRecepcion r={r}>{(x) => {
            // Primero el resumen y la foto (lo que decide la validación); después el detalle producto por producto.
            const difs = x.detalle.filter((d) => Number(d.diferencia) !== 0);
            return (
            <div className="revision">
              <p className={'resumen-revision' + (difs.length ? ' con-diferencias' : '')}>{difs.length
                ? `${cuenta(difs.length, 'producto llegó', 'productos llegaron')} diferente a lo esperado: ${difs.map((d) => `${d.producto} (${Number(d.diferencia) > 0 ? '+' : ''}${d.diferencia})`).join(', ')}.`
                : `Los ${x.detalle.length} productos llegaron completos, como se esperaba.`}</p>
              <h3 className="sub-titulo">Evidencia de la entrega</h3>
              {x.evidencias.length ? <div className="fotos">{x.evidencias.map((e) => <figure key={e.id_evidencia}><a href={e.url_archivo} target="_blank" rel="noreferrer"><img src={e.url_archivo} alt="Evidencia de la entrega" /></a><figcaption>{fechaHora(e.fecha_subida)}</figcaption></figure>)}</div> : <p className="aclaracion">La nutrióloga no subió fotos de esta entrega.</p>}
              <h3 className="sub-titulo">Producto por producto</h3>
              <Libro columnas={[{ t: 'producto', v: (d) => <b>{d.producto}</b> }, { t: 'esperado', k: 'cantidad_esperada', num: true }, { t: 'recibido', k: 'cantidad_recibida', num: true }, dif,
                { t: 'lote', v: (d) => d.lote || '—' }, { t: 'caducidad', v: (d) => (d.fecha_caducidad ? fechaCorta(d.fecha_caducidad) : '—') }, { t: 'observaciones', v: (d) => d.observaciones || '—' }]}
                filas={x.detalle} clave={(d) => d.renglon} />
            </div>
            );
          }}</DetalleRecepcion>
          {r.estado === 'capturada' && <div className="acciones"><Accion texto="Validar recepción" exito="Recepción validada. El stock ya se actualizó." hacer={() => post(`/inventario/recepciones/${r.id_recepcion}/validar`)} despues={() => setR({ ...r, estado: 'validada' })} /></div>}
          <p className="aclaracion">Al validar, lo recibido se suma al stock de la sucursal y la solicitud queda surtida.</p>
        </div>
      )}
    </EnUso>
  );
}

// =================================================================== REPORTES Y DASHBOARD · Reportes
function ReporteMovimientos() {
  const su = useSucursalInv();
  const prods = useDatos(() => get('/inventario/productos'), []);
  const [pac] = useElegido('paciente');
  const [f, setF] = useElegido('filtros_reporte');
  const v = f || { desde: sumarDias(hoyTxt(), -30), hasta: hoyTxt() };
  const [, setRep] = useElegido('reporte');
  const d = useDatos(() => get('/inventario/reportes/movimientos' + qs({ ...v, id_sucursal: su.fija || v.id_sucursal, id_paciente: v.del_paciente && pac ? pac.id_paciente : '' })).then((x) => { setRep({ ...x, filtros: v }); return x; }),
    [v.desde, v.hasta, v.id_producto, v.id_usuario, v.del_paciente, v.id_sucursal]);
  return (
    <div>
      <Filtros valores={v} cambiar={setF} campos={[
        { k: 'del_paciente', t: 'paciente', tipo: 'select', vacio: 'Todos', opciones: pac ? [['1', `${pac.id_paciente} · ${nombreP(pac)}`]] : [] },
        { k: 'id_producto', t: 'producto', tipo: 'select', vacio: 'Todos', opciones: opciones(prods.datos, 'id_producto', 'nombre') },
        { k: 'id_usuario', t: 'usuario', tipo: 'select', vacio: 'Todos', opciones: opciones(su.l.usuarios, 'id_usuario', 'nombre_completo') },
        ...(su.fija ? [] : [{ k: 'id_sucursal', t: 'sucursal', tipo: 'select', vacio: 'Todas', opciones: su.opc }]),
        { k: 'desde', t: 'rango de fechas (desde)', tipo: 'fecha' }, { k: 'hasta', t: 'hasta', tipo: 'fecha' }]} />
      <h3 style={{ marginTop: 0 }}>Resumen por producto</h3>
      <Libro columnas={[{ t: 'producto', v: (x) => <b>{x.producto}</b> }, { t: 'entradas', k: 'entradas', num: true }, { t: 'salidas', k: 'salidas', num: true }, { t: 'stock', v: (x) => x.stock ?? '—', num: true }]} filas={d.datos && d.datos.resumen} clave={(x) => x.id_producto} />
      <h3>Movimientos</h3>
      <Libro columnas={COL_MOV.filter((c) => c.t !== 'efecto en stock').concat([{ t: 'cantidad', k: 'cantidad', num: true }])} filas={d.datos && d.datos.renglones} clave={(m) => `${m.id_movimiento}-${m.producto}-${m.lote}`} limite={200} />
      <p className="aclaracion">Para descargarlo, usa Exportar a PDF o Excel.</p>
    </div>
  );
}
function Exportar() {
  const [rep] = useElegido('reporte');
  const [f, setF] = useState({ reporte: 'movimientos', formato: 'xlsx' });
  const su = useSucursalInv();
  const ex = useDatos(() => (f.reporte === 'existencias' ? get('/inventario/existencias' + qs({ id_sucursal: su.s })) : Promise.resolve(null)), [f.reporte, su.s]);
  const [vista, setVista] = useState(null);
  function exportar() {
    let hojas;
    if (f.reporte === 'movimientos') {
      if (!rep) return;
      hojas = [{ nombre: 'Resumen', columnas: [{ t: 'Producto', v: (x) => x.producto }, { t: 'Entradas', v: (x) => Number(x.entradas) }, { t: 'Salidas', v: (x) => Number(x.salidas) }, { t: 'Stock', v: (x) => (x.stock === null ? '' : Number(x.stock)) }], filas: rep.resumen },
        { nombre: 'Movimientos', columnas: [{ t: 'movimiento', v: (m) => m.id_movimiento }, { t: 'Fecha y hora', v: (m) => m.fecha_hora }, { t: 'Tipo', v: (m) => m.tipo }, { t: 'Motivo', v: (m) => m.motivo || '' }, { t: 'Sucursal', v: (m) => m.sucursal }, { t: 'Usuario', v: (m) => m.usuario }, { t: 'Producto', v: (m) => m.producto }, { t: 'Lote', v: (m) => m.lote || '' }, { t: 'Cantidad', v: (m) => Number(m.cantidad) }], filas: rep.renglones }];
    } else {
      hojas = [{ nombre: 'Existencias', columnas: [{ t: 'Sucursal', v: (e) => e.sucursal }, { t: 'Producto', v: (e) => e.producto }, { t: 'Stock actual', v: (e) => Number(e.stock_actual) }, { t: 'Stock oficial', v: (e) => Number(e.stock_oficial) }, { t: 'Mínimo', v: (e) => Number(e.stock_minimo) }, { t: 'Crítico', v: (e) => Number(e.punto_critico) }, { t: 'Semáforo', v: (e) => e.semaforo }], filas: ex.datos || [] }];
    }
    if (f.formato === 'xlsx') descargarXlsx(`CLIDEP_${f.reporte}_${hoyTxt()}.xlsx`, hojas);
    else { setVista(hojas); setTimeout(() => window.print(), 150); }
  }
  return (
    <div>
      <div className="datos">
        <label className="campo">reporte elegido<select value={f.reporte} onChange={(e) => setF({ ...f, reporte: e.target.value })}><option value="movimientos">Reporte de movimientos (con sus filtros)</option><option value="existencias">Existencias y alertas</option></select></label>
        <label className="campo">formato (PDF, Excel)<select value={f.formato} onChange={(e) => setF({ ...f, formato: e.target.value })}><option value="xlsx">Excel (.xlsx)</option><option value="pdf">PDF (imprimir o guardar como PDF)</option></select></label>
      </div>
      {f.reporte === 'movimientos' && !rep && <p className="aclaracion">Primero abre Reporte de movimientos con los filtros que quieras.</p>}
      {f.reporte === 'movimientos' && rep && <p className="aclaracion">Reporte de movimientos del {fechaCorta(rep.filtros.desde)} al {fechaCorta(rep.filtros.hasta)}: {cuenta(rep.renglones.length, 'movimiento', 'movimientos')} de {cuenta(rep.resumen.length, 'producto', 'productos')}.</p>}
      <div className="acciones"><button className="btn prim" disabled={f.reporte === 'movimientos' && !rep} onClick={exportar}>Exportar</button></div>
      {vista && <div style={{ marginTop: 20 }}>{vista.map((h) => <div key={h.nombre}><h3>{h.nombre}</h3><table className="libro"><thead><tr>{h.columnas.map((c) => <th key={c.t}>{c.t}</th>)}</tr></thead><tbody>{h.filas.map((x, i) => <tr key={i}>{h.columnas.map((c) => <td key={c.t}>{String(c.v(x) ?? '')}</td>)}</tr>)}</tbody></table></div>)}</div>}
    </div>
  );
}

// =================================================================== REPORTES Y DASHBOARD · Dashboard (lee el esquema de reportes clidep_dw)
function useDashboard() {
  const su = useSucursalInv();
  const [f, setF] = useElegido('filtros_dashboard');
  const v = f || { desde: sumarDias(hoyTxt(), -41), hasta: hoyTxt(), id_sucursal: '' };
  const d = useDatos(() => get('/inventario/dashboard' + qs(v)), [v.desde, v.hasta, v.id_sucursal]);
  const filtros = <Filtros valores={v} cambiar={setF} campos={[{ k: 'id_sucursal', t: 'sucursal', tipo: 'select', vacio: 'Todas', opciones: su.opc }, { k: 'desde', t: 'periodo: desde', tipo: 'fecha' }, { k: 'hasta', t: 'hasta', tipo: 'fecha' }]} />;
  return { d, filtros };
}
function Corte() {
  const d = useDatos(() => get('/inventario/dashboard/etl'), [], { cada: 15000 });
  const e = d.datos;
  if (!e) return null;
  const u = e.ejecuciones.find((x) => x.estado === 'exitosa');
  return (
    <div className="en-uso" style={{ marginBottom: 16 }}>
      <span className="en-uso-etq">Datos actualizados</span>
      <span className="que">{u ? fechaHora(u.fin) : '—'}</span>
      {e.movimientos_sin_cargar > 0 && <span className="folio">Hay {e.movimientos_sin_cargar} movimiento{e.movimientos_sin_cargar === 1 ? '' : 's'} nuevo{e.movimientos_sin_cargar === 1 ? '' : 's'} por incluir</span>}
      <Accion texto="Actualizar" exito="Indicadores actualizados." hacer={() => post('/inventario/dashboard/etl/ejecutar')} despues={d.recargar} />
    </div>
  );
}
function Indicadores() {
  const { d, filtros } = useDashboard();
  const x = d.datos;
  const t = x && x.tarjetas;
  return (
    <div>
      <Corte />{filtros}
      {x && x.sinDatos && <p className="vacio">Todavía no hay datos. Usa Actualizar.</p>}
      {t && <>
        <div className="tarjetas">
          {[['citas', 'citas'], ['atendidas', 'atendidas'], ['no_asistio', 'no asistió'], ['aplicaciones', 'aplicaciones'], ['ventas', 'ventas'], ['piezas_vendidas', 'piezas vendidas'], ['mermas', 'mermas y daños'], ['recepciones', 'recepciones']].map(([k, n]) => <div className="tarjeta" key={k}><b>{t[k]}</b><span>{n}</span></div>)}
          <div className="tarjeta alerta"><b>{t.criticos}</b><span>stock crítico</span></div><div className="tarjeta"><b>{t.bajos}</b><span>stock bajo</span></div>
        </div>
        <h3>Stock bajo y crítico</h3>
        <Libro columnas={[{ t: 'sucursal', k: 'sucursal' }, { t: 'producto', v: (a) => <b>{a.producto}</b> }, { t: 'stock', k: 'stock_actual', num: true }, { t: 'mínimo', k: 'stock_minimo', num: true }, { t: 'semáforo', v: (a) => <Estado e={a.semaforo} /> }]} filas={x.alertas && [...x.alertas].sort((p, q) => (p.semaforo === q.semaforo ? 0 : p.semaforo === 'critico' ? -1 : 1))} clave={(a) => `${a.id_sucursal}-${a.id_producto}`} vacio="Sin productos en alerta." />
      </>}
    </div>
  );
}
function RecepcionesSucursal() {
  const { d, filtros } = useDashboard();
  const x = d.datos;
  return (
    <div>{filtros}
      {x && x.recepciones && <>
        <BarrasH datos={x.recepciones.map((r) => ({ t: r.sucursal, v: Number(r.total) }))} />
        <div style={{ marginTop: 16 }}><Libro columnas={[{ t: 'sucursal', v: (r) => <b>{r.sucursal}</b> }, { t: 'número de recepciones', k: 'total', num: true }, { t: 'con diferencia', k: 'con_diferencia', num: true }, { t: 'piezas faltantes', k: 'faltantes', num: true }, { t: 'piezas sobrantes', k: 'sobrantes', num: true }]} filas={x.recepciones} clave={(r) => r.sucursal} /></div>
      </>}
    </div>
  );
}
function Discrepancias() {
  const { d, filtros } = useDashboard();
  const x = d.datos;
  return (
    <div>{filtros}
      <Libro columnas={[{ t: 'folio', v: (r) => <span className="mono">{r.id_recepcion}</span> }, { t: 'fecha', v: (r) => fechaCorta(r.fecha) }, { t: 'sucursal', k: 'sucursal' }, { t: 'producto', v: (r) => <b>{r.producto}</b> }, { t: 'esperada', k: 'esperada', num: true }, { t: 'recibida', k: 'recibida', num: true }, dif]}
        filas={x && x.discrepancias} clave={(r) => `${r.id_recepcion}-${r.producto}`} vacio="Sin discrepancias en el periodo." />
    </div>
  );
}
const SERIES = [{ k: 'citas', t: 'citas', color: '#3B1F66' }, { k: 'aplicaciones', t: 'aplicaciones', color: '#8F6BC4' }, { k: 'ventas', t: 'ventas de suplementos', color: '#C9B3E8' }];
function Semanal() {
  const { d, filtros } = useDashboard();
  const x = d.datos;
  return (
    <div>{filtros}
      {x && x.semanal && <>
        <Barras datos={x.semanal.map((s) => ({ ...s, etiqueta: fechaCorta(s.semana) }))} series={SERIES} etiqueta="Relación semanal de citas, aplicaciones y ventas" />
        <div className="leyenda-graf">{SERIES.map((s) => <span key={s.k}><i style={{ background: s.color }} />{s.t}</span>)}</div>
        <div style={{ marginTop: 16 }}><Libro columnas={[{ t: 'semana (lunes)', v: (s) => fechaCorta(s.semana) }, { t: 'citas', k: 'citas', num: true }, { t: 'aplicaciones', k: 'aplicaciones', num: true }, { t: 'ventas de suplementos', k: 'ventas', num: true }]} filas={x.semanal} clave={(s) => s.semana} /></div>
        <p className="aclaracion">Cifras en número de citas, aplicaciones y ventas.</p>
      </>}
    </div>
  );
}
function PacientesTipo() {
  const { d, filtros } = useDashboard();
  const x = d.datos;
  const nombre = { primera_vez: 'primera vez', seguimiento: 'seguimiento', abandono: 'abandono' };
  return (
    <div>{filtros}
      {x && x.pacientes && <BarrasH datos={['primera_vez', 'seguimiento', 'abandono'].map((k) => ({ t: nombre[k] + '', v: Number((x.pacientes.find((p) => p.tipo_paciente === k) || {}).n || 0), color: k === 'abandono' ? 'var(--atencion)' : undefined }))} />}
      <p className="aclaracion">Pacientes activos según su tipo.</p>
    </div>
  );
}

// =================================================================== API · API de integración
function useIntegracion() { return useDatos(() => get('/inventario/integracion'), []); }
function SalidaAplicacion() {
  const d = useIntegracion();
  return (
    <NotaSistema que="Cada dosis aplicada en consulta descuenta del inventario el medicamento y sus insumos, tomando primero el lote que vence antes.">
      <h3>Últimas salidas por aplicación</h3>
      <Libro columnas={[{ t: 'folio', k: 'id_movimiento' }, { t: 'fecha y hora', v: (x) => fechaHora(x.fecha_hora) }, { t: 'sucursal', k: 'sucursal' }, { t: 'aplicó', k: 'usuario' }, { t: 'unidades', k: 'unidades', num: true }]}
        filas={d.datos && d.datos.salidas_por_aplicacion} clave={(x) => x.id_aplicacion} limite={20} />
    </NotaSistema>
  );
}
function EntradaRecepcion() {
  const d = useIntegracion();
  return (
    <NotaSistema que="Al validar una entrega de mercancía, lo recibido se suma automáticamente al stock de la sucursal.">
      <h3>Últimas entradas por recepción</h3>
      <Libro columnas={[{ t: 'folio', k: 'id_movimiento' }, { t: 'recepción', k: 'id_recepcion' }, { t: 'fecha y hora', v: (x) => fechaHora(x.fecha_hora) }, { t: 'sucursal', k: 'sucursal' }, { t: 'validó', k: 'usuario' }, { t: 'unidades', k: 'unidades', num: true }]}
        filas={d.datos && d.datos.entradas_por_recepcion} clave={(x) => x.id_movimiento} limite={20} vacio="Aún no hay entradas por recepción." />
    </NotaSistema>
  );
}
function CantidadEsperada() {
  const d = useIntegracion();
  return (
    <NotaSistema que="Al recibir mercancía, la App móvil muestra a la nutrióloga lo que la coordinadora autorizó para su sucursal.">
      <h3>Entregas esperadas</h3>
      <Libro columnas={[{ t: 'folio', k: 'id_solicitud' }, { t: 'sucursal', k: 'sucursal' }, { t: 'confirmada', v: (x) => fechaHora(x.fecha_confirmacion) }, { t: 'piezas esperadas', k: 'piezas', num: true }]}
        filas={d.datos && d.datos.cantidades_esperadas} clave={(x) => x.id_solicitud} vacio="No hay solicitudes confirmadas esperando entrega." />
    </NotaSistema>
  );
}

export default {
  'inventario.catalogo_general': { buscar_catalogo: BuscarCatalogo, presentaciones: Presentaciones },
  catalogo_tipo: { consultar: ConsultarTipo, alta: AltaTipo, modificar: ModificarTipo, baja: BajaTipo, consumibles: Consumibles },
  'inventario.existencias_y_alertas': { consultar_existencias: ConsultarExistencias, alta_en_sucursal: AltaEnSucursal, modificar_niveles: ModificarNiveles, baja_de_sucursal: BajaDeSucursal, alertas: Alertas },
  'inventario.lotes_y_caducidad': { consultar_lotes: ConsultarLotes, alta_lote: AltaLote, modificar_lote: ModificarLote, proximos: Proximos },
  'inventario.movimientos': { consultar_movimientos: ConsultarMovimientos, entradas_recepcion: EntradasRecepcion, venta: Venta, salidas_aplicacion: SalidasAplicacion, merma: Merma },
  'inventario.conteo_semanal': { cierre_sabado: CierreSabado, fotos_conteo: FotosConteo, diferencias_conteo: DiferenciasConteo, devolver_conteo: DevolverConteo },
  'inventario.ajustes_y_aprobacion': { consultar_ajustes: ConsultarAjustes, ajustes_conteo: AjustesConteo, aprobar_ajuste: AprobarAjuste },
  'inventario.solicitudes_de_mercancia': { solicitudes_sucursal: SolicitudesSucursal, confirmar_solicitud: ConfirmarSolicitud },
  'inventario.recepcion_de_mercancia': { entrega_lunes: EntregaLunes, esperado_recibido: EsperadoRecibido, sobrantes: Sobrantes, lote_recibido: LoteRecibido, evidencia: Evidencia, devolver_recepcion: DevolverRecepcion, validar_recepcion: ValidarRecepcion },
  'inventario.reportes': { reporte_movimientos: ReporteMovimientos, exportar: Exportar },
  'inventario.dashboard': { indicadores: Indicadores, recepciones_sucursal: RecepcionesSucursal, discrepancias: Discrepancias, semanal: Semanal, pacientes_tipo: PacientesTipo },
  'inventario.api_de_integracion': { salida_aplicacion: SalidaAplicacion, entrada_recepcion: EntradaRecepcion, cantidad_esperada: CantidadEsperada },
};
