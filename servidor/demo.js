// Herramienta de demostración (no es un módulo del sistema; no aparece en el diagrama de modularidad).
// Muestra cada transacción con su resultado y permite forzar una falla antes del COMMIT para enseñar el ROLLBACK.
// Solo funciona en la base de prueba.
const express = require('express');
const { r } = require('./util');
const { ErrorNegocio, esPrueba } = require('./bd');
const monitor = require('./monitor');

const api = express.Router();
api.use((req, res, next) => (esPrueba() ? next() : res.status(404).json({ error: 'Solo disponible en la base de prueba.' })));
api.get('/monitor', r(async () => monitor.estado()));
api.post('/simular-falla', r(async (req) => {
  if (!esPrueba()) throw new ErrorNegocio('La simulación de fallas solo existe en la base de prueba.');
  return { fallaPendiente: monitor.simularFalla(req.body.activar) };
}));
module.exports = { api };
