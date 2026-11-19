const { ErrorNegocio, conBase } = require('./bd');

// Envuelve un manejador async para que sus errores lleguen al manejador central.
// Corre dentro de la base de la petición (operación o prueba).
const r = (fn) => (req, res, next) => conBase(req.base, () => Promise.resolve(fn(req, res, next))).then((v) => { if (v !== undefined && !res.headersSent) res.json(v); }).catch(next);

// Validaciones de entrada.
function req1(obj, ...campos) {
  for (const c of campos) {
    if (obj[c] === undefined || obj[c] === null || String(obj[c]).trim() === '') throw new ErrorNegocio(`Falta el dato: ${c.replace(/_/g, ' ')}.`);
  }
}
function entero(v, nombre, { min = -Infinity } = {}) {
  const n = Number(v);
  if (!Number.isInteger(n) || n < min) throw new ErrorNegocio(`${nombre} debe ser un número entero${min > -Infinity ? ' mayor o igual a ' + min : ''}.`);
  return n;
}
const vacioANull = (v) => (v === undefined || v === null || String(v).trim() === '' ? null : typeof v === 'string' ? v.trim() : v);
function limpiar(obj, campos) { const o = {}; for (const c of campos) if (c in obj) o[c] = vacioANull(obj[c]); return o; }

// Sucursal efectiva: el nutriólogo y la recepcionista trabajan en la suya; coordinadora y dirección eligen.
function sucursalDe(req, pedida) {
  const u = req.usuario;
  if ((u.rol === 'nutriologo' || u.rol === 'recepcionista') && u.id_sucursal) return u.id_sucursal;
  return pedida ? Number(pedida) : null;
}

module.exports = { r, req1, entero, vacioANull, limpiar, sucursalDe };
