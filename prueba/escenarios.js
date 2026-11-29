// Escenarios de días reales de trabajo (complementa prueba/transacciones.js). Corre contra la BASE DE PRUEBA.
// Uso (con el servidor encendido):  node prueba/escenarios.js
//   1. Lunes: entrega con faltante, devuelta por la coordinadora, corregida en la App y validada.
//   2. Martes: paciente nuevo sin cita → alta → cita inmediata → primera consulta → protocolo → dosis.
//   3. Seguimiento con cambio de dosis (nuevo protocolo) y consulta cerrada que ya no se edita.
//   4. Agenda: dos recepcionistas apartan el mismo horario a la vez; reagendar, cancelar, liberar el horario.
//   5. Recordatorios por WhatsApp y recuperación de pacientes en abandono.
//   6. Sábado: conteo devuelto y corregido; un ajuste aprobado y otro rechazado; solicitud modificada.
//   7. Sucursales y seguridad: nutrióloga de otra sucursal, cuenta dada de baja, sesión de la App, fotos sin sesión.
require('../servidor/env');
const crypto = require('crypto');
const B = (process.env.URL_PRUEBA || 'http://localhost:' + (process.env.PORT || 3000)) + '/api';
let consulta;
if (process.env.SHIM_DIR) {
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
async function api(tok, met, ruta, cuerpo) {
  const r = await fetch(B + ruta, { method: met, headers: { 'Content-Type': 'application/json', 'X-Base': 'prueba', ...(tok ? { Authorization: 'Bearer ' + tok } : {}) }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  return { s: r.status, j: await r.json().catch(() => ({})) };
}
const login = async (c, extra = {}) => (await api(null, 'POST', '/nucleo/sesion', { correo: c, contrasena: 'clidep123', ...extra })).j;
const stock = (s, p) => num('SELECT stock_actual FROM existencia WHERE id_sucursal = ? AND id_producto = ?', [s, p]);
const fecha = (dias) => { const x = new Date(); x.setDate(x.getDate() + dias); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };
const H = fecha(0);
const invariante = async () => (await consulta(`SELECT e.id_sucursal, e.id_producto FROM existencia e WHERE e.stock_actual <>
      COALESCE((SELECT SUM(v.stock) FROM v_stock_por_lote v WHERE v.id_sucursal = e.id_sucursal AND v.id_producto = e.id_producto), 0)`)).length;

(async () => {
  const rec = (await login('mariana.lopez@clidep.mx')).token, nut = (await login('daniela.garza@clidep.mx')).token;
  const coo = (await login('coordinacion@clidep.mx')).token, dir = (await login('direccion@clidep.mx')).token;
  const idNut = (await uno("SELECT id_usuario FROM usuario WHERE correo = 'daniela.garza@clidep.mx'")).id_usuario;
  let r;

  console.log('1. Lunes · entrega con faltante, devuelta y corregida');
  // la coordinadora confirma la solicitud pendiente (si hay) para que exista una entrega esperada
  let esp = (await api(nut, 'GET', '/inventario/esperado')).j;
  if (!esp.solicitud) {
    const env = (await api(coo, 'GET', '/inventario/solicitudes?estado=enviada&id_sucursal=1')).j[0];
    if (env) await api(coo, 'POST', `/inventario/solicitudes/${env.id_solicitud}/confirmar`, { autorizadas: {} });
    esp = (await api(nut, 'GET', '/inventario/esperado')).j;
  }
  ok(!!esp.solicitud, 'la App ve la entrega que autorizó la coordinadora');
  if (esp.solicitud) {
    const ren = esp.renglones.map((x, i) => ({ id_producto: x.id_producto, cantidad_recibida: i === 0 ? Math.max(0, x.cantidad_esperada - 1) : x.cantidad_esperada, lote_codigo: x.tipo_producto === 'medicamento' ? 'L-ESC1' : null, fecha_caducidad: x.tipo_producto === 'medicamento' ? '2027-10-31' : null }));
    const sinLote = ren.map((x) => ({ ...x, lote_codigo: null }));
    const tieneMed = esp.renglones.some((x) => x.tipo_producto === 'medicamento');
    if (tieneMed) {
      r = await api(nut, 'POST', '/inventario/recepciones', { uuid_cliente: crypto.randomUUID(), id_solicitud: esp.solicitud.id_solicitud, renglones: sinLote, evidencias: ['/fotos/prueba.jpg'] });
      ok(r.s === 400 && /lote/.test(r.j.error || ''), 'un medicamento sin lote se rechaza: ' + r.j.error);
    }
    r = await api(nut, 'POST', '/inventario/recepciones', { uuid_cliente: crypto.randomUUID(), id_solicitud: esp.solicitud.id_solicitud, renglones: ren, evidencias: ['/fotos/prueba.jpg'] });
    ok(r.s === 200, 'la nutrióloga captura la entrega con 1 faltante ' + (r.j.error || ''));
    const idr = r.j.id_recepcion;
    r = await api(nut, 'POST', '/inventario/recepciones', { uuid_cliente: crypto.randomUUID(), id_solicitud: esp.solicitud.id_solicitud, renglones: ren });
    ok(r.s === 409, 'capturar dos veces la misma entrega (otro celular) se rechaza: ' + r.j.error);
    ok((await api(coo, 'POST', `/inventario/recepciones/${idr}/devolver`, {})).s === 400, 'devolver exige el motivo');
    r = await api(coo, 'POST', `/inventario/recepciones/${idr}/devolver`, { motivo: 'Revisa la caja otra vez: el faltante sí venía' });
    ok(r.s === 200, 'la coordinadora la devuelve con su motivo');
    ok((await num("SELECT COUNT(*) FROM aviso WHERE id_usuario = ? AND motivo = 'Recepción devuelta'", [idNut])) > 0, 'a la nutrióloga le llega el aviso de la devolución');
    ok((await api(coo, 'POST', `/inventario/recepciones/${idr}/validar`)).s === 409, 'una recepción devuelta no se puede validar');
    const corr = ren.map((x, i) => (i === 0 ? { ...x, cantidad_recibida: esp.renglones[0].cantidad_esperada } : x));
    r = await api(nut, 'PUT', `/inventario/recepciones/${idr}`, { renglones: corr });
    ok(r.s === 200, 'la nutrióloga la corrige en la App');
    const antes = await stock(1, corr[0].id_producto);
    r = await api(coo, 'POST', `/inventario/recepciones/${idr}/validar`);
    ok(r.s === 200 && (await stock(1, corr[0].id_producto)) === antes + Number(corr[0].cantidad_recibida), `al validarla entra lo corregido al stock (+${corr[0].cantidad_recibida})`);
    ok((await uno('SELECT estado FROM solicitud_mercancia WHERE id_solicitud = ?', [esp.solicitud.id_solicitud])).estado === 'surtida', 'la solicitud queda surtida y la App ya no espera esa entrega');
    ok(!(await api(nut, 'GET', '/inventario/esperado')).j.solicitud, 'ya no hay entrega esperada');
  }

  console.log('2. Paciente nuevo sin cita: alta → cita ahora → primera consulta → dosis');
  r = await api(rec, 'POST', '/recepcion/pacientes', { nombre: 'Andrea', apellido_paterno: 'Escenario', apellido_materno: 'Nueva', fecha_nacimiento: '1992-05-10', sexo: 'F', telefono: '8117778899' });
  const idp = r.j.id_paciente; ok(!!r.j.folio, 'alta con folio ' + r.j.folio);
  const ocup = (await consulta(`SELECT hora FROM cita WHERE id_usuario = ? AND fecha = ? AND estado IN ('pendiente','confirmada')`, [idNut, H])).map((x) => String(x.hora).slice(0, 5));
  const libre = ['19:00', '18:30', '18:00', '17:30', '15:30', '14:30', '09:30', '08:30', '08:00'].find((h) => !ocup.some((o) => Math.abs((+o.slice(0, 2) * 60 + +o.slice(3)) - (+h.slice(0, 2) * 60 + +h.slice(3))) < 30));
  r = await api(rec, 'POST', '/recepcion/citas', { id_paciente: idp, id_usuario: idNut, fecha: H, hora: libre });
  const idc = r.j.id_cita; ok(r.s === 200, `cita hoy a las ${libre} ` + (r.j.error || ''));
  r = await api(nut, 'GET', '/nutriologos/citas-del-dia');
  const fila = r.j.find((x) => x.id_cita === idc);
  ok(fila && Number(fila.primera) === 1, 'en las citas del día sale marcada como primera consulta');
  const idcon = (await api(nut, 'POST', '/nutriologos/consultas', { id_cita: idc })).j.id_consulta;
  r = await api(nut, 'PUT', '/nutriologos/consultas/' + idcon, { peso_kg: 92.4, estatura_cm: 158, porcentaje_grasa: 41, porcentaje_musculo: 23, grasa_visceral: 13 });
  ok(r.s === 200, 'mediciones de la primera consulta');
  ok((await api(nut, 'POST', '/nutriologos/aplicaciones', { id_consulta: idcon })).s === 400, 'sin protocolo no se puede aplicar dosis (mensaje claro)');
  const eq = (await api(nut, 'GET', '/nutriologos/equivalencias')).j.filter((e) => e.activa);
  const eq1 = eq.find((e) => /Mounjaro/.test(e.producto || e.nombre || '')) || eq[0];
  r = await api(nut, 'POST', '/nutriologos/protocolos', { id_paciente: idp, id_equivalencia: eq1.id_equivalencia });
  const idpro = r.j.id_protocolo; ok(r.s === 200, 'asigna protocolo ' + (r.j.error || ''));
  ok((await api(nut, 'POST', '/nutriologos/protocolos', { id_paciente: idp, id_equivalencia: eq1.id_equivalencia })).s === 409, 'no puede tener dos protocolos vigentes');
  r = await api(nut, 'POST', '/nutriologos/aplicaciones', { id_consulta: idcon });
  ok(r.s === 200, 'aplica la dosis y se descuenta del inventario ' + (r.j.error || ''));
  r = await api(nut, 'POST', `/nutriologos/consultas/${idcon}/cerrar`);
  ok(r.s === 200, 'cierra la consulta');
  ok((await api(nut, 'PUT', '/nutriologos/consultas/' + idcon, { peso_kg: 90 })).s >= 400, 'una consulta cerrada ya no se edita');
  r = await api(rec, 'GET', '/recepcion/citas?fecha=' + H);
  ok(r.j.find((x) => x.id_cita === idc).id_consulta, 'en la agenda de la recepcionista la cita aparece atendida');

  console.log('3. Seguimiento: sube la dosis');
  const eq2 = eq.find((e) => e.id_producto === eq1.id_producto && e.id_equivalencia !== eq1.id_equivalencia) || eq.find((e) => e.id_equivalencia !== eq1.id_equivalencia);
  r = await api(nut, 'POST', `/nutriologos/protocolos/${idpro}/subir`, { id_equivalencia: eq2.id_equivalencia });
  ok(r.s === 200, 'sube la dosis: nuevo protocolo ' + (r.j.error || ''));
  ok((await uno('SELECT estado FROM protocolo WHERE id_protocolo = ?', [idpro])).estado === 'finalizado', 'el protocolo anterior queda finalizado (historial)');
  r = await api(nut, 'GET', '/nutriologos/protocolos/vigente/' + idp);
  ok(r.j && r.j.id_equivalencia === eq2.id_equivalencia, 'el vigente es el de la dosis nueva');
  r = await api(rec, 'POST', '/recepcion/citas', { id_paciente: idp, id_usuario: idNut, fecha: fecha(7), hora: '10:00' });
  const idc2 = r.j.id_cita;
  ok(Number((await api(nut, 'GET', '/nutriologos/citas-del-dia?fecha=' + fecha(7))).j.find((x) => x.id_cita === idc2)?.primera || 0) === 0, 'su siguiente cita ya no sale como primera consulta');

  console.log('4. Agenda: dos recepcionistas, mismo horario, al mismo tiempo');
  const pacs = (await consulta("SELECT id_paciente FROM paciente WHERE activo = 1 AND id_paciente <> ? LIMIT 2", [idp])).map((x) => x.id_paciente);
  const dia = fecha(9);
  const [a, b] = await Promise.all(pacs.map((id) => api(rec, 'POST', '/recepcion/citas', { id_paciente: id, id_usuario: idNut, fecha: dia, hora: '11:00' })));
  ok([a.s, b.s].sort().join() === '200,409', `solo una se queda con el horario (${a.s}, ${b.s}): ${(a.j.error || b.j.error)}`);
  const ganadora = a.s === 200 ? a.j.id_cita : b.j.id_cita;
  r = await api(rec, 'PUT', `/recepcion/citas/${idc2}`, { fecha: dia, hora: '11:15' });
  ok(r.s === 409, 'reagendar encima de otra cita se rechaza');
  r = await api(rec, 'POST', `/recepcion/citas/${ganadora}/estado`, { estado: 'cancelada' });
  ok(r.s === 200, 'se cancela la cita');
  r = await api(rec, 'PUT', `/recepcion/citas/${idc2}`, { fecha: dia, hora: '11:00' });
  ok(r.s === 200, 'el horario liberado se puede volver a ocupar (reagendar) ' + (r.j.error || ''));
  ok((await api(rec, 'POST', `/recepcion/citas/${ganadora}/estado`, { estado: 'confirmada' })).s === 400, 'una cita cancelada ya no se confirma');
  ok((await api(rec, 'POST', `/recepcion/citas/${idc2}/estado`, { estado: 'no_asistio' })).s === 400, 'no se marca «no asistió» antes de la hora de la cita');
  ok((await api(rec, 'POST', '/recepcion/citas', { id_paciente: idp, id_usuario: idNut, fecha: fecha(-1), hora: '10:00' })).s === 400, 'no se agenda en una fecha pasada');

  console.log('5. Recordatorios por WhatsApp y recuperación');
  r = await api(rec, 'GET', '/recepcion/recordatorios?fecha=' + dia);
  const rc = r.j.find((x) => x.id_cita === idc2);
  ok(rc && rc.estado === 'pendiente', 'al reagendar, el recordatorio vuelve a quedar pendiente con la nueva fecha');
  r = await api(rec, 'GET', `/recepcion/recordatorios/${rc.id_recordatorio}/whatsapp`);
  ok(r.s === 200 && r.j.enlace.startsWith('https://wa.me/52') && /11:00/.test(decodeURIComponent(r.j.enlace)), 'el enlace de WhatsApp lleva lada 52 y la hora nueva');
  r = await api(rec, 'POST', `/recepcion/recordatorios/${rc.id_recordatorio}/enviado`);
  ok(r.s === 200 && (await uno('SELECT estado FROM recordatorio WHERE id_recordatorio = ?', [rc.id_recordatorio])).estado === 'enviado', 'se marca como enviado');
  const ab = (await api(rec, 'GET', '/recepcion/abandono')).j;
  ok(Array.isArray(ab), `pacientes en abandono de su sucursal: ${ab.length}`);
  if (ab.length) {
    ok((await api(rec, 'POST', `/recepcion/pacientes/${ab[0].id_paciente}/intentos`, { resultado: 'otro' })).s === 400, '«otro» sin motivo se rechaza');
    r = await api(rec, 'POST', `/recepcion/pacientes/${ab[0].id_paciente}/intentos`, { resultado: 'no_contesto' });
    ok(r.s === 200 && (await api(rec, 'GET', '/recepcion/abandono')).j.find((x) => x.id_paciente === ab[0].id_paciente).intentos === Number(ab[0].intentos) + 1, 'el intento se registra y se suma al paciente');
  }

  console.log('6. Sábado: conteo devuelto, corregido y resuelto');
  const pl = (await api(nut, 'GET', '/inventario/conteos/plantilla')).j;
  const renC = []; for (const p of pl) renC.push({ id_producto: p.id_producto, stock_fisico: await stock(1, p.id_producto) });
  const [d1, d2] = renC.filter((x) => x.stock_fisico > 2).slice(0, 2);
  d1.stock_fisico -= 2; d2.stock_fisico += 1;
  const uu = crypto.randomUUID();
  r = await api(nut, 'POST', '/inventario/conteos', { uuid_cliente: uu, fecha_cierre: `2031-0${1 + Math.floor(Math.random() * 9)}-1${Math.floor(Math.random() * 9)}`, renglones: renC, solicitud: [{ id_producto: d1.id_producto, cantidad: 3 }] });
  ok(r.s === 200 && r.j.diferencias === 2, 'conteo con 2 diferencias y una solicitud ' + (r.j.error || ''));
  const idct = r.j.id_conteo, idsol = r.j.id_solicitud;
  r = await api(coo, 'POST', `/inventario/conteos/${idct}/devolver`, { motivo: 'Vuelve a contar las proteínas' });
  ok(r.s === 200 && (await num('SELECT COUNT(*) FROM ajuste WHERE id_conteo = ?', [idct])) === 0, 'devuelto: sus ajustes pendientes se quitan');
  d2.stock_fisico -= 1;   // al recontar, ese sí cuadraba
  r = await api(nut, 'PUT', `/inventario/conteos/${idct}`, { renglones: renC });
  ok(r.s === 200 && (await num("SELECT COUNT(*) FROM ajuste WHERE id_conteo = ? AND estado = 'pendiente'", [idct])) === 1, 'corregido: queda 1 ajuste pendiente');
  const aj = (await uno("SELECT id_movimiento FROM ajuste WHERE id_conteo = ?", [idct])).id_movimiento;
  const s1 = await stock(1, d1.id_producto);
  r = await api(coo, 'POST', `/inventario/ajustes/${aj}/rechazar`);
  ok(r.s === 200 && (await stock(1, d1.id_producto)) === s1, 'un ajuste rechazado no cambia el stock');
  ok((await api(coo, 'POST', `/inventario/ajustes/${aj}/aprobar`)).s === 409, 'un ajuste ya resuelto no se vuelve a resolver');
  r = await api(nut, 'PUT', `/inventario/solicitudes/${idsol}`, { renglones: [{ id_producto: d1.id_producto, cantidad: 6 }] });
  ok(r.s === 200, 'antes de que la confirmen, la nutrióloga cambia su solicitud ' + (r.j.error || ''));
  r = await api(coo, 'POST', `/inventario/solicitudes/${idsol}/confirmar`, { autorizadas: { [d1.id_producto]: 5 } });
  ok(r.s === 200, 'la coordinadora la confirma autorizando 5 de 6');
  ok((await api(nut, 'PUT', `/inventario/solicitudes/${idsol}`, { renglones: [{ id_producto: d1.id_producto, cantidad: 9 }] })).s >= 400, 'confirmada ya no se puede cambiar');
  esp = (await api(nut, 'GET', '/inventario/esperado')).j;
  ok(esp.solicitud && esp.solicitud.id_solicitud === idsol && Number(esp.renglones.find((x) => x.id_producto === d1.id_producto).cantidad_esperada) === 5, 'el lunes la App espera las 5 autorizadas');

  console.log('7. Sucursales y seguridad');
  const roles = (await api(dir, 'GET', '/nucleo/roles')).j;
  const rolNut = roles.find((x) => x.nombre === 'nutriologo').id_rol;
  const suc2 = (await uno("SELECT id_sucursal FROM sucursal WHERE nombre = 'Mitras'")).id_sucursal;
  const correo = `prueba.mitras.${Date.now()}@clidep.mx`;
  r = await api(dir, 'POST', '/nucleo/usuarios', { nombre_completo: 'Lic. Prueba Mitras', correo, id_rol: rolNut, id_sucursal: suc2, contrasena: 'clidep123' });
  ok(r.s === 200, 'Dirección da de alta a una nutrióloga de Mitras ' + (r.j.error || ''));
  const idm = r.j.id_usuario;
  const lm = await login(correo, { dispositivo: 'movil' });
  const exp = JSON.parse(Buffer.from(lm.token.split('.')[1], 'base64url').toString()).exp;
  ok(exp - Date.now() / 1000 > 25 * 86400, 'la sesión de la App dura 30 días (no pide contraseña cada día)');
  const le = await login('mariana.lopez@clidep.mx');
  const expE = JSON.parse(Buffer.from(le.token.split('.')[1], 'base64url').toString()).exp;
  ok(expE - Date.now() / 1000 > 13 * 3600 && expE - Date.now() / 1000 < 15 * 3600, 'la del escritorio dura un turno (14 h)');
  const mt = lm.token;
  r = await api(mt, 'GET', '/inventario/existencias?id_sucursal=1');
  ok(r.s === 200 && r.j.every((x) => x.id_sucursal === suc2), 'la nutrióloga de Mitras no ve el inventario de Apodaca 1');
  ok(!(await api(mt, 'GET', '/inventario/esperado')).j.solicitud, 'ni sus entregas');
  ok((await api(mt, 'GET', '/nutriologos/citas-del-dia')).j.length === 0, 'ni sus citas');
  r = await api(rec, 'POST', '/recepcion/citas', { id_paciente: idp, id_usuario: idm, fecha: fecha(10), hora: '10:00' });
  ok(r.s === 400 && /otra sucursal/.test(r.j.error || ''), 'en Apodaca 1 no se le puede agendar a una nutrióloga de Mitras: ' + r.j.error);
  r = await api(dir, 'POST', `/nucleo/usuarios/${idm}/activo`);
  ok(r.s === 200 && (await api(mt, 'GET', '/nucleo/sesion')).s === 401, 'al darla de baja, su sesión deja de valer en ese momento');
  ok((await login(correo)).token === undefined, 'y ya no puede iniciar sesión');
  r = await fetch(B + '/inventario/fotos', { method: 'POST', headers: { 'Content-Type': 'image/jpeg', 'X-Base': 'prueba' }, body: Buffer.from('x') });
  ok(r.status === 401, 'subir fotos exige sesión');
  ok((await api(rec, 'GET', '/nutriologos/expedientes/' + idp)).s === 403, 'la recepcionista no puede abrir el expediente clínico');
  const ficha = (await api(rec, 'GET', '/recepcion/pacientes/' + idp)).j;
  ok(ficha && !('tipo_sangre' in ficha) && !('alergias' in ficha), 'la ficha de Recepción no trae datos médicos');

  ok((await invariante()) === 0, 'al final de la semana, el stock de cada existencia = suma de sus movimientos');
  console.log(fallos ? `\n${fallos} FALLOS` : '\nTODO BIEN');
  process.exit(fallos ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
