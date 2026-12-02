// Crea las bases del Sistema CLIDEP en MySQL (servidor o computadora principal).
//   npm run instalar-bd                         crea la base de operación si no existe (pide la cuenta del administrador)
//                                               y vuelve a crear la base de prueba
//   npm run instalar-bd -- --sin-prueba         solo la base de operación
//   npm run instalar-bd -- --solo-prueba        solo vuelve a crear la base de prueba
//   npm run instalar-bd -- --reinstalar-operacion   BORRA la base de operación y la crea vacía (pide confirmación)
//   -y                                          sin preguntas (la cuenta sale de ADMIN_CORREO y ADMIN_CONTRASENA)
require('../servidor/env');
const readline = require('readline');
const crypto = require('crypto');
const { instalar, existeOperacion, nombres } = require('./instalador');
const { opcionesSsl } = require('../servidor/ssl');

const args = process.argv.slice(2);
const si = (x) => args.includes(x);

function preguntar(t, { oculto = false } = {}) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  if (oculto) rl._writeToOutput = (s) => { if (s.includes(t)) rl.output.write(s); else rl.output.write('*'); };
  return new Promise((ok) => rl.question(t, (r) => { rl.close(); if (oculto) process.stdout.write('\n'); ok(r.trim()); }));
}

(async () => {
  const n = nombres();
  const auto = si('-y');
  const operacion = si('--solo-prueba') ? 'no' : si('--reinstalar-operacion') ? 'reinstalar' : 'crear-si-falta';
  if (operacion === 'reinstalar' && !auto) {
    const r = (await preguntar(`\nEsto BORRA todos los datos de la base de operación ${n.operacion.oltp}. Escribe BORRAR para continuar: `));
    if (r !== 'BORRAR') { console.log('Cancelado.'); process.exit(0); }
  }
  // La cuenta del administrador solo se usa si la base de operación se crea ahora.
  let admin = null;
  const pedirAdmin = async () => {
    if (auto) {
      const contrasena = process.env.ADMIN_CONTRASENA || crypto.randomBytes(6).toString('base64url');
      return { nombre: process.env.ADMIN_NOMBRE || 'Administrador', correo: process.env.ADMIN_CORREO || 'admin@clidep.mx', contrasena, debeCambiar: !process.env.ADMIN_CONTRASENA };
    }
    if (!process.stdin.isTTY) throw new Error('No hay terminal para preguntar la cuenta del administrador: usa -y con ADMIN_CORREO y ADMIN_CONTRASENA.');
    console.log('\nCuenta del administrador (rol Dirección) para la base de operación:');
    const nombre = (await preguntar('  Nombre: ')) || 'Administrador';
    const correo = await preguntar('  Correo: ');
    let contrasena = '';
    while (contrasena.length < 8) contrasena = await preguntar('  Contraseña (mínimo 8 caracteres): ', { oculto: true });
    return { nombre, correo, contrasena, debeCambiar: false };
  };
  const conexion = { host: process.env.DB_HOST, port: process.env.DB_PORT, user: process.env.DB_USER, password: process.env.DB_PASSWORD, ...opcionesSsl() };
  // Si la base de la clínica ya existe y no se va a reinstalar, no hace falta la cuenta del administrador.
  const yaExiste = operacion === 'crear-si-falta' && await existeOperacion(conexion);
  if (operacion !== 'no' && !yaExiste) admin = await pedirAdmin();
  console.log('');
  const r = await instalar({ conexion, operacion, prueba: !si('--sin-prueba'), admin });
  if ((r.operacion === 'creada' || r.operacion === 'reinstalada') && admin.debeCambiar) {
    console.log(`\n  Contraseña temporal del administrador: ${admin.contrasena}  (se pide cambiarla al entrar)`);
  }
  console.log('\nListo. Inicia el sistema con:  npm start\n');
})().catch((e) => { console.error('\nError:', e.sqlMessage || e.message, '\n'); process.exit(1); });
