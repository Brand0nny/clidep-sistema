// Prueba de punta a punta de la API: transacciones, ROLLBACK, permisos, reenvíos sin duplicar, ETL y dashboard.
// Uso (con el servidor encendido en otra terminal):  npm run prueba
// Trabaja en la BASE DE PRUEBA (no toca la de operación). Al terminar puedes reinstalarla con  npm run instalar-bd -- --solo-prueba
require('../servidor/env');
const crypto = require('crypto');
const B = (process.env.URL_PRUEBA || 'http://localhost:' + (process.env.PORT || 3000)) + '/api';
let consulta;
if (process.env.SHIM_DIR) {   // entorno de desarrollo: base gemela en SQLite
  const { DatabaseSync } = require('node:sqlite');
  const db = new DatabaseSync(process.env.SHIM_DIR + '/' + (process.env.DB_NAME_PRUEBA || 'clidep_prueba') + '.db');
  consulta = async (sql, p = []) => db.prepare(sql).all(...p);
} else {
  const pool = require('mysql2/promise').createPool({ host: process.env.DB_HOST || 'localhost', port: Number(process.env.DB_PORT || 3306), user: process.env.DB_USER || 'root', password: process.env.DB_PASSWORD || '', database: process.env.DB_NAME_PRUEBA || 'clidep_prueba', decimalNumbers: true, dateStrings: true });
  consulta = async (sql, p = []) => (await pool.query(sql, p))[0];
}
const uno = async (sql, p = []) => (await consulta(sql, p))[0];
const num = async (sql, p = []) => Number(Object.values(await uno(sql, p))[0]);

let fallos = 0;
const ok = (c, m) => { console.log((c ? '  ✓ ' : '  ✗ ') + m); if (!c) fallos++; };
async function api(tok, met, ruta, cuerpo, base = 'prueba') {
  const r = await fetch(B + ruta, { method: met, headers: { 'Content-Type': 'application/json', 'X-Base': base, ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  return { s: r.status, j: await r.json().catch(() => ({})) };
}
const login = async (c) => (await api(null, 'POST', '/nucleo/sesion', { correo: c, contrasena: process.env.CONTRASENA_DEMO || 'clidep123' })).j.token;
const stock = (s, p) => num('SELECT stock_actual FROM existencia WHERE id_sucursal = ? AND id_producto = ?', [s, p]);
async function invariante() {
  const filas = await consulta(`SELECT e.id_sucursal, e.id_producto, e.stock_actual,
      COALESCE((SELECT SUM(v.stock) FROM v_stock_por_lote v WHERE v.id_sucursal = e.id_sucursal AND v.id_producto = e.id_producto), 0) AS mov FROM existencia e`);
  return filas.filter((x) => Number(x.stock_actual) !== Number(x.mov));
}
const d = new Date();
const H = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

(async () => {
  console.log('Base de operación y base de prueba');
  const srv = (await api(null, 'GET', '/servidor', undefined, 'operacion')).j;
  ok(srv.sistema === 'CLIDEP' && srv.prueba === true, 'el servidor ofrece la base de prueba');
  const ficticia = await api(null, 'POST', '/nucleo/sesion', { correo: 'daniela.garza@clidep.mx', contrasena: 'clidep123' }, 'operacion');
  ok(ficticia.s === 200 && ficticia.j.usuario.base === 'prueba', 'una cuenta ficticia entra sola a la base de prueba');
  ok((await api(null, 'POST', '/nucleo/sesion', { correo: 'daniela.garza@clidep.mx', contrasena: 'otra' })).s === 401, 'contraseña equivocada: «Correo o contraseña incorrectos»');
  if (process.env.ADMIN_CORREO && process.env.ADMIN_CONTRASENA) {
    const ra = (await api(null, 'POST', '/nucleo/sesion', { correo: process.env.ADMIN_CORREO, contrasena: process.env.ADMIN_CONTRASENA }, 'prueba')).j;
    const adm = ra.token;
    ok(!!adm && ra.usuario.base === 'operacion', 'el administrador entra a la base de la clínica');
    const pacOp = (await api(adm, 'GET', '/recepcion/pacientes', undefined, 'operacion'));
    ok(pacOp.s === 200 && pacOp.j.length === 0, 'la base de operación empieza sin pacientes');
    ok((await api(adm, 'GET', '/recepcion/pacientes', undefined, 'prueba')).s === 401, 'una sesión de operación no sirve en la base de prueba');
    ok((await api(adm, 'GET', '/demo/monitor', undefined, 'operacion')).s === 404, 'la simulación de fallas no existe en la base de operación');
  }

  console.log('Sesiones y permisos');
  const rec = await login('mariana.lopez@clidep.mx'), nut = await login('daniela.garza@clidep.mx'), coo = await login('coordinacion@clidep.mx'), dir = await login('direccion@clidep.mx');
  ok(rec && nut && coo && dir, 'inician sesión los cuatro roles');
  ok((await api(rec, 'GET', '/recepcion/pacientes', undefined, 'operacion')).s === 401, 'una sesión de prueba no sirve en la base de operación');
  ok((await api(nut, 'GET', '/app/menu')).j.map((b) => b.bloque).join(',') === 'Todos los roles,Nutriólogo,En segundo plano', 'la App móvil arma el menú del nutriólogo con sus bloques');
  ok((await api(null, 'POST', '/nucleo/sesion', { correo: 'daniela.garza@clidep.mx', contrasena: 'x' })).s === 401, 'contraseña incorrecta → 401');
  ok((await api(rec, 'GET', '/inventario/existencias')).s === 403, 'la recepcionista no ve Inventario (permiso por submódulo)');
  ok((await api(dir, 'POST', '/inventario/ventas', { renglones: [] })).s === 403, 'Dirección no captura (solo consulta)');
  ok((await invariante()).length === 0, 'al inicio, el stock de cada existencia = suma de sus movimientos');

  console.log('Recepción → consulta → aplicación de inyectable (OE6)');
  const pac = await uno(`SELECT p.id_paciente FROM paciente p WHERE p.activo = 1
      AND EXISTS (SELECT 1 FROM protocolo pr WHERE pr.id_paciente = p.id_paciente AND pr.estado = 'activo')
      AND EXISTS (SELECT 1 FROM cita c WHERE c.id_paciente = p.id_paciente AND c.id_sucursal = 1)
      AND NOT EXISTS (SELECT 1 FROM cita c WHERE c.id_paciente = p.id_paciente AND c.fecha = ?) LIMIT 1`, [H]);
  const ocupadas = (await consulta(`SELECT hora FROM cita WHERE id_usuario = 4 AND fecha = ? AND estado IN ('pendiente','confirmada')`, [H])).map((x) => String(x.hora).slice(0, 5));
  const hora = ['19:00', '18:00', '15:00', '14:00', '09:00', '08:00'].find((h) => !ocupadas.includes(h));
  let r = await api(rec, 'POST', '/recepcion/citas', { id_paciente: pac.id_paciente, id_usuario: 4, fecha: H, hora });
  ok(r.s === 200 && r.j.id_cita, `la recepcionista agenda una cita hoy a las ${hora} ${r.j.error || ''}`);
  const id_cita = r.j.id_cita;
  ok((await uno('SELECT estado FROM recordatorio WHERE id_cita = ?', [id_cita])).estado === 'pendiente', 'la cita nace con su recordatorio pendiente');
  r = await api(rec, 'POST', '/recepcion/citas', { id_paciente: pac.id_paciente, id_usuario: 4, fecha: H, hora: hora.slice(0, 3) + '15' });
  ok(r.s === 409, 'una cita encimada se rechaza: ' + r.j.error);
  r = await api(rec, 'POST', '/recepcion/citas', { id_paciente: pac.id_paciente, id_usuario: 4, fecha: H, hora: '23:00' });
  ok(r.s === 400, 'fuera de horario se rechaza: ' + r.j.error);
  r = await api(nut, 'GET', '/nutriologos/citas-del-dia');
  ok(r.j.some((x) => x.id_cita === id_cita), 'la cita aparece en las citas del día del nutriólogo');
  r = await api(nut, 'POST', '/nutriologos/consultas', { id_cita });
  const id_consulta = r.j.id_consulta; ok(!!id_consulta, 'abre la consulta');
  r = await api(nut, 'PUT', '/nutriologos/consultas/' + id_consulta, { peso_kg: 500, estatura_cm: 162 });
  ok(r.s === 400 && /Peso/.test(r.j.error || ''), 'un peso imposible se rechaza con un mensaje claro: ' + r.j.error);
  r = await api(nut, 'PUT', '/nutriologos/consultas/' + id_consulta, { peso_kg: 80, estatura_cm: 162, porcentaje_grasa: 34.2, porcentaje_musculo: 26.5, grasa_visceral: 11, notas: 'Prueba' });
  ok(r.s === 200, 'registra mediciones (peso, estatura, % de grasa, % de músculo y grasa visceral)');
  r = await api(nut, 'GET', '/nutriologos/consultas/' + id_consulta);
  ok(r.j.medicion && Number(r.j.medicion.porcentaje_musculo) === 26.5 && Math.abs(Number(r.j.medicion.imc) - 30.5) < 0.05, 'guarda el % de músculo y calcula el IMC (80 kg, 1.62 m → 30.5): ' + (r.j.medicion && r.j.medicion.imc));
  const pr = r.j.protocolo; ok(!!pr, 'trae el protocolo vigente: ' + (pr && pr.producto));
  const antes = await stock(1, pr.id_producto);
  const ins = [];
  for (const x of pr.consumibles) ins.push([x.id_insumo, await stock(1, x.id_insumo)]);
  r = await api(nut, 'POST', '/nutriologos/aplicaciones', { id_consulta });
  ok(r.s === 200, 'aplica la dosis ' + (r.j.error || ''));
  const despues = await stock(1, pr.id_producto);
  ok(despues === antes - pr.unidades_consumidas, `el medicamento baja ${pr.unidades_consumidas} (${antes} → ${despues})`);
  let insOk = true; for (const [id, s] of ins) if ((await stock(1, id)) !== s - 1) insOk = false;
  ok(insOk, `cada consumible baja en la misma transacción (${ins.length} insumos)`);
  ok((await num('SELECT COUNT(*) FROM bitacora_acceso WHERE id_paciente = ?', [pac.id_paciente])) > 0, 'los accesos al expediente quedan en la bitácora');
  ok((await api(nut, 'POST', '/nutriologos/aplicaciones', { id_consulta })).s === 409, 'una segunda aplicación en la misma consulta se rechaza');
  ok((await api(rec, 'POST', `/recepcion/citas/${id_cita}/estado`, { estado: 'cancelada' })).s === 409, 'una cita con consulta no se puede cancelar');
  ok((await uno('SELECT estado FROM cita WHERE id_cita = ?', [id_cita])).estado === 'pendiente', 'Nutriólogos no escribe en la cita (tabla de Recepción): sigue como la dejó Recepción');
  ok((await uno('SELECT COUNT(*) AS n FROM aplicacion_inyectable a JOIN salida s ON s.id_movimiento = a.id_movimiento WHERE a.id_consulta = ?', [id_consulta])).n === 1, 'la aplicación queda ligada a la salida que registró Inventario (API de integración)');

  console.log('Reglas del diagrama de modularidad');
  r = await api(rec, 'POST', '/recepcion/pacientes', { nombre: 'Prueba', apellido_paterno: 'Borrable', fecha_nacimiento: '1990-01-01', sexo: 'F', telefono: '8110000000' });
  const borrable = r.j.id_paciente;
  ok(r.j.folio === 'CLD-' + String(borrable).padStart(5, '0'), 'al darlo de alta, el paciente recibe su folio: ' + r.j.folio);
  const busca = async (t) => (await api(rec, 'GET', '/recepcion/pacientes?texto=' + encodeURIComponent(t))).j.map((x) => x.id_paciente);
  ok((await busca(r.j.folio))[0] === borrable && (await busca(r.j.folio.toLowerCase().replace('-', ''))).includes(borrable) && (await busca(String(borrable)))[0] === borrable, 'se encuentra por folio completo, sin guion o solo con el número');
  const lucia = await uno("SELECT id_paciente FROM paciente WHERE nombre = 'Lucía' LIMIT 1");
  if (lucia) ok((await busca('lucia')).includes(lucia.id_paciente) && (await busca('LUCÍA')).includes(lucia.id_paciente), 'la búsqueda ignora acentos y mayúsculas (lucia, LUCÍA → Lucía)');
  ok((await busca('Prueba Borrable')).includes(borrable) && (await busca('Borrable Prueba')).includes(borrable), 'se encuentra por nombre completo, en cualquier orden');
  ok((await busca('8110000000')).includes(borrable) && !(await busca('Prueba Inexistentez')).includes(borrable), 'se encuentra por teléfono y no aparece con un apellido que no tiene');
  ok((await num("SELECT COUNT(*) FROM paciente WHERE folio IS NULL")) === 0 && (await num("SELECT COUNT(*) FROM sucursal")) === 7, 'todos los pacientes tienen folio y la base trae las 7 sucursales');
  r = await api(rec, 'POST', '/recepcion/citas', { id_paciente: borrable, id_usuario: 4, fecha: (() => { const x = new Date(); x.setDate(x.getDate() + 3); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; })(), hora: '09:00' });
  r = await api(rec, 'DELETE', '/recepcion/pacientes/' + borrable);
  ok(r.s === 200 && (await num('SELECT COUNT(*) FROM cita WHERE id_paciente = ?', [borrable])) === 0, 'eliminar paciente sin consultas borra también sus citas y recordatorios');
  r = await api(rec, 'DELETE', '/recepcion/pacientes/' + pac.id_paciente);
  ok(r.s === 409, 'un paciente con consultas no se elimina: ' + r.j.error);
  r = await api(coo, 'POST', '/inventario/productos', { tipo_producto: 'shaker', nombre: 'Shaker prueba ' + Date.now(), color: 'verde' });
  const nuevo = r.j.id_producto;
  ok(r.s === 200 && (await num('SELECT COUNT(*) FROM existencia WHERE id_producto = ?', [nuevo])) === 0, 'el producto nuevo no entra a ninguna sucursal hasta «Dar de alta producto en la sucursal»');
  r = await api(coo, 'POST', '/inventario/existencias', { id_sucursal: 1, id_producto: nuevo, stock_oficial: 4, stock_minimo: 2, punto_critico: 1 });
  ok(r.s === 200 && (await stock(1, nuevo)) === 0, 'dado de alta en la sucursal, su stock actual empieza en 0');
  r = await api(coo, 'POST', `/inventario/productos/${nuevo}/activo`);
  ok(r.s === 200 && r.j.borrado === true, 'dar de baja un producto sin movimientos lo borra');
  r = await api(coo, 'POST', `/inventario/productos/13/activo`);
  ok(r.s === 200 && r.j.borrado === false && (await num('SELECT activo FROM producto WHERE id_producto = 13')) === 0, 'con historial solo se da de baja');
  await api(coo, 'POST', `/inventario/productos/13/activo`);
  ok((await api(rec, 'GET', '/nutriologos/citas-del-dia')).s === 403 && (await api(nut, 'GET', '/nucleo/usuarios')).s === 403, 'cada rol entra solo a los submódulos de su permiso');

  console.log('Atomicidad: falla simulada justo antes del COMMIT');
  const prod = await uno(`SELECT e.id_producto, e.stock_actual FROM existencia e JOIN producto p ON p.id_producto = e.id_producto
      WHERE e.id_sucursal = 1 AND p.tipo_producto IN ('suplemento_polvo','pastilla','shaker') AND e.stock_actual > 3 ORDER BY e.stock_actual DESC LIMIT 1`);
  const movAntes = await num('SELECT COUNT(*) FROM movimiento');
  await api(coo, 'POST', '/demo/simular-falla', { activar: true });
  r = await api(nut, 'POST', '/inventario/ventas', { renglones: [{ id_producto: prod.id_producto, cantidad: 1 }] });
  ok(r.s === 500 && r.j.simulada, 'la venta falla a propósito: ' + r.j.error);
  ok((await stock(1, prod.id_producto)) === Number(prod.stock_actual) && (await num('SELECT COUNT(*) FROM movimiento')) === movAntes, 'ROLLBACK completo: ni movimiento ni cambio de stock');
  r = await api(nut, 'POST', '/inventario/ventas', { renglones: [{ id_producto: prod.id_producto, cantidad: 1 }] });
  ok(r.s === 200 && (await stock(1, prod.id_producto)) === Number(prod.stock_actual) - 1, 'la misma venta sin falla sí se registra');
  r = await api(nut, 'POST', '/inventario/ventas', { renglones: [{ id_producto: prod.id_producto, cantidad: 99999 }] });
  ok(r.s === 400, 'una venta mayor al stock se rechaza: ' + r.j.error);

  console.log('Concurrencia: 8 ventas simultáneas del mismo producto');
  const s0 = await stock(1, prod.id_producto);
  const n = Math.max(0, Math.min(8, s0 - 3));   // deja stock para las pruebas siguientes
  const res = await Promise.all(Array.from({ length: n }, () => api(nut, 'POST', '/inventario/ventas', { renglones: [{ id_producto: prod.id_producto, cantidad: 1 }] })));
  const buenas = res.filter((x) => x.s === 200).length;
  ok((await stock(1, prod.id_producto)) === s0 - buenas, `${buenas} ventas confirmadas y el stock bajó exactamente ${buenas} (${s0} → ${await stock(1, prod.id_producto)})`);

  console.log('Merma → aprobación');
  const pm = await stock(1, prod.id_producto);
  r = await api(nut, 'POST', '/inventario/mermas', { id_producto: prod.id_producto, cantidad: 1, causa: 'dano', motivo: 'Prueba automática' });
  ok(r.s === 200 && (await stock(1, prod.id_producto)) === pm, 'la merma queda pendiente y no cambia el stock');
  r = await api(coo, 'POST', `/inventario/ajustes/${r.j.id_movimiento}/aprobar`);
  ok(r.s === 200 && (await stock(1, prod.id_producto)) === pm - 1, 'al aprobarla, el stock baja 1');

  console.log('Conteo, solicitud y recepción (OE7)');
  const plantilla = (await api(nut, 'GET', '/inventario/conteos/plantilla')).j;
  const uuid = crypto.randomUUID();
  const ren = [];
  for (const p of plantilla) ren.push({ id_producto: p.id_producto, stock_fisico: await stock(1, p.id_producto) });
  const sube = ren.find((x) => x.stock_fisico >= 0); sube.stock_fisico += 2;
  const pedido = plantilla.filter((p) => p.tipo_producto === 'medicamento').slice(0, 2).map((p) => ({ id_producto: p.id_producto, cantidad: 5 }));
  const fechaConteo = `2030-${String(1 + Math.floor(Math.random() * 12)).padStart(2, '0')}-${String(1 + Math.floor(Math.random() * 28)).padStart(2, '0')}`;
  r = await api(nut, 'POST', '/inventario/conteos', { uuid_cliente: uuid, fecha_cierre: fechaConteo, renglones: ren, solicitud: pedido });
  ok(r.s === 200 && r.j.diferencias === 1 && r.j.id_solicitud, 'registra el conteo con 1 diferencia y su solicitud ' + (r.j.error || ''));
  const id_conteo = r.j.id_conteo;
  r = await api(nut, 'POST', '/inventario/conteos', { uuid_cliente: uuid, renglones: ren });
  ok(r.j.duplicado === true && r.j.id_conteo === id_conteo, 'el reenvío con el mismo uuid_cliente no duplica');
  const p0 = await stock(1, sube.id_producto);
  const pend = await consulta(`SELECT id_movimiento FROM ajuste WHERE id_conteo = ? AND estado = 'pendiente'`, [id_conteo]);
  ok(pend.length === 1 && (await stock(1, sube.id_producto)) === p0, 'el sistema crea 1 ajuste pendiente del conteo y el stock no cambia todavía');
  r = await api(coo, 'POST', `/inventario/ajustes/${pend[0].id_movimiento}/aprobar`);
  ok(r.s === 200 && (await stock(1, sube.id_producto)) === p0 + 2, 'aprobar el ajuste del conteo suma la diferencia');
  const sol = (await api(coo, 'GET', '/inventario/solicitudes?estado=enviada')).j.find((s) => s.id_conteo === id_conteo);
  // si hay otra solicitud confirmada sin recibir, la App vería esa primero; se surte antes de seguir
  r = await api(coo, 'POST', `/inventario/solicitudes/${sol.id_solicitud}/confirmar`, { autorizadas: { [pedido[0].id_producto]: 4 } });
  ok(r.s === 200, 'la coordinadora confirma la solicitud (autoriza 4 en lugar de 5)');
  const renR = [{ id_producto: pedido[0].id_producto, cantidad_recibida: 3, lote_codigo: 'PRUEBA-' + uuid.slice(0, 6).toUpperCase(), fecha_caducidad: '2027-12-31' },
    { id_producto: pedido[1].id_producto, cantidad_recibida: 5, lote_codigo: 'PRUEBA-' + uuid.slice(0, 6).toUpperCase(), fecha_caducidad: '2027-12-31' }];
  const uuidR = crypto.randomUUID();
  r = await api(nut, 'POST', '/inventario/recepciones', { uuid_cliente: uuidR, id_solicitud: sol.id_solicitud, renglones: renR, evidencias: ['/fotos/prueba.jpg'] });
  ok(r.s === 200, 'la App registra la recepción ' + (r.j.error || ''));
  const id_rec = r.j.id_recepcion;
  const dif = await num('SELECT COUNT(*) FROM detalle_recepcion WHERE id_recepcion = ? AND diferencia <> 0', [id_rec]);
  ok(dif === 1, 'la recepción detecta 1 diferencia contra lo autorizado (llegaron 3 de 4)');
  r = await api(nut, 'POST', '/inventario/recepciones', { uuid_cliente: uuidR, id_solicitud: sol.id_solicitud, renglones: renR });
  ok(r.j.duplicado === true, 'el reenvío de la recepción tampoco duplica');
  const sAntes = []; for (const x of renR) sAntes.push(await stock(1, x.id_producto));
  r = await api(coo, 'POST', `/inventario/recepciones/${id_rec}/validar`);
  let sube2 = true; for (let i = 0; i < renR.length; i++) if ((await stock(1, renR[i].id_producto)) !== sAntes[i] + renR[i].cantidad_recibida) sube2 = false;
  ok(r.s === 200 && sube2, 'validar la recepción registra la entrada y suma el stock');
  ok((await uno('SELECT estado FROM solicitud_mercancia WHERE id_solicitud = ?', [sol.id_solicitud])).estado === 'surtida', 'la solicitud queda surtida');
  ok((await api(coo, 'POST', `/inventario/recepciones/${id_rec}/validar`)).s === 409, 'no se puede validar dos veces');

  console.log('ETL y dashboard (OE9)');
  r = await api(dir, 'POST', '/inventario/dashboard/etl/ejecutar');
  ok(r.s === 200 && r.j.estado === 'exitosa', `ETL exitoso: ${r.j.extraidas} filas extraídas, ${r.j.cargadas} cargadas ${r.j.error || ''}`);
  r = await api(dir, 'GET', '/inventario/dashboard');
  ok(r.s === 200 && r.j.tarjetas && r.j.tarjetas.aplicaciones > 0, `dashboard: ${JSON.stringify(r.j.tarjetas)}`);
  r = await api(dir, 'GET', '/inventario/dashboard/etl');
  ok(r.s === 200 && r.j.movimientos_sin_cargar === 0, 'después del ETL no quedan movimientos sin cargar');
  await api(nut, 'POST', '/inventario/ventas', { renglones: [{ id_producto: prod.id_producto, cantidad: 1 }] });
  r = await api(dir, 'GET', '/inventario/dashboard/etl');
  ok(r.j.movimientos_sin_cargar === 1, 'una venta nueva aparece como 1 movimiento sin cargar hasta el siguiente ETL');

  console.log('Integridad final');
  const inv = await invariante();
  ok(inv.length === 0, 'el stock de cada existencia = suma de sus movimientos' + (inv.length ? ' ' + JSON.stringify(inv.slice(0, 3)) : ''));
  console.log(fallos ? `\n${fallos} FALLOS` : '\nTODO BIEN');
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
