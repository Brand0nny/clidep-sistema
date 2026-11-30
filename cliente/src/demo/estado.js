// Estado compartido de la demostración sin servidor (APK de demostración).
// La App de demostración trae dentro el mismo servidor del sistema (las mismas rutas y reglas de servidor/),
// con SQLite en lugar de MySQL. Este módulo une las piezas:
//   · motor: el SQLite que se usa (sql.js en el celular; un puente a SQLite en las pruebas locales)
//   · fotos: las fotos «subidas» (evidencia y conteo), guardadas en el celular
//   · ganchos: avisos para guardar en el celular lo que cambió (base y fotos)
module.exports = {
  motor: null,
  fotos: new Map(),               // nombre → { tipo, datos: Uint8Array }
  alEscribirBase: null,           // (nombreBase) => void
  alEscribirFoto: null,           // (nombre, { tipo, datos }) => void
};
