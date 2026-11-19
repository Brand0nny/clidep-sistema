// Núcleo común · Notificaciones · «Avisos a la coordinadora» y «Avisos al nutriólogo».
// Submenús que hace el sistema: los demás módulos no escriben en la tabla aviso, piden el aviso aquí,
// dentro de su propia transacción (c), para que el aviso y la operación se guarden juntos o ninguno.

// Avisos a la coordinadora: recepción por validar (3.0), merma por aprobar (4.0), conteo y solicitud por revisar (5.0).
async function aCoordinadora(c, { motivo, mensaje, proceso, fecha_hora }) {
  const cs = await c.q(`SELECT u.id_usuario FROM usuario u JOIN rol r ON r.id_rol = u.id_rol WHERE r.nombre = 'coordinadora' AND u.activo = 1`);
  for (const u of cs) await c.insertar('aviso', { id_usuario: u.id_usuario, motivo, mensaje, proceso, fecha_hora });
  return cs.length;
}

// Avisos al nutriólogo: stock bajo o crítico en su sucursal (4.0) o un conteo o una recepción devueltos.
async function aNutriologosDeSucursal(c, id_sucursal, { motivo, mensaje, proceso, fecha_hora }) {
  const ns = await c.q(`SELECT u.id_usuario FROM usuario u JOIN rol r ON r.id_rol = u.id_rol
                         WHERE r.nombre = 'nutriologo' AND u.activo = 1 AND u.id_sucursal = ?`, [id_sucursal]);
  for (const u of ns) await c.insertar('aviso', { id_usuario: u.id_usuario, motivo, mensaje, proceso, fecha_hora });
  return ns.length;
}
async function aUsuario(c, id_usuario, { motivo, mensaje, proceso, fecha_hora }) {
  return c.insertar('aviso', { id_usuario, motivo, mensaje, proceso, fecha_hora });
}

module.exports = { aCoordinadora, aNutriologosDeSucursal, aUsuario };
