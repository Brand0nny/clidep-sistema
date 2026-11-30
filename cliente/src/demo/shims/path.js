// Sustituto mínimo de «path» para la demostración (rutas con «/»).
function normalizar(p) {
  const abs = p.startsWith('/');
  const out = [];
  for (const s of p.split('/')) { if (!s || s === '.') continue; if (s === '..') out.pop(); else out.push(s); }
  return (abs ? '/' : '') + out.join('/');
}
const join = (...p) => normalizar(p.filter((x) => x !== undefined && x !== null && x !== '').join('/'));
const basename = (p, ext) => { const b = String(p).split('/').filter(Boolean).pop() || ''; return ext && b.endsWith(ext) ? b.slice(0, -ext.length) : b; };
const dirname = (p) => { const s = String(p).split('/'); s.pop(); return s.join('/') || '/'; };
const extname = (p) => { const b = basename(p); const i = b.lastIndexOf('.'); return i > 0 ? b.slice(i) : ''; };
module.exports = { join, resolve: join, normalize: normalizar, basename, dirname, extname, sep: '/', delimiter: ':' };
