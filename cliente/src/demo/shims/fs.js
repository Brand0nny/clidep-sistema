// Sustituto de «fs» para la demostración. Hay dos tipos de archivos:
//   · los .sql de bd/ y las fotos de ejemplo de recursos/ejemplo, que viajan dentro de la App (los usa el instalador
//     de la base de prueba, el mismo del sistema);
//   · las fotos que se «suben» en la demostración (evidencia y conteo), que se guardan en el celular (estado.fotos).
// Todo lo demás (archivo .env, clave de sesiones) no existe: se comporta como un archivo que falta.
const estado = require('../estado');

const DENTRO = {
  'CLIDEP_MySQL.sql': require('../../../../bd/CLIDEP_MySQL.sql'),
  'CLIDEP_carga_inicial.sql': require('../../../../bd/CLIDEP_carga_inicial.sql'),
  'CLIDEP_datos_prueba.sql': require('../../../../bd/CLIDEP_datos_prueba.sql'),
  'CLIDEP_DW.sql': require('../../../../bd/CLIDEP_DW.sql'),
};
const EJEMPLOS = {
  'conteo.jpg': require('../../../../recursos/ejemplo/conteo.jpg'),
  'entrega.jpg': require('../../../../recursos/ejemplo/entrega.jpg'),
};
const nombre = (p) => String(p).split('/').filter(Boolean).pop();
// Ruta dentro de la carpeta de fotos (process.env.DIR_FOTOS = /fotos): «/fotos/ejemplo/conteo.jpg» → «ejemplo/conteo.jpg»
const enFotos = (p) => { const s = String(p).replace(/\\/g, '/'); const i = s.indexOf('/fotos/'); return i >= 0 ? s.slice(i + 7) : null; };
const tipoDe = (n) => (/\.png$/i.test(n) ? 'image/png' : /\.webp$/i.test(n) ? 'image/webp' : 'image/jpeg');
const comoBytes = (d) => (d instanceof Uint8Array ? d : d instanceof ArrayBuffer ? new Uint8Array(d) : typeof d === 'string' ? new TextEncoder().encode(d) : new Uint8Array(d));
const falta = (p) => { const e = new Error(`ENOENT: no such file or directory, open '${p}'`); e.code = 'ENOENT'; return e; };

function guardarFoto(ruta, datos) {
  const f = { tipo: tipoDe(ruta), datos: comoBytes(datos) };
  estado.fotos.set(ruta, f);
  if (estado.alEscribirFoto) estado.alEscribirFoto(ruta, f);
}

module.exports = {
  readFileSync(p, cod) {
    const n = nombre(p);
    if (DENTRO[n] !== undefined) return cod ? DENTRO[n] : new TextEncoder().encode(DENTRO[n]);
    const r = enFotos(p);
    if (r && estado.fotos.has(r)) return estado.fotos.get(r).datos;
    throw falta(p);
  },
  existsSync(p) { const r = enFotos(p); return DENTRO[nombre(p)] !== undefined || (!!r && estado.fotos.has(r)); },
  mkdirSync() {},
  writeFileSync(p, datos) { const r = enFotos(p); if (r) guardarFoto(r, datos); },
  copyFileSync(de, a) {
    const r = enFotos(a);
    const n = nombre(de);
    if (r && EJEMPLOS[n]) guardarFoto(r, EJEMPLOS[n]);
  },
  readdirSync() { return []; },
  statSync(p) { if (!module.exports.existsSync(p)) throw falta(p); return { isDirectory: () => false, size: 0 }; },
  unlinkSync() {},
  rmSync() {},
};
