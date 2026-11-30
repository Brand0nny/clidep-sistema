// Se carga antes que el resto de la App de demostración (antes que api.js):
// marca la App como demostración y le da una dirección de servidor fija, así no pide la del servidor de la clínica.
window.__CLIDEP_DEMO__ = true;
try { localStorage.setItem('clidep_servidor', 'http://demo.clidep'); } catch (_) { /* sin almacenamiento */ }
