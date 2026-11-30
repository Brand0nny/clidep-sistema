// Sustituto de «os» para la demostración: no hay red que anunciar.
module.exports = { networkInterfaces: () => ({}), hostname: () => 'demo', platform: () => 'browser', tmpdir: () => '/tmp' };
