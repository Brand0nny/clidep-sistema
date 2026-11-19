// Monitor transaccional: registra cada transacción (operación, usuario, sentencias, duración y resultado).
// Sirve para mostrar, en la base de prueba, que cada operación termina en COMMIT o en ROLLBACK completo.
// Solo guarda las transacciones de la base de prueba; la falla simulada nunca toca la base de operación.
const MAX = 200;
const lista = [];
let sec = 0;
let fallaPendiente = false;
const totales = { COMMIT: 0, ROLLBACK: 0 };

const enPrueba = () => require('./bd').esPrueba();
function iniciar(operacion, usuario, intento) {
  return { prueba: enPrueba(), id: ++sec, operacion, usuario: usuario ? usuario.nombre : 'sistema', intento, sentencias: 0, inicio: Date.now() };
}
function terminar(reg, resultado, error) {
  reg.resultado = resultado;
  reg.ms = Date.now() - reg.inicio;
  reg.hora = new Date().toTimeString().slice(0, 8);
  if (error) reg.error = error;
  if (!reg.prueba) return;
  totales[resultado]++;
  lista.unshift(reg);
  if (lista.length > MAX) lista.pop();
}
function puntoDeFalla(reg) {
  if (fallaPendiente && reg.prueba && !reg.operacion.startsWith('ETL')) {   // el ETL programado no consume la falla simulada
    fallaPendiente = false;
    const e = new Error(`Falla simulada después de ${reg.sentencias} sentencias, antes del COMMIT`);
    e.negocio = true; e.estado = 500; e.simulada = true;
    throw e;
  }
}
function simularFalla(activar) { fallaPendiente = !!activar; return fallaPendiente; }
function estado() { return { totales, fallaPendiente, transacciones: lista.slice(0, 60) }; }

module.exports = { iniciar, terminar, puntoDeFalla, simularFalla, estado };
