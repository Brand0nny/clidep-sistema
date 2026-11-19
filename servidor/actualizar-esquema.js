// Pone al día el esquema de una base ya instalada cuando una versión nueva del sistema agrega columnas.
// Cada cambio se revisa antes de aplicarse, así que correrlo varias veces no hace nada de más.
const { conBase, pool } = require('./bd');

const CAMBIOS = [
  {
    que: 'Medición: peso y % de músculo',
    falta: async () => { try { await pool.query('SELECT peso_kg, porcentaje_musculo FROM medicion LIMIT 0'); return false; } catch (_) { return true; } },
    sql: [
      `ALTER TABLE medicion
         ADD COLUMN peso_kg DECIMAL(5,1) NULL AFTER porcentaje_grasa,
         ADD COLUMN porcentaje_musculo DECIMAL(4,1) NULL AFTER peso_kg,
         ADD CONSTRAINT ck_medicion_4 CHECK (peso_kg IS NULL OR peso_kg BETWEEN 20 AND 350),
         ADD CONSTRAINT ck_medicion_5 CHECK (porcentaje_musculo IS NULL OR porcentaje_musculo BETWEEN 0 AND 100)`,
    ],
  },
];

async function actualizarEsquema(base) {
  return conBase(base, async () => {
    const hechos = [];
    for (const c of CAMBIOS) {
      if (!(await c.falta())) continue;
      for (const sql of c.sql) await pool.query(sql);
      hechos.push(c.que);
    }
    return hechos;
  });
}

module.exports = { actualizarEsquema };
