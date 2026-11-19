// Inicio de sesión (núcleo común): contraseña cifrada con bcrypt y token JWT con el rol y la sucursal.
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { q, uno, ErrorNegocio, baseActual, conBase } = require('./bd');

const SECRETO = process.env.JWT_SECRETO || 'clidep-local-cambiar';

async function permisosDe(id_rol) {
  const r = await q('SELECT p.clave FROM rol_permiso rp JOIN permiso p ON p.id_permiso = rp.id_permiso WHERE rp.id_rol = ?', [id_rol]);
  return r.map((x) => x.clave);
}

async function iniciarSesion(correo, contrasena) {
  const u = await uno(
    `SELECT u.id_usuario, u.nombre_completo, u.correo, u.contrasena_hash, u.activo, u.id_sucursal,
            u.debe_cambiar_contrasena, r.id_rol, r.nombre AS rol, s.nombre AS sucursal
       FROM usuario u JOIN rol r ON r.id_rol = u.id_rol LEFT JOIN sucursal s ON s.id_sucursal = u.id_sucursal
      WHERE u.correo = ?`, [String(correo || '').trim().toLowerCase()]);
  if (!u || !u.activo) throw new ErrorNegocio('Correo o contraseña incorrectos.', 401);
  const ok = await bcrypt.compare(String(contrasena || ''), u.contrasena_hash).catch(() => false);
  if (!ok) throw new ErrorNegocio('Correo o contraseña incorrectos.', 401);
  const permisos = await permisosDe(u.id_rol);
  const datos = { id_usuario: u.id_usuario, nombre: u.nombre_completo, rol: u.rol, id_sucursal: u.id_sucursal, sucursal: u.sucursal, base: baseActual() };
  const token = jwt.sign(datos, SECRETO, { expiresIn: '10h' });
  return { token, usuario: { ...datos, correo: u.correo, permisos, debe_cambiar_contrasena: !!u.debe_cambiar_contrasena } };
}

// Middleware: exige un token válido.
function autenticado(req, res, next) {
  const h = req.headers.authorization || '';
  const t = h.startsWith('Bearer ') ? h.slice(7) : (req.query && req.query.token);
  try { req.usuario = jwt.verify(t, SECRETO); }
  catch (_) { return res.status(401).json({ error: 'Tu sesión terminó. Vuelve a iniciar sesión.' }); }
  // El token solo vale en la base con la que se inició sesión.
  if ((req.usuario.base || 'operacion') !== req.base) return res.status(401).json({ error: 'Tu sesión terminó. Vuelve a iniciar sesión.' });
  // Dirección consulta todo, pero no captura (solo consulta), salvo su contraseña y sus avisos.
  if (req.usuario.rol === 'direccion' && req.method !== 'GET' && !/^\/(nucleo\/(sesion|avisos|usuarios|sucursales|parametros)|inventario\/dashboard\/etl|demo)/.test(req.path)) {
    return res.status(403).json({ error: 'Dirección solo consulta esta información.' });
  }
  next();
}

// Middleware: exige uno de los permisos (claves de submódulo de rol_permiso).
const cache = new Map();
function permiso(...claves) {
  return (req, res, next) => conBase(req.base, async () => {
    try {
      const k = req.base + '/' + req.usuario.rol;
      if (!cache.has(k)) {
        const r = await uno('SELECT id_rol FROM rol WHERE nombre = ?', [req.usuario.rol]);
        cache.set(k, new Set(await permisosDe(r.id_rol)));
      }
      if (claves.some((c) => cache.get(k).has(c))) return next();
      res.status(403).json({ error: 'Tu rol no tiene acceso a esta opción.' });
    } catch (e) { next(e); }
  });
}
const soloRol = (...roles) => (req, res, next) => roles.includes(req.usuario.rol) ? next() : res.status(403).json({ error: 'Tu rol no tiene acceso a esta opción.' });

async function hash(contrasena) { return bcrypt.hash(contrasena, 10); }

module.exports = { iniciarSesion, autenticado, permiso, soloRol, hash, bcrypt, permisosDe };
