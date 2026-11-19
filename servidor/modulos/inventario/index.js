// MÓDULO INVENTARIO (Landon) · rutas /api/inventario/...
// Bloques en el orden del diagrama: Catálogo de productos → Inventario → Compras → Reportes y dashboard → API.
const express = require('express');
const api = express.Router();
api.use(require('./catalogo').api);
api.use(require('./inventario').api);
api.use(require('./compras').api);
api.use(require('./reportes').api);
api.use(require('./integracion').api);
module.exports = { api };
