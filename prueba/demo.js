// Prueba de la APP DE DEMOSTRACIÓN (sin servidor): el servidor del sistema compilado para el celular
// (cliente/dist/demo-servidor.cjs, lo genera scripts/compilar.js) sobre sql.js, el mismo SQLite que va en la APK.
// Revisa que se cree la base de demostración, que respondan las rutas que usa la App, que las reglas del sistema
// sigan valiendo (permisos, no duplicar capturas) y que la base se pueda guardar y volver a abrir en el celular.
//   node scripts/compilar.js && node prueba/demo.js
const path = require('path');
const initSqlJs = require('sql.js');
const s = require(path.join(__dirname, '..', 'cliente', 'dist', 'demo-servidor.cjs'));
const { crearMotorSqljs } = require(path.join(__dirname, '..', 'cliente', 'src', 'demo', 'motor-sqljs.js'));

let fallas = 0;
const ok = (c, t) => { console.log((c ? '  ✓ ' : '  ✗ ') + t); if (!c) fallas++; };
const pad = (n) => String(n).padStart(2, '0');
const d = new Date(); const HOY = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

(async () => {
  const SQL = await initSqlJs();
  s.estado.motor = crearMotorSqljs(SQL);
  const t0 = Date.now();
  await s.sembrar();
  ok(await s.hayBase(), `base de demostración creada con sql.js (${Date.now() - t0} ms)`);
  const pedir = (metodo, url, cuerpo, token, tipo) => s.atender({ metodo, url, cabeceras: { ...(token ? { Authorization: 'Bearer ' + token } : {}), 'Content-Type': tipo || 'application/json' }, cuerpo });

  let r = await pedir('POST', '/api/nucleo/sesion', { correo: 'mariana.lopez@clidep.mx', contrasena: 'clidep123', dispositivo: 'movil' });
  ok(r.estado === 200 && r.cuerpo.usuario.rol === 'recepcionista', 'entra la recepcionista');
  const tr = r.cuerpo.token;
  ok((await pedir('POST', '/api/nucleo/sesion', { correo: 'mariana.lopez@clidep.mx', contrasena: 'otra' })).estado === 401, 'una contraseña equivocada no entra');
  r = await pedir('GET', '/api/recepcion/citas?fecha=' + HOY, undefined, tr);
  ok(r.estado === 200 && r.cuerpo.length > 0, `citas de hoy: ${r.cuerpo.length}`);
  const pendiente = r.cuerpo.find((c) => c.estado === 'pendiente');
  ok((await pedir('POST', `/api/recepcion/citas/${pendiente.id_cita}/estado`, { estado: 'confirmada' }, tr)).estado === 200, 'confirma una cita');
  r = await pedir('POST', '/api/recepcion/pacientes', { nombre: 'Prueba', apellido_paterno: 'Demostración', fecha_nacimiento: '1990-01-01', sexo: 'F', telefono: '8112345678' }, tr);
  ok(r.estado === 200 && /^CLD-\d{5}$/.test(r.cuerpo.folio), 'alta de paciente con folio ' + r.cuerpo.folio);
  ok((await pedir('GET', '/api/inventario/esperado', undefined, tr)).estado === 403, 'la recepcionista no entra a inventario (permisos del sistema)');

  r = await pedir('POST', '/api/nucleo/sesion', { correo: 'daniela.garza@clidep.mx', contrasena: 'clidep123', dispositivo: 'movil' });
  const tn = r.cuerpo.token;
  r = await pedir('GET', '/api/inventario/esperado', undefined, tn);
  ok(r.estado === 200 && !!r.cuerpo.solicitud, 'la nutrióloga ve la entrega que debe llegar');
  const esp = r.cuerpo;
  const foto = await pedir('POST', '/api/inventario/fotos', new Uint8Array([255, 216, 255, 224, 0, 16]), tn, 'image/jpeg');
  ok(foto.estado === 200 && s.estado.fotos.has(foto.cuerpo.url.replace('/fotos/', '')), 'la foto se guarda en el celular');
  const renglones = esp.renglones.map((x) => ({ id_producto: x.id_producto, cantidad_recibida: x.cantidad_esperada, ...(x.tipo_producto === 'medicamento' ? { lote_codigo: 'L-DEMO', fecha_caducidad: '2027-12-31' } : {}) }));
  const entrega = { uuid_cliente: 'demo-prueba-1', id_solicitud: esp.solicitud.id_solicitud, fecha_hora: HOY + ' 10:00:00', renglones, evidencias: [foto.cuerpo.url] };
  r = await pedir('POST', '/api/inventario/recepciones', entrega, tn);
  ok(r.estado === 200 && r.cuerpo.id_recepcion, 'captura la entrega');
  r = await pedir('POST', '/api/inventario/recepciones', entrega, tn);
  ok(r.estado === 200 && r.cuerpo.duplicado, 'reenviar la misma captura no la duplica');

  // Guardar en el celular y volver a abrir: la base exportada trae lo capturado.
  const copias = {};
  for (const n of s.BASES) copias[n] = await s.exportar(n);
  ok(copias[s.BASE] && copias[s.BASE].length > 10000, `la base se exporta para guardarla (${Math.round(copias[s.BASE].length / 1024)} KB)`);
  r = await pedir('GET', '/api/recepcion/pacientes?texto=demostracion', undefined, tr);
  ok(r.estado === 200 && r.cuerpo.length === 1, 'después de exportar, la base sigue funcionando');
  const otro = crearMotorSqljs(SQL);
  for (const n of s.BASES) await otro.abrir(n, copias[n]);
  s.estado.motor = otro;
  r = await pedir('GET', '/api/recepcion/pacientes?texto=demostracion', undefined, tr);
  ok(r.estado === 200 && r.cuerpo.length === 1, 'al volver a abrir la base guardada, el paciente capturado sigue ahí');
  r = await pedir('GET', '/api/inventario/recepciones', undefined, tn);
  ok(r.estado === 200 && r.cuerpo.some((x) => x.estado === 'capturada'), 'y la entrega capturada también');

  console.log(fallas ? `\n${fallas} revisiones fallaron.` : '\nLa App de demostración funciona con sql.js.');
  process.exit(fallas ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
