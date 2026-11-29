// MÓDULO NÚCLEO COMÚN
// Submódulos (en el orden del diagrama de modularidad): Inicio de sesión · Notificaciones · Usuarios y roles ·
// Sucursales · Parámetros del sistema · Bitácora de acceso. Rutas: /api/nucleo/...
const express = require('express');
const { q, uno, transaccion, ErrorNegocio, ahora, conBase, hayPrueba } = require('../../bd');
const { iniciarSesion, permiso, soloRol, hash, bcrypt, permisosDe, olvidarVigencia } = require('../../auth');
const { r, req1, limpiar, entero } = require('../../util');

const publico = express.Router();
const api = express.Router();

// =========================================================== Inicio de sesión
// Iniciar sesión (público) · Cambiar contraseña · Cerrar sesión (el cliente descarta el token)
// La cuenta decide la base: primero la de la clínica; si ahí no existe y el servidor tiene base de prueba, se busca en ella.
// Así nadie tiene que elegir la base al entrar (la sesión de prueba se distingue después por su franja amarilla).
publico.post('/sesion', r(async (req) => {
  const entrar = () => iniciarSesion(req.body.correo, req.body.contrasena, req.body.dispositivo === 'movil' ? 'movil' : 'escritorio');
  try { return await conBase('operacion', entrar); }
  catch (e) {
    if (!(e instanceof ErrorNegocio) || !(await hayPrueba())) throw e;
    return conBase('prueba', entrar);
  }
}));
api.get('/sesion', r(async (req) => {
  const u = await uno('SELECT correo, debe_cambiar_contrasena, id_rol FROM usuario WHERE id_usuario = ?', [req.usuario.id_usuario]);
  return { ...req.usuario, correo: u.correo, permisos: await permisosDe(u.id_rol), debe_cambiar_contrasena: !!u.debe_cambiar_contrasena };
}));
api.post('/sesion/contrasena', r(async (req) => {
  const { actual, nueva } = req.body;
  if (!nueva || String(nueva).length < 8) throw new ErrorNegocio('La contraseña nueva debe tener al menos 8 caracteres.');
  const u = await uno('SELECT contrasena_hash FROM usuario WHERE id_usuario = ?', [req.usuario.id_usuario]);
  if (!(await bcrypt.compare(String(actual || ''), u.contrasena_hash))) throw new ErrorNegocio('La contraseña actual no es correcta.');
  const h = await hash(nueva);
  await transaccion('Cambiar contraseña', req.usuario, (c) =>
    c.q('UPDATE usuario SET contrasena_hash = ?, debe_cambiar_contrasena = 0 WHERE id_usuario = ?', [h, req.usuario.id_usuario]));
  return { ok: true };
}));

// =========================================================== Notificaciones
// Consultar mis avisos · (Avisos a la coordinadora y al nutriólogo: los hace el sistema, ver avisos.js) ·
// Marcar como leído · Historial de avisos (solo consulta del propietario)
api.get('/avisos', r(async (req) => q(
  `SELECT id_aviso, motivo, mensaje, proceso, fecha_hora, leido FROM aviso
    WHERE id_usuario = ? ${req.query.no_leidos === '1' ? 'AND leido = 0' : ''} ORDER BY fecha_hora DESC, id_aviso DESC LIMIT 100`, [req.usuario.id_usuario])));
api.get('/avisos/sin-leer', r(async (req) => uno('SELECT COUNT(*) AS n FROM aviso WHERE id_usuario = ? AND leido = 0', [req.usuario.id_usuario])));
api.post('/avisos/:id/leido', r(async (req) => transaccion('Marcar como leído', req.usuario, async (c) => {
  await c.q('UPDATE aviso SET leido = 1 WHERE id_aviso = ? AND id_usuario = ?', [req.params.id, req.usuario.id_usuario]);
  return { ok: true };
})));
api.get('/avisos/historial', soloRol('direccion'), r(async (req) => {
  const w = []; const v = [];
  if (req.query.id_usuario) { w.push('a.id_usuario = ?'); v.push(req.query.id_usuario); }
  if (req.query.proceso) { w.push('a.proceso = ?'); v.push(req.query.proceso); }
  return q(`SELECT a.id_aviso, a.fecha_hora, u.nombre_completo AS destinatario, a.motivo, a.mensaje, a.proceso, a.leido
              FROM aviso a JOIN usuario u ON u.id_usuario = a.id_usuario ${w.length ? 'WHERE ' + w.join(' AND ') : ''}
             ORDER BY a.fecha_hora DESC, a.id_aviso DESC LIMIT 300`, v);
}));

// =========================================================== Usuarios y roles
const USR = permiso('nucleo.usuarios_y_roles');
api.get('/usuarios', USR, r(async (req) => {
  const w = []; const v = []; const f = req.query;
  if (f.texto) { w.push('(u.nombre_completo LIKE ? OR u.correo LIKE ?)'); v.push(`%${f.texto}%`, `%${f.texto}%`); }
  if (f.id_rol) { w.push('u.id_rol = ?'); v.push(f.id_rol); }
  if (f.id_sucursal) { w.push('u.id_sucursal = ?'); v.push(f.id_sucursal); }
  if (f.activo === '1' || f.activo === '0') { w.push('u.activo = ?'); v.push(Number(f.activo)); }
  return q(`SELECT u.id_usuario, u.nombre_completo, u.correo, u.activo, u.debe_cambiar_contrasena, u.id_rol, r.nombre AS rol, u.id_sucursal, s.nombre AS sucursal, u.fecha_alta
              FROM usuario u JOIN rol r ON r.id_rol = u.id_rol LEFT JOIN sucursal s ON s.id_sucursal = u.id_sucursal
             ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY r.id_rol, u.nombre_completo`, v);
}));
api.post('/usuarios', USR, r(async (req) => {
  const d = limpiar(req.body, ['nombre_completo', 'correo', 'id_rol', 'id_sucursal', 'contrasena']);
  req1(d, 'nombre_completo', 'correo', 'id_rol', 'contrasena');
  if (String(d.contrasena).length < 8) throw new ErrorNegocio('La contraseña temporal debe tener al menos 8 caracteres.');
  const h = await hash(d.contrasena);
  return transaccion('Dar de alta usuario', req.usuario, async (c) => ({
    id_usuario: await c.insertar('usuario', { nombre_completo: d.nombre_completo, correo: d.correo.toLowerCase(), id_rol: d.id_rol, id_sucursal: d.id_sucursal, contrasena_hash: h, debe_cambiar_contrasena: 1, fecha_alta: ahora() }),
  }));
}));
api.put('/usuarios/:id', USR, r(async (req) => {
  const d = limpiar(req.body, ['nombre_completo', 'correo', 'id_rol', 'id_sucursal']);
  req1(d, 'nombre_completo', 'correo', 'id_rol');
  return transaccion('Modificar usuario', req.usuario, async (c) => {
    await c.q('UPDATE usuario SET nombre_completo = ?, correo = ?, id_rol = ?, id_sucursal = ? WHERE id_usuario = ?', [d.nombre_completo, d.correo.toLowerCase(), d.id_rol, d.id_sucursal, req.params.id]);
    olvidarVigencia(req.base, Number(req.params.id));
    return { ok: true };
  });
}));
api.post('/usuarios/:id/restablecer', USR, r(async (req) => {
  const d = limpiar(req.body, ['contrasena']);
  const temporal = d.contrasena || 'Clidep-' + Math.random().toString(36).slice(2, 8);
  if (String(temporal).length < 8) throw new ErrorNegocio('La contraseña temporal debe tener al menos 8 caracteres.');
  const h = await hash(temporal);
  await transaccion('Restablecer contraseña', req.usuario, (c) => c.q('UPDATE usuario SET contrasena_hash = ?, debe_cambiar_contrasena = 1 WHERE id_usuario = ?', [h, req.params.id]));
  return { temporal };
}));
api.post('/usuarios/:id/activo', USR, r(async (req) => transaccion('Dar de baja o reactivar usuario', req.usuario, async (c) => {
  if (Number(req.params.id) === req.usuario.id_usuario) throw new ErrorNegocio('No puedes darte de baja a ti mismo.');
  await c.q('UPDATE usuario SET activo = 1 - activo WHERE id_usuario = ?', [req.params.id]);
  olvidarVigencia(req.base, Number(req.params.id));
  return { ok: true };
})));
api.get('/roles', USR, r(async () => q(`SELECT r.id_rol, r.nombre, r.descripcion, (SELECT COUNT(*) FROM usuario u WHERE u.id_rol = r.id_rol AND u.activo = 1) AS usuarios FROM rol r ORDER BY r.id_rol`)));
api.get('/roles/:id/permisos', USR, r(async (req) => q(
  `SELECT p.id_permiso, rp.id_rol, p.clave, p.descripcion FROM rol_permiso rp JOIN permiso p ON p.id_permiso = rp.id_permiso WHERE rp.id_rol = ? ORDER BY p.id_permiso`, [req.params.id])));

// =========================================================== Sucursales
const SUC = permiso('nucleo.sucursales');
const CAMPOS_SUC = ['nombre', 'direccion', 'hora_apertura', 'hora_cierre', 'duracion_cita_min'];
api.get('/sucursales', r(async (req) => {
  const w = []; const v = [];
  if (req.query.texto) { w.push('nombre LIKE ?'); v.push(`%${req.query.texto}%`); }
  if (req.query.activa === '1' || req.query.activa === '0') { w.push('activa = ?'); v.push(Number(req.query.activa)); }
  return q(`SELECT * FROM sucursal ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY id_sucursal`, v);
}));
api.post('/sucursales', SUC, r(async (req) => {
  const d = limpiar(req.body, CAMPOS_SUC); req1(d, 'nombre', 'hora_apertura', 'hora_cierre', 'duracion_cita_min');
  return transaccion('Dar de alta sucursal', req.usuario, async (c) => ({
    // Los productos de la sucursal nueva se dan de alta en Inventario · Existencias y alertas (ese módulo es dueño del stock).
    id_sucursal: await c.insertar('sucursal', { nombre: d.nombre, direccion: d.direccion, hora_apertura: d.hora_apertura, hora_cierre: d.hora_cierre, duracion_cita_min: entero(d.duracion_cita_min, 'La duración de la cita') }),
  }));
}));
api.put('/sucursales/:id', SUC, r(async (req) => {
  const d = limpiar(req.body, CAMPOS_SUC); req1(d, 'nombre', 'hora_apertura', 'hora_cierre', 'duracion_cita_min');
  return transaccion('Modificar sucursal', req.usuario, async (c) => {
    await c.q('UPDATE sucursal SET nombre = ?, direccion = ?, hora_apertura = ?, hora_cierre = ?, duracion_cita_min = ? WHERE id_sucursal = ?',
      [d.nombre, d.direccion, d.hora_apertura, d.hora_cierre, entero(d.duracion_cita_min, 'La duración de la cita'), req.params.id]);
    return { ok: true };
  });
}));
api.post('/sucursales/:id/activa', SUC, r(async (req) => transaccion('Dar de baja o reactivar sucursal', req.usuario, async (c) => {
  await c.q('UPDATE sucursal SET activa = 1 - activa WHERE id_sucursal = ?', [req.params.id]);
  return { ok: true };
})));

// =========================================================== Parámetros del sistema
api.get('/parametros', r(async () => q('SELECT p.*, u.nombre_completo AS modifico FROM parametro p LEFT JOIN usuario u ON u.id_usuario = p.id_usuario_modifica ORDER BY p.clave')));
api.put('/parametros/:clave', permiso('nucleo.parametros_del_sistema'), r(async (req) => transaccion('Modificar parámetro', req.usuario, async (c) => {
  const p = await c.uno('SELECT minimo, maximo FROM parametro WHERE clave = ? FOR UPDATE', [req.params.clave]);
  if (!p) throw new ErrorNegocio('Parámetro inexistente.', 404);
  const v = entero(req.body.valor, 'El valor');
  if (v < p.minimo || v > p.maximo) throw new ErrorNegocio(`El valor debe estar entre ${p.minimo} y ${p.maximo}.`);
  await c.q('UPDATE parametro SET valor = ?, id_usuario_modifica = ?, fecha_modificacion = ? WHERE clave = ?', [v, req.usuario.id_usuario, ahora(), req.params.clave]);
  return { ok: true };
})));

// =========================================================== Bitácora de acceso
// (Registro de accesos a pacientes: lo hace el sistema, ver bitacora.js) · Consultar accesos a pacientes
api.get('/bitacora', permiso('nucleo.bitacora_de_acceso'), r(async (req) => {
  const w = []; const v = []; const f = req.query;
  if (f.desde) { w.push('b.fecha_hora >= ?'); v.push(f.desde + ' 00:00:00'); }
  if (f.hasta) { w.push('b.fecha_hora <= ?'); v.push(f.hasta + ' 23:59:59'); }
  if (f.id_usuario) { w.push('b.id_usuario = ?'); v.push(f.id_usuario); }
  if (f.id_paciente) { w.push('b.id_paciente = ?'); v.push(f.id_paciente); }
  if (f.accion) { w.push('b.accion = ?'); v.push(f.accion); }
  return q(`SELECT b.id_bitacora, b.fecha_hora, b.id_usuario, u.nombre_completo AS usuario, b.id_paciente, p.nombre, p.apellido_paterno, b.accion
              FROM bitacora_acceso b JOIN usuario u ON u.id_usuario = b.id_usuario JOIN paciente p ON p.id_paciente = b.id_paciente
             ${w.length ? 'WHERE ' + w.join(' AND ') : ''} ORDER BY b.fecha_hora DESC, b.id_bitacora DESC LIMIT 300`, v);
}));

// Listas para los campos de selección (sucursales activas, nutriólogos, roles): datos del Núcleo que usan todos.
api.get('/listas', r(async () => ({
  sucursales: await q('SELECT id_sucursal, nombre, hora_apertura, hora_cierre, duracion_cita_min FROM sucursal WHERE activa = 1 ORDER BY id_sucursal'),
  nutriologos: await q(`SELECT u.id_usuario, u.nombre_completo, u.id_sucursal FROM usuario u JOIN rol r ON r.id_rol = u.id_rol WHERE r.nombre = 'nutriologo' AND u.activo = 1 ORDER BY u.nombre_completo`),
  usuarios: await q('SELECT id_usuario, nombre_completo FROM usuario ORDER BY nombre_completo'),
  roles: await q('SELECT id_rol, nombre FROM rol ORDER BY id_rol'),
})));

module.exports = { publico, api };
