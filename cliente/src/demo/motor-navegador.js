// Motor de la APK de demostración: sql.js. El archivo sql-wasm.wasm va junto a index.html.
import initSqlJs from 'sql.js/dist/sql-wasm.js';
import { crearMotorSqljs } from './motor-sqljs.js';

export async function crearMotor() {
  const SQL = await initSqlJs({ locateFile: () => './sql-wasm.wasm' });
  return crearMotorSqljs(SQL);
}
