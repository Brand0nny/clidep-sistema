// Inicio de sesión (núcleo común): contraseña cifrada con bcrypt y token JWT con el rol y la sucursal.
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const { q, uno, ErrorNegocio, baseActual, conBase } = require('./bd');

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Clave con la que se firman las sesiones. El .exe la genera al configurar; en un servidor sin JWT_SECRETO
// (por ejemplo, en la nube) se crea una al azar la primera vez y se guarda en datos/, para que no sea adivinable
// y las sesiones sobrevivan a un reinicio.
function claveSecreta() {
  const dada = process.env.JWT_SECRETO || '';
  if (dada.length >= 32 && !/cambia|clidep-local/i.test(dada)) return dada;
  if (dada) console.warn('  JWT_SECRETO es muy corta o es la del ejemplo: se usará una clave generada al azar.');
  const archivo = path.join(process.env.DIR_DATOS || path.join(__dirname, '..', 'datos'), 'clave-sesiones.txt');
  try { const k = fs.readFileSync(archivo, 'utf8').trim(); if (k.length >= 32) return k; } catch (_) { /* se crea abajo */ }
  const k = crypto.randomBytes(32).toString('hex');
  try { fs.mkdirSync(path.dirname(archivo), { recursive: true }); fs.writeFileSync(archivo, k, { mode: 0o600 }); }
  catch (e) { console.warn('  No se pudo guardar la clave de sesiones; las sesiones terminarán al reiniciar el servidor.'); }
  return k;
}
const SECRETO = claveSecreta();
// Duración de la sesión: en el escritorio, un turno largo; en la App, 30 días (la nutrióloga la usa el lunes y
// el sábado, y lo capturado sin señal no debe esperar a que alguien vuelva a escribir su contraseña).
const DURACION = { escritorio: '14h', movil: '30d' };

async function permisosDe(id_rol) {
  const r = await q('SELECT p.clave FROM rol_permiso rp JOIN permiso p ON p.id_permiso = rp.id_permiso WHERE rp.id_rol = ?', [id_rol]);
  return r.map((x) => x.clave);
}

async function iniciarSesion(correo, contrasena, dispositivo) {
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
  const token = jwt.sign(datos, SECRETO, { expiresIn: DURACION[dispositivo] || DURACION.escritorio });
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
  // Una cuenta dada de baja, o a la que le cambiaron el rol o la sucursal, deja de valer en ese momento
  // (aunque su token no haya vencido). Se revisa en la base, con una memoria de 30 segundos.
  vigente(req).then((ok) => (ok ? next() : res.status(401).json({ error: 'Tu cuenta cambió o se desactivó. Vuelve a iniciar sesión.' })), next);
}
const vigentes = new Map();
function vigente(req) {
  const u = req.usuario;
  const k = `${req.base}/${u.id_usuario}`;
  const m = vigentes.get(k);
  if (m && Date.now() - m.t < 30000) return Promise.resolve(m.ok(u));
  return conBase(req.base, () => uno('SELECT u.activo, u.id_sucursal, r.nombre AS rol FROM usuario u JOIN rol r ON r.id_rol = u.id_rol WHERE u.id_usuario = ?', [u.id_usuario]))
    .then((x) => {
      const ok = (t) => !!x && !!x.activo && x.rol === t.rol && (x.id_sucursal || null) === (t.id_sucursal || null);
      vigentes.set(k, { t: Date.now(), ok });
      return ok(u);
    });
}
const olvidarVigencia = (base, id_usuario) => vigentes.delete(`${base}/${id_usuario}`);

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

module.exports = { iniciarSesion, autenticado, permiso, soloRol, hash, bcrypt, permisosDe, olvidarVigencia };
