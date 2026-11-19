// Direcciones IPv4 de esta computadora en la red local (para conectar la App móvil y otras computadoras).
const os = require('os');
function direcciones() {
  return Object.values(os.networkInterfaces()).flat().filter((i) => i && i.family === 'IPv4' && !i.internal).map((i) => i.address);
}
module.exports = { direcciones };
