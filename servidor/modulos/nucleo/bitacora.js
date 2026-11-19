// Núcleo común · Bitácora de acceso · «Registro de accesos a pacientes» (lo hace el sistema).
// Nutriólogos lo pide cada vez que consulta o edita un expediente, dentro de su misma transacción.
const { ahora } = require('../../bd');

function registrarAcceso(c, usuario, id_paciente, accion) {
  return c.insertar('bitacora_acceso', { id_usuario: usuario.id_usuario, id_paciente, accion, fecha_hora: ahora() });
}

module.exports = { registrarAcceso };
