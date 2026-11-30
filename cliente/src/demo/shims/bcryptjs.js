// Sustituto de «bcryptjs» para la demostración: las cuentas son ficticias y viven solo en el celular;
// se evita el cifrado lento de bcrypt para que entrar sea inmediato. Nunca se usa en el sistema real.
const marca = (p) => 'demo$' + String(p);
module.exports = {
  hash: async (p) => marca(p),
  hashSync: (p) => marca(p),
  compare: async (p, h) => h === marca(p),
  compareSync: (p, h) => h === marca(p),
  genSalt: async () => 'demo',
};
