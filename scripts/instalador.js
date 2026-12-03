// Instalador de las bases del Sistema CLIDEP (lo usan «npm run instalar-bd» y la configuración inicial del .exe).
//
//   Base de OPERACIÓN  (clidep + clidep_dw)               → la que usa la clínica. Se crea solo si no existe:
//     modelo físico + carga inicial (roles, permisos, sucursales, catálogo y parámetros) + la cuenta del administrador.
//     Nunca se borra salvo que se pida expresamente (reinstalar).
//   Base de PRUEBA     (clidep_prueba + clidep_prueba_dw)  → datos ficticios para practicar y hacer demostraciones.
//     Se vuelve a crear cada vez: modelo físico + carga inicial + datos de prueba + citas de hoy y de mañana.
const fs = require('fs');
const path = require('path');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');

const SQL = (f) => fs.readFileSync(path.join(__dirname, '..', 'bd', f), 'utf8');
const CONTRASENA_PRUEBA = process.env.CONTRASENA_DEMO || 'clidep123';
const pad = (n) => String(n).padStart(2, '0');
const fecha = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

function nombres() {
  return {
    operacion: { oltp: process.env.DB_NAME || 'clidep', dw: process.env.DW_NAME || 'clidep_dw' },
    prueba: { oltp: process.env.DB_NAME_PRUEBA || 'clidep_prueba', dw: process.env.DW_NAME_PRUEBA || 'clidep_prueba_dw' },
  };
}
// Los archivos .sql crean «clidep» y «clidep_dw»; aquí se cambian por los nombres de la base que se instala.
function renombrar(sql, n) {
  return sql.replace(/^(\s*(?:DROP DATABASE IF EXISTS|CREATE DATABASE|USE)\s+)(clidep_dw|clidep)\b/gim, (_, a, b) => a + (b === 'clidep_dw' ? n.dw : n.oltp));
}

async function conectar(c) {
  return mysql.createConnection({ host: c.host || 'localhost', port: Number(c.port || 3306), user: c.user || 'root', password: c.password || '', multipleStatements: true, dateStrings: true, connectTimeout: 60000, ...(c.ssl ? { ssl: c.ssl } : {}) });
}

async function existe(c, n) {
  try { await c.query(`USE ${n.oltp}`); const [[r]] = await c.query('SELECT COUNT(*) AS n FROM usuario'); return Number(r.n) >= 0; }
  catch (_) { return false; }
}

async function crearEsquema(c, n, archivos, log) {
  for (const [f, t] of archivos) { log(`  · ${t}…`); await c.query(renombrar(SQL(f), n)); }
}

async function instalarOperacion(c, n, admin, log) {
  await crearEsquema(c, n, [['CLIDEP_MySQL.sql', 'Modelo físico'], ['CLIDEP_carga_inicial.sql', 'Carga inicial: roles, permisos, sucursales, catálogo y parámetros'], ['CLIDEP_DW.sql', 'Esquema de reportes']], log);
  await c.query(`USE ${n.oltp}`);
  const h = await bcrypt.hash(admin.contrasena, 10);
  await c.query(`INSERT INTO usuario (id_rol, nombre_completo, correo, contrasena_hash, debe_cambiar_contrasena) SELECT id_rol, ?, ?, ?, ? FROM rol WHERE nombre = 'direccion'`,
    [admin.nombre || 'Administrador', String(admin.correo).trim().toLowerCase(), h, admin.debeCambiar ? 1 : 0]);
  log(`  · Cuenta del administrador: ${admin.correo}`);
}

async function instalarPrueba(c, n, log) {
  await crearEsquema(c, n, [['CLIDEP_MySQL.sql', 'Modelo físico'], ['CLIDEP_carga_inicial.sql', 'Carga inicial'], ['CLIDEP_datos_prueba.sql', 'Datos de prueba: sucursales, usuarios, pacientes, citas y movimientos'], ['CLIDEP_DW.sql', 'Esquema de reportes']], log);
  await c.query(`USE ${n.oltp}`);
  const h = await bcrypt.hash(CONTRASENA_PRUEBA, 10);
  await c.query('UPDATE usuario SET contrasena_hash = ?, debe_cambiar_contrasena = 0', [h]);
  log(`  · Contraseña de todas las cuentas de prueba: ${CONTRASENA_PRUEBA}`);
  // Las fotos de los datos de prueba apuntan a dos imágenes de ejemplo que se copian a la carpeta de fotos.
  const dirFotos = process.env.DIR_FOTOS || path.join(__dirname, '..', 'datos', 'fotos');
  fs.mkdirSync(path.join(dirFotos, 'ejemplo'), { recursive: true });
  for (const f of ['conteo.jpg', 'entrega.jpg']) fs.copyFileSync(path.join(__dirname, '..', 'recursos', 'ejemplo', f), path.join(dirFotos, 'ejemplo', f));
  await c.query(`UPDATE foto_conteo SET url_archivo = '/fotos/ejemplo/conteo.jpg' WHERE url_archivo LIKE 'https://fotos.clidep.mx/%'`);
  await c.query(`UPDATE evidencia_fotografica SET url_archivo = '/fotos/ejemplo/entrega.jpg' WHERE url_archivo LIKE 'https://fotos.clidep.mx/%'`);
  // Citas de hoy y de mañana para practicar: pacientes en tratamiento de cada nutriólogo.
  const [nutris] = await c.query(`SELECT u.id_usuario, u.id_sucursal FROM usuario u JOIN rol r ON r.id_rol = u.id_rol WHERE r.nombre = 'nutriologo' AND u.activo = 1`);
  const hoy = new Date(); const manana = new Date(); manana.setDate(manana.getDate() + 1);
  let total = 0;
  for (const nu of nutris) {
    const [pacs] = await c.query(`SELECT DISTINCT p.id_paciente, p.nombre FROM paciente p JOIN protocolo pr ON pr.id_paciente = p.id_paciente AND pr.estado = 'activo'
                                   JOIN cita ci ON ci.id_paciente = p.id_paciente AND ci.id_usuario = ? WHERE p.activo = 1 LIMIT 8`, [nu.id_usuario]);
    const [suc] = await c.query('SELECT nombre FROM sucursal WHERE id_sucursal = ?', [nu.id_sucursal]);
    const plan = [[hoy, '10:00', 'confirmada'], [hoy, '11:30', 'confirmada'], [hoy, '13:00', 'pendiente'], [hoy, '16:00', 'pendiente'], [hoy, '17:30', 'pendiente'], [manana, '10:30', 'pendiente'], [manana, '12:00', 'confirmada'], [manana, '16:30', 'pendiente']];
    for (let i = 0; i < Math.min(plan.length, pacs.length); i++) {
      const [d, hora, estado] = plan[i]; const f = fecha(d); const p = pacs[i];
      const [ocupada] = await c.query(`SELECT 1 FROM cita WHERE id_usuario = ? AND fecha = ? AND hora = ? AND estado IN ('pendiente','confirmada')`, [nu.id_usuario, f, hora + ':00']);
      if (ocupada.length) continue;
      const [r] = await c.query('INSERT INTO cita (id_paciente, id_sucursal, id_usuario, fecha, hora, estado) VALUES (?, ?, ?, ?, ?, ?)', [p.id_paciente, nu.id_sucursal, nu.id_usuario, f, hora + ':00', estado]);
      await c.query('INSERT INTO recordatorio (id_cita, mensaje, estado, fecha_envio) VALUES (?, ?, ?, ?)', [r.insertId, `Hola ${p.nombre}, te recordamos tu cita en CLIDEP ${suc[0].nombre} el ${f.slice(8)}/${f.slice(5, 7)}/${f.slice(0, 4)} a las ${hora}.`, estado === 'confirmada' ? 'enviado' : 'pendiente', estado === 'confirmada' ? `${fecha(hoy)} 09:00:00` : null]);
      total++;
    }
  }
  // Un paciente nuevo por nutriólogo con cita hoy a las 12:30: sirve para practicar la primera consulta guiada
  // (mediciones, expediente y protocolo). Se registró hoy y no tiene consultas, alergias, padecimientos ni protocolo.
  const NUEVOS = [['Valeria', 'Montemayor', 'Garza', '1990-05-14', 'F'], ['Jorge', 'Cavazos', 'Leal', '1984-11-02', 'M'], ['Karla', 'Villarreal', 'Ríos', '1995-03-27', 'F'], ['Mónica', 'Treviño', 'Sada', '1988-08-09', 'F']];
  let nuevos = 0;
  for (const [i, nu] of nutris.entries()) {
    const x = NUEVOS[i % NUEVOS.length]; const f = fecha(hoy);
    const [ocupada] = await c.query(`SELECT 1 FROM cita WHERE id_usuario = ? AND fecha = ? AND hora = '12:30:00' AND estado IN ('pendiente','confirmada')`, [nu.id_usuario, f]);
    if (ocupada.length) continue;
    const [pa] = await c.query(`INSERT INTO paciente (nombre, apellido_paterno, apellido_materno, fecha_nacimiento, sexo, telefono, canal_captacion, fecha_registro)
                                VALUES (?, ?, ?, ?, ?, ?, 'Recomendación', ?)`, [...x, `81 5${String(100 + i).padStart(3, '0')} 4${String(200 + i).padStart(3, '0')}`, f]);
    await c.query('UPDATE paciente SET folio = ? WHERE id_paciente = ?', ['CLD-' + String(pa.insertId).padStart(5, '0'), pa.insertId]);
    const [r] = await c.query(`INSERT INTO cita (id_paciente, id_sucursal, id_usuario, fecha, hora, estado) VALUES (?, ?, ?, ?, '12:30:00', 'confirmada')`, [pa.insertId, nu.id_sucursal, nu.id_usuario, f]);
    await c.query(`INSERT INTO recordatorio (id_cita, mensaje, estado, fecha_envio) VALUES (?, ?, 'enviado', ?)`, [r.insertId, `Hola ${x[0]}, te esperamos hoy a las 12:30 para tu primera consulta en CLIDEP.`, `${f} 09:00:00`]);
    nuevos++;
  }
  log(`  · Citas de prueba para hoy y mañana: ${total}, más ${nuevos} de pacientes nuevos (primera consulta, hoy 12:30)`);
}

/**
 * opciones:
 *   conexion   { host, port, user, password }
 *   operacion  'crear-si-falta' (por omisión) | 'reinstalar' | 'no'
 *   prueba     true (por omisión) | false
 *   admin      { nombre, correo, contrasena, debeCambiar }  (solo si se crea la base de operación)
 *   log        función para mostrar el avance
 */
async function instalar({ conexion = {}, operacion = 'crear-si-falta', prueba = true, admin = null, log = console.log } = {}) {
  const n = nombres();
  const c = await conectar(conexion);
  const res = { operacion: 'omitida', prueba: false };
  try {
    const [[v]] = await c.query('SELECT VERSION() AS v');
    log(`Conectado a MySQL ${v.v}`);
    if (operacion !== 'no') {
      const ya = await existe(c, n.operacion);
      if (ya && operacion !== 'reinstalar') { res.operacion = 'existente'; log(`Base de operación (${n.operacion.oltp}): ya existe, se conserva tal cual.`); }
      else {
        if (!admin || !admin.correo || !admin.contrasena) throw new Error('Falta la cuenta del administrador (correo y contraseña).');
        log(`Base de operación (${n.operacion.oltp})${ya ? ': se reinstala (se borran sus datos)' : ''}`);
        await instalarOperacion(c, n.operacion, admin, log);
        res.operacion = ya ? 'reinstalada' : 'creada';
      }
    }
    if (prueba) {
      log(`Base de prueba (${n.prueba.oltp})`);
      await instalarPrueba(c, n.prueba, log);
      res.prueba = true;
    }
  } finally { await c.end(); }
  return res;
}

// ¿Ya existe la base de operación? (para no pedir la cuenta del administrador si no se va a crear)
async function existeOperacion(conexion) {
  const c = await conectar(conexion);
  try { return await existe(c, nombres().operacion); } finally { await c.end(); }
}

// Prueba la conexión (para la configuración inicial del .exe).
async function probarConexion(conexion) {
  const c = await conectar(conexion);
  try { const [[v]] = await c.query('SELECT VERSION() AS v'); const n = nombres(); return { version: v.v, operacion: await existe(c, n.operacion), prueba: await existe(c, n.prueba) }; }
  finally { await c.end(); }
}

module.exports = { instalar, probarConexion, existeOperacion, nombres, CONTRASENA_PRUEBA };
