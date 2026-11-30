// Sustituto de «jsonwebtoken» para la demostración: la sesión vive solo dentro del celular (no viaja por red),
// así que basta con un token legible. Nunca se usa en el sistema real.
const b64 = (s) => btoa(unescape(encodeURIComponent(s)));
const deB64 = (s) => decodeURIComponent(escape(atob(s)));
module.exports = {
  sign(datos) { return 'demo.' + b64(JSON.stringify({ ...datos, iat: Math.floor(Date.now() / 1000) })); },
  verify(t) {
    if (typeof t !== 'string' || !t.startsWith('demo.')) throw new Error('token inválido');
    return JSON.parse(deB64(t.slice(5)));
  },
};
