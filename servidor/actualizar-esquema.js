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
  {
    que: 'Paciente: folio para buscarlo a él y a su expediente',
    falta: async () => { try { await pool.query('SELECT folio FROM paciente LIMIT 0'); return false; } catch (_) { return true; } },
    sql: [
      `ALTER TABLE paciente ADD COLUMN folio VARCHAR(12) NULL AFTER id_paciente`,
      `UPDATE paciente SET folio = CONCAT('CLD-', LPAD(id_paciente, 5, '0')) WHERE folio IS NULL`,
      `ALTER TABLE paciente ADD CONSTRAINT uq_paciente_folio UNIQUE (folio)`,
    ],
  },
  {
    // Medical está en Apodaca: pasa a llamarse Apodaca 1. Se agregan las demás sucursales de la clínica que falten.
    que: 'Sucursales de la clínica',
    falta: async () => {
      const [r] = await pool.query(`SELECT COUNT(*) AS n FROM sucursal WHERE nombre IN (${SUCURSALES.map(() => '?').join(', ')})`, SUCURSALES);
      return Number(r[0].n) < SUCURSALES.length;
    },
    hacer: async () => {
      const [ap] = await pool.query(`SELECT id_sucursal FROM sucursal WHERE nombre = 'Apodaca 1'`);
      if (!ap.length) await pool.query(`UPDATE sucursal SET nombre = 'Apodaca 1' WHERE nombre = 'Medical'`);
      for (const n of SUCURSALES) {
        const [x] = await pool.query('SELECT id_sucursal FROM sucursal WHERE nombre = ?', [n]);
        if (!x.length) await pool.query('INSERT INTO sucursal (nombre) VALUES (?)', [n]);
      }
    },
  },
];
const SUCURSALES = ['Apodaca 1', 'Apodaca 2', 'Apodaca 3', 'San Nicolás', 'Escobedo', 'Cumbres', 'Mitras'];

async function actualizarEsquema(base) {
  return conBase(base, async () => {
    const hechos = [];
    for (const c of CAMBIOS) {
      if (!(await c.falta())) continue;
      if (c.hacer) await c.hacer();
      for (const sql of c.sql || []) await pool.query(sql);
      hechos.push(c.que);
    }
    return hechos;
  });
}

module.exports = { actualizarEsquema };
