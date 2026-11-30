// Entorno del servidor dentro de la App de demostración (lo que en el sistema real sale del archivo .env).
// Se carga antes que el código del servidor.
const env = {
  NODE_ENV: 'production',
  DB_NAME: 'clidep_prueba', DW_NAME: 'clidep_prueba_dw',          // solo existe la base de prueba
  DB_NAME_PRUEBA: 'clidep_prueba', DW_NAME_PRUEBA: 'clidep_prueba_dw',
  BASE_PRUEBA: '1', CONTRASENA_DEMO: 'clidep123', ETL_MINUTOS: '0',
  JWT_SECRETO: 'demostracion-en-el-celular-sin-servidor-0123456789',
  DIR_FOTOS: '/fotos', DIR_DATOS: '/datos', URL_PUBLICA: 'demo',
};
if (!globalThis.process) globalThis.process = { env, platform: 'browser', argv: [], cwd: () => '/', nextTick: (f, ...a) => Promise.resolve().then(() => f(...a)), on() {}, exit() {} };
else globalThis.process.env = { ...globalThis.process.env, ...env };
