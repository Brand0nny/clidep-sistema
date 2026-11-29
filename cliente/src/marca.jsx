// Logotipo de CLIDEP (disco morado, anillo blanco y punto lila), copiado en vectores del logo de la clínica.
// Es el mismo dibujo de recursos/marca/clidep-marca.svg, que también da los íconos del .exe y del APK.
import React from 'react';

export function Marca({ tam = 32, titulo = 'CLIDEP' }) {
  return (
    <svg className="marca-clidep" width={tam} height={tam} viewBox="0 0 100 100" role="img" aria-label={titulo}>
      <defs><linearGradient id="clidep-disco" x1="0.15" y1="0.1" x2="0.85" y2="0.95"><stop offset="0" stopColor="#330568" /><stop offset="1" stopColor="#1C073A" /></linearGradient></defs>
      <circle cx="50" cy="50" r="50" fill="url(#clidep-disco)" />
      <circle cx="50" cy="50" r="25" fill="none" stroke="#fff" strokeWidth="6.6" />
      <circle cx="50" cy="50" r="10" fill="#BA98EA" />
    </svg>
  );
}

// Logotipo con el nombre al lado; «claro» para fondos oscuros.
export function MarcaConNombre({ tam = 32, claro = false, sub }) {
  return (
    <span className={'marca-nombre' + (claro ? ' claro' : '')}>
      <Marca tam={tam} />
      <span><b>CLIDEP</b>{sub && <small>{sub}</small>}</span>
    </span>
  );
}
