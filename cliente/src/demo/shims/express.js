// Sustituto de Express para la demostración: el mismo servidor del sistema corre dentro de la App, sin red.
// Implementa solo lo que usan las rutas del proyecto: express(), express.Router(), get/post/put/delete/use,
// parámetros «:id», routers montados en una ruta, middleware, manejadores de error (4 argumentos),
// req.params / query / body / headers / get(), res.status / json / send / sendStatus / setHeader.
function patron(ruta, prefijo) {
  if (ruta instanceof RegExp) return { re: ruta, claves: [] };
  const claves = [];
  const cuerpo = ruta.replace(/\/+$/, '').replace(/[.+*?^${}()|[\]\\]/g, '\\$&').replace(/:(\w+)/g, (_, k) => { claves.push(k); return '([^/]+)'; });
  return { re: new RegExp('^' + cuerpo + (prefijo ? '(?=/|$)' : '/?$'), 'i'), claves };
}

function crearRouter() {
  const capas = [];
  const router = (req, res, next) => manejar(req, res, next);
  const agregar = (metodo, args) => {
    let ruta = null;
    if (typeof args[0] === 'string' || args[0] instanceof RegExp) ruta = args.shift();
    const fns = args.flat();
    capas.push({ metodo, ruta, fns, p: ruta ? patron(ruta, metodo === null) : null });
    return router;
  };
  for (const m of ['get', 'post', 'put', 'delete', 'patch']) router[m] = (...a) => agregar(m.toUpperCase(), a);
  router.use = (...a) => agregar(null, a);
  router.all = (...a) => agregar('*', a);

  function manejar(req, res, salir) {
    let i = 0;
    const rutaOriginal = req.path;
    const paramsOriginal = req.params;
    function next(err) {
      req.path = rutaOriginal; req.params = paramsOriginal;
      if (res.terminado) return undefined;
      if (err === 'router') return salir();
      const capa = capas[i++];
      if (!capa) return salir(err);
      if (capa.metodo && capa.metodo !== '*' && capa.metodo !== req.method && !(capa.metodo === 'GET' && req.method === 'HEAD')) return next(err);
      let restante = rutaOriginal;
      let params = paramsOriginal;
      if (capa.p) {
        const m = capa.p.re.exec(rutaOriginal);
        if (!m) return next(err);
        params = { ...paramsOriginal };
        capa.p.claves.forEach((k, j) => { params[k] = decodeURIComponent(m[j + 1]); });
        if (capa.metodo === null) restante = rutaOriginal.slice(m[0].length) || '/';
      }
      // Cadena de funciones de la capa (un router montado cuenta como una función)
      let j = 0;
      const sig = (e) => {
        if (res.terminado) return undefined;
        if (e === 'route') return next();
        const fn = capa.fns[j++];
        if (!fn) { req.path = rutaOriginal; req.params = paramsOriginal; return next(e); }
        req.path = restante; req.params = params;
        const esError = fn.length === 4;
        try {
          if (e) return esError ? fn(e, req, res, sig) : sig(e);
          if (esError) return sig();
          return fn(req, res, sig);
        } catch (x) { return sig(x); }
      };
      return sig(err);
    }
    return next();
  }
  return router;
}

function crearRespuesta(fin) {
  const res = {
    statusCode: 200, headersSent: false, terminado: false, cabeceras: {},
    status(n) { this.statusCode = n; return this; },
    setHeader(k, v) { this.cabeceras[String(k).toLowerCase()] = v; return this; },
    set(k, v) { return this.setHeader(k, v); },
    json(o) { return this.enviar(o); },
    send(o) { return this.enviar(o); },
    sendStatus(n) { this.statusCode = n; return this.enviar(null); },
    sendFile() { this.statusCode = 404; return this.enviar({ error: 'No disponible en la demostración.' }); },
    end() { return this.enviar(null); },
    enviar(cuerpo) {
      if (this.terminado) return this;
      this.terminado = true; this.headersSent = true;
      fin({ estado: this.statusCode, cuerpo });
      return this;
    },
  };
  return res;
}

// Atiende una petición: { metodo, url, cabeceras, cuerpo } → Promise<{ estado, cuerpo }>
function atender(app, { metodo, url, cabeceras = {}, cuerpo }) {
  return new Promise((ok) => {
    const u = new URL(url, 'http://demo.clidep');
    const headers = Object.fromEntries(Object.entries(cabeceras).map(([k, v]) => [k.toLowerCase(), v]));
    const req = {
      method: metodo.toUpperCase(), url: u.pathname + u.search, originalUrl: u.pathname + u.search, path: u.pathname,
      query: Object.fromEntries(u.searchParams.entries()), params: {}, body: cuerpo === undefined ? {} : cuerpo, headers,
      get(h) { return headers[String(h).toLowerCase()]; },
      header(h) { return this.get(h); },
    };
    const res = crearRespuesta(ok);
    app(req, res, (err) => {
      if (res.terminado) return;
      if (err) { console.error(err); res.status(500).json({ error: 'Ocurrió un error inesperado. Intenta de nuevo.' }); }
      else res.status(404).json({ error: 'Ruta no encontrada.' });
    });
  });
}

function express() { const app = crearRouter(); app.listen = () => ({ on() {} }); return app; }
express.Router = () => crearRouter();
express.json = () => (req, res, next) => next();
express.raw = () => (req, res, next) => next();
express.urlencoded = () => (req, res, next) => next();
express.static = () => (req, res, next) => next();
express.atender = atender;
module.exports = express;
