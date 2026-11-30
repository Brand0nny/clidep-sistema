// Servidor de la demostración: el MISMO servidor del sistema (servidor/), con sus rutas, permisos y reglas,
// corriendo dentro de la App sobre SQLite. Se arma igual que servidor/index.js, pero sin red:
// la App le pasa cada petición a «atender» en lugar de mandarla por internet.
require('./shims/proceso');            // entorno (lo que en el sistema real viene de .env) antes que el servidor
const express = require('express');    // → shims/express.js
const mysql = require('mysql2/promise');   // → shims/mysql2.js
const estado = require('./estado');
const { autenticado } = require('../../../servidor/auth');
const nucleo = require('../../../servidor/modulos/nucleo');
const recepcion = require('../../../servidor/modulos/recepcion');
const nutriologos = require('../../../servidor/modulos/nutriologos');
const inventario = require('../../../servidor/modulos/inventario');
const appMovil = require('../../../servidor/modulos/app_movil');
const demo = require('../../../servidor/demo');
const { conBase } = require('../../../servidor/bd');
const { actualizarEsquema } = require('../../../servidor/actualizar-esquema');
const { instalar } = require('../../../scripts/instalador');

const BASE = 'clidep_prueba';
const BASES = [BASE, 'clidep_prueba_dw'];

const app = express();
// Solo existe la base de prueba: toda petición trabaja en ella.
app.use('/api', (req, res, next) => { req.base = 'prueba'; conBase('prueba', next); });
app.get('/api/servidor', (req, res) => res.json({ sistema: 'CLIDEP', prueba: true, demo: true, direcciones: [] }));
app.use('/api/nucleo', nucleo.publico);
app.use('/api', autenticado);
app.use('/api/nucleo', nucleo.api);
app.use('/api/recepcion', recepcion.api);
app.use('/api/nutriologos', nutriologos.api);
app.use('/api/inventario', inventario.api);
app.use('/api/app', appMovil.api);
app.use('/api/demo', demo.api);
app.use('/api', (req, res) => res.status(404).json({ error: 'Ruta no encontrada.' }));
// Mismo manejador de errores que el servidor real.
app.use((err, req, res, next) => {   // eslint-disable-line no-unused-vars
  if (err.negocio) return res.status(err.estado || 400).json({ error: err.message, simulada: !!err.simulada });
  console.error(err);
  res.status(500).json({ error: 'Ocurrió un error inesperado. Intenta de nuevo.' });
});

// ¿Ya hay una base de demostración cargada en el motor?
async function hayBase() {
  try { const [r] = await mysql.createPool({ database: BASE }).query('SELECT COUNT(*) AS n FROM usuario'); return Number(r[0].n) > 0; }
  catch (_) { return false; }
}
// Crea la base de demostración con el instalador del sistema: modelo físico, carga inicial, datos de prueba
// y citas de hoy y de mañana (las mismas cuentas de la base de prueba, contraseña clidep123).
async function sembrar(log = () => {}) {
  mysql.olvidarBases();
  await instalar({ operacion: 'no', prueba: true, log });
  try { await conBase('prueba', () => actualizarEsquema('prueba')); } catch (_) { /* la base nueva ya trae el esquema al día */ }
}
// Copia de la base para guardarla en el celular (sin cortar una transacción en curso).
const exportar = (nombre) => mysql.conTurno(nombre, () => estado.motor.exportar(nombre));

module.exports = {
  estado, BASE, BASES, hayBase, sembrar, exportar,
  atender: (peticion) => express.atender(app, peticion),
};
