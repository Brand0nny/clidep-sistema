// Conexión cifrada (TLS) a MySQL, para una base administrada en la nube (DigitalOcean, AWS RDS, Azure…), que la exige.
//   DB_SSL=1                    cifra la conexión
//   DB_SSL_CA=ruta/ca.pem       certificado del proveedor (lo descargas de su panel); con él se comprueba que el servidor
//                               es quien dice ser. Sin él se usan los certificados de confianza del sistema.
//   DB_SSL_VERIFICAR=0          cifra pero no comprueba el certificado (solo para pruebas; no en la clínica)
// Con MySQL en el mismo servidor que el sistema no hace falta: la conexión no sale a internet.
const fs = require('fs');
const path = require('path');

function opcionesSsl(env = process.env) {
  if (!/^(1|si|sí|true)$/i.test(String(env.DB_SSL || '').trim())) return {};
  const ssl = { minVersion: 'TLSv1.2', rejectUnauthorized: String(env.DB_SSL_VERIFICAR || '1').trim() !== '0' };
  if (env.DB_SSL_CA) {
    const ruta = path.resolve(env.DB_SSL_CA);
    if (!fs.existsSync(ruta)) throw new Error(`DB_SSL_CA: no existe el certificado ${ruta}`);
    ssl.ca = fs.readFileSync(ruta, 'utf8');
  }
  return { ssl };
}
module.exports = { opcionesSsl };
