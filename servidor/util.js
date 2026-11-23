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

// Folio del paciente (y de su expediente): CLD- más el número de registro con cinco cifras.
const folioDe = (id) => 'CLD-' + String(id).padStart(5, '0');
// Búsqueda de pacientes: por folio (CLD-00045, cld45 o solo 45), por nombre completo en cualquier orden
// (cada palabra debe aparecer en el nombre o en los apellidos) o por teléfono.
function filtroPaciente(texto) {
  const t = String(texto || '').trim();
  if (!t) return { w: '1 = 1', v: [], orden: '' };
  const conPrefijo = t.match(/^cld[\s-]*0*(\d{1,7})$/i);
  if (conPrefijo) return { w: 'p.folio = ?', v: [folioDe(Number(conPrefijo[1]))], orden: '' };
  const digitos = t.replace(/[\s()+-]/g, '');
  if (/^\d+$/.test(digitos)) {
    const tel = "REPLACE(REPLACE(p.telefono, ' ', ''), '-', '') LIKE ?";
    // Hasta 5 cifras es un folio (45 → CLD-00045); con más, parte de un teléfono.
    if (digitos.length <= 5) return { w: 'p.folio = ?', v: [folioDe(Number(digitos))], orden: '' };
    return { w: tel, v: [`%${digitos}%`], orden: '' };
  }
  // Sin importar acentos ni mayúsculas: cada vocal (y la n/ñ) vale por cualquier letra en esa posición,
  // así «lucia» encuentra a Lucía y «nunez» a Núñez sin depender de la configuración de la base.
  const comodin = (x) => x.replace(/[%_\\]/g, '').replace(/[aáàäâeéèëêiíìïîoóòöôuúùüûnñ]/gi, '_');
  const palabras = t.split(/\s+/).map(comodin).filter((x) => x.replace(/_/g, '').length).slice(0, 6);
  if (!palabras.length) return { w: '1 = 1', v: [], orden: '' };
  return {
    w: palabras.map(() => '(p.nombre LIKE ? OR p.apellido_paterno LIKE ? OR p.apellido_materno LIKE ?)').join(' AND '),
    v: palabras.flatMap((x) => [`%${x}%`, `%${x}%`, `%${x}%`]), orden: '',
  };
}

module.exports = { r, req1, entero, vacioANull, limpiar, sucursalDe, folioDe, filtroPaciente };
