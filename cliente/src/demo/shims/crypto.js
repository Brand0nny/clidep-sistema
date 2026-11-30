// Sustituto mínimo de «crypto» para la demostración (usa el generador del navegador).
const web = globalThis.crypto;
function randomBytes(n) {
  const b = new Uint8Array(n); web.getRandomValues(b);
  b.toString = (fmt) => (fmt === 'hex' ? Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('') : String.fromCharCode(...b));
  return b;
}
const randomUUID = () => (web.randomUUID ? web.randomUUID() : 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => { const r = (Math.random() * 16) | 0; return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16); }));
module.exports = { randomBytes, randomUUID };
