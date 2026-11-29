// Íconos de trazo propios (24 × 24, heredan el color del texto).
import React from 'react';

const T = ({ children, tam = 18, ...p }) => (
  <svg width={tam} height={tam} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" {...p}>{children}</svg>
);
export const Campana = (p) => <T {...p}><path d="M6 9a6 6 0 1 1 12 0c0 5 2 6.5 2 6.5H4S6 14 6 9" /><path d="M10 19a2 2 0 0 0 4 0" /></T>;
export const Flecha = (p) => <T {...p}><path d="m9 6 6 6-6 6" /></T>;
export const Abajo = (p) => <T {...p}><path d="m6 9 6 6 6-6" /></T>;
export const Auto = (p) => <T {...p}><path d="M20 11a8 8 0 0 0-14.3-4.9L4 8" /><path d="M4 4v4h4" /><path d="M4 13a8 8 0 0 0 14.3 4.9L20 16" /><path d="M20 20v-4h-4" /></T>;
export const Bien = (p) => <T {...p}><circle cx="12" cy="12" r="9" /><path d="m8 12.5 2.6 2.5L16 9.5" /></T>;
export const Error = (p) => <T {...p}><circle cx="12" cy="12" r="9" /><path d="M12 7.5v5.5" /><path d="M12 16.5h.01" /></T>;
export const Info = (p) => <T {...p}><circle cx="12" cy="12" r="9" /><path d="M12 11v5.5" /><path d="M12 7.5h.01" /></T>;
export const Llave = (p) => <T {...p}><circle cx="8" cy="15" r="4" /><path d="m11 12 8-8" /><path d="m16 7 2 2" /></T>;
export const Salir = (p) => <T {...p}><path d="M15 4h3a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2h-3" /><path d="m10 16-4-4 4-4" /><path d="M6 12h10" /></T>;
export const Sucursal = (p) => <T {...p}><path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0C18.5 15.4 12 21 12 21Z" /><circle cx="12" cy="10" r="2.3" /></T>;
export const Ojo = (p) => <T {...p}><path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" /><circle cx="12" cy="12" r="2.6" /></T>;
export const Celular = (p) => <T {...p}><rect x="7" y="3" width="10" height="18" rx="2.2" /><path d="M11 17.5h2" /></T>;
export const Atras = (p) => <T {...p}><path d="m15 6-6 6 6 6" /></T>;
export const Nube = (p) => <T {...p}><path d="M7 18.5a4.5 4.5 0 0 1-.6-9 6 6 0 0 1 11.5 1.6A3.8 3.8 0 0 1 17.5 18.5Z" /></T>;
export const Puntos = (p) => <T {...p}><circle cx="5" cy="12" r="1.3" fill="currentColor" /><circle cx="12" cy="12" r="1.3" fill="currentColor" /><circle cx="19" cy="12" r="1.3" fill="currentColor" /></T>;
export const Mas = (p) => <T {...p}><path d="M12 5v14" /><path d="M5 12h14" /></T>;
export const Cerrar = (p) => <T {...p}><path d="m6 6 12 12" /><path d="M18 6 6 18" /></T>;
export const Buscar = (p) => <T {...p}><circle cx="11" cy="11" r="6.5" /><path d="m20 20-4.2-4.2" /></T>;

// App móvil: pestañas y acciones rápidas
export const Calendario = (p) => <T {...p}><rect x="3.5" y="5" width="17" height="15.5" rx="2.2" /><path d="M3.5 10h17" /><path d="M8 3v4" /><path d="M16 3v4" /></T>;
export const Persona = (p) => <T {...p}><circle cx="12" cy="8" r="3.8" /><path d="M4.5 20.5c1.2-4 4-5.8 7.5-5.8s6.3 1.8 7.5 5.8" /></T>;
export const Mensaje = (p) => <T {...p}><path d="M4 5.5h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H9l-4.5 3.5V17.5H4a1 1 0 0 1-1-1v-10a1 1 0 0 1 1-1Z" /><path d="M7.5 10h9" /><path d="M7.5 13.5h6" /></T>;
export const Caja = (p) => <T {...p}><path d="M3.5 7.5 12 3.5l8.5 4v9L12 20.5l-8.5-4Z" /><path d="M3.5 7.5 12 11.5l8.5-4" /><path d="M12 11.5v9" /></T>;
export const Portapapeles = (p) => <T {...p}><rect x="5" y="4.5" width="14" height="16.5" rx="2" /><path d="M9 4.5V3h6v1.5" /><path d="M8.5 10h7" /><path d="M8.5 13.5h7" /><path d="M8.5 17h4" /></T>;
export const Telefono = (p) => <T {...p}><path d="M5 3.5h3.2l1.6 4.3-2.2 1.4a11 11 0 0 0 5.2 5.2l1.4-2.2 4.3 1.6V17a2 2 0 0 1-2.2 2C10 18.5 5.5 14 5 5.7A2 2 0 0 1 5 3.5Z" /></T>;
export const Camara = (p) => <T {...p}><path d="M4 7.5h3.2L8.8 5h6.4l1.6 2.5H20a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8.5a1 1 0 0 1 1-1Z" /><circle cx="12" cy="13" r="3.4" /></T>;
export const Palomita = (p) => <T {...p}><path d="m5 12.5 4.5 4.5L19 7.5" /></T>;
export const Menos = (p) => <T {...p}><path d="M5 12h14" /></T>;
