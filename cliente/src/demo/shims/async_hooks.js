// Sustituto de AsyncLocalStorage para la demostración: solo existe una base (la de prueba), así que la base
// de cada petición es siempre la misma y no hace falta seguirla entre llamadas asíncronas.
class AsyncLocalStorage {
  run(store, fn, ...args) { return fn(...args); }
  getStore() { return { base: 'prueba' }; }
}
module.exports = { AsyncLocalStorage };
