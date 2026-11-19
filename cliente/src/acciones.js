// Atajos de interacción. No agregan ni mueven opciones: solo abren, en un panel lateral, submenús que ya existen en el
// diagrama (mismo módulo), con el registro de la fila ya seleccionado.
//   acciones: [submódulo, submenú, { si: (fila) => bool, principal, seguir }]
//     · principal: además del menú «⋯», aparece como botón directo en la fila
//     · seguir: el panel no se cierra al guardar (pantallas con varias acciones, como agregar y quitar)
//   alta: botones en el encabezado de la lista para dar de alta sin salir de ella
//   botones: otros botones del encabezado que trabajan con el registro seleccionado en la pantalla
// Un submenú que aparece aquí como acción, alta o botón de una pantalla de SU MISMO submódulo ya no es pantalla aparte:
// solo existe como ese botón (ver anfitriones()). Sigue en el diagrama y en los permisos; solo cambia cómo se abre.
const abierta = (c) => ['pendiente', 'confirmada'].includes(c.estado) && !c.id_consulta;

export const ATAJOS = {
  // ---------------- Núcleo común
  'nucleo.usuarios_y_roles/consultar_usuarios': {
    acciones: [['nucleo.usuarios_y_roles', 'modificar_usuario', { principal: true }], ['nucleo.usuarios_y_roles', 'restablecer', { seguir: true }], ['nucleo.usuarios_y_roles', 'baja_usuario']],
    alta: [['nucleo.usuarios_y_roles', 'alta_usuario']],
  },
  'nucleo.usuarios_y_roles/consultar_roles': { acciones: [['nucleo.usuarios_y_roles', 'permisos_rol', { principal: true }]] },
  'nucleo.sucursales/consultar_sucursales': {
    acciones: [['nucleo.sucursales', 'modificar_sucursal', { principal: true }], ['nucleo.sucursales', 'baja_sucursal']],
    alta: [['nucleo.sucursales', 'alta_sucursal']],
  },
  'nucleo.notificaciones/consultar_avisos': { botones: [['nucleo.notificaciones', 'marcar_leido']] },
  'nucleo.parametros_del_sistema/consultar_parametros': { acciones: [['nucleo.parametros_del_sistema', 'modificar_parametro', { principal: true }]] },

  // ---------------- Recepción
  'recepcion.pacientes/consultar_pacientes': {
    acciones: [
      ['recepcion.agenda_de_citas', 'agendar', { principal: true, si: (p) => !!Number(p.activo) }],
      ['recepcion.pacientes', 'modificar_paciente'], ['recepcion.pacientes', 'modificar_contacto'], ['recepcion.pacientes', 'modificar_emergencia'],
      ['recepcion.pacientes', 'colaborador'], ['recepcion.agenda_de_citas', 'citas_paciente'], ['recepcion.recordatorios_y_recuperacion', 'historial_intentos'],
      ['recepcion.pacientes', 'baja_paciente'], ['recepcion.pacientes', 'eliminar_paciente'],
    ],
    alta: [['recepcion.pacientes', 'alta_paciente']],
  },
  'recepcion.agenda_de_citas/agenda_dia': {
    acciones: [
      ['recepcion.agenda_de_citas', 'confirmar_cita', { principal: true, si: (c) => c.estado === 'pendiente' && !c.id_consulta }],
      ['recepcion.agenda_de_citas', 'reagendar', { si: abierta }], ['recepcion.agenda_de_citas', 'cancelar_cita', { si: abierta }],
      ['recepcion.agenda_de_citas', 'no_asistio', { si: abierta }], ['recepcion.agenda_de_citas', 'citas_paciente'],
    ],
    alta: [['recepcion.agenda_de_citas', 'agendar'], ['recepcion.pacientes', 'alta_paciente']],
  },
  'recepcion.recordatorios_y_recuperacion/consultar_recordatorios': {
    acciones: [
      ['recepcion.recordatorios_y_recuperacion', 'enviar_whatsapp', { principal: true, si: (r) => r.estado === 'pendiente' }],
      ['recepcion.recordatorios_y_recuperacion', 'confirmar_envio', { si: (r) => r.estado === 'pendiente' }],
    ],
  },
  'recepcion.recordatorios_y_recuperacion/abandono': {
    acciones: [['recepcion.recordatorios_y_recuperacion', 'registrar_intento', { principal: true }], ['recepcion.recordatorios_y_recuperacion', 'historial_intentos']],
  },

  // ---------------- Nutriólogos
  'nutriologos.consulta_y_mediciones/citas_dia': {
    acciones: [
      ['nutriologos.consulta_y_mediciones', 'abrir_consulta', { principal: true, si: (c) => !c.id_consulta && ['pendiente', 'confirmada'].includes(c.estado) }],
      ['nutriologos.consulta_y_mediciones', 'registrar_mediciones', { principal: true, si: (c) => c.estado_consulta === 'abierta' }],
      ['nutriologos.aplicacion_de_inyectables', 'aplicar_dosis', { si: (c) => c.estado_consulta === 'abierta' }],
      ['nutriologos.consulta_y_mediciones', 'comparar', { si: (c) => !!c.id_consulta }],
      ['nutriologos.consulta_y_mediciones', 'modificar_mediciones', { si: (c) => c.estado_consulta === 'abierta' }],
      ['nutriologos.consulta_y_mediciones', 'cerrar_consulta', { si: (c) => c.estado_consulta === 'abierta' }],
      ['nutriologos.expediente_clinico', 'consultar_expediente'], ['nutriologos.historial_del_paciente', 'evolucion'],
    ],
  },
  'nutriologos.expediente_clinico/consultar_expediente': {
    botones: [['nutriologos.expediente_clinico', 'alergias', { seguir: true }], ['nutriologos.expediente_clinico', 'padecimientos', { seguir: true }], ['nutriologos.expediente_clinico', 'sangre']],
  },
  'nutriologos.protocolos_y_dosis/protocolo_vigente': {
    botones: [['nutriologos.protocolos_y_dosis', 'asignar_protocolo'], ['nutriologos.protocolos_y_dosis', 'subir_dosis'], ['nutriologos.protocolos_y_dosis', 'finalizar_protocolo']],
  },
  'nutriologos.aplicacion_de_inyectables/consultar_aplicaciones': { botones: [['nutriologos.aplicacion_de_inyectables', 'aplicar_dosis']] },
  'nutriologos.expediente_clinico/catalogo_ap': {
    acciones: [['nutriologos.expediente_clinico', 'modificar_ap', { principal: true }], ['nutriologos.expediente_clinico', 'baja_ap']],
    alta: [['nutriologos.expediente_clinico', 'alta_ap']],
  },
  'nutriologos.protocolos_y_dosis/consultar_equivalencias': {
    acciones: [['nutriologos.protocolos_y_dosis', 'modificar_equivalencia', { principal: true }], ['nutriologos.protocolos_y_dosis', 'baja_equivalencia']],
    alta: [['nutriologos.protocolos_y_dosis', 'alta_equivalencia']],
  },

  'nutriologos.historial_del_paciente/evolucion': { botones: [['nutriologos.historial_del_paciente', 'previas']] },

  // ---------------- Inventario
  'inventario.catalogo_general/buscar_catalogo': { acciones: [['inventario.catalogo_general', 'presentaciones', { principal: true, seguir: true }]] },
  'catalogo_tipo/consultar': {
    acciones: [['@', 'modificar', { principal: true }], ['@', 'baja'], ['@', 'consumibles', { seguir: true, soloMedicamento: true }]],
    alta: [['@', 'alta']],
  },
  'inventario.existencias_y_alertas/consultar_existencias': {
    acciones: [['inventario.existencias_y_alertas', 'modificar_niveles', { principal: true }], ['inventario.existencias_y_alertas', 'baja_de_sucursal', { si: (e) => Number(e.stock_actual) === 0 }]],
    alta: [['inventario.existencias_y_alertas', 'alta_en_sucursal']],
  },
  'inventario.lotes_y_caducidad/consultar_lotes': {
    acciones: [['inventario.lotes_y_caducidad', 'modificar_lote', { principal: true }]],
    alta: [['inventario.lotes_y_caducidad', 'alta_lote']],
  },
  'inventario.reportes/reporte_movimientos': { botones: [['inventario.reportes', 'exportar']] },
  'inventario.movimientos/consultar_movimientos': { alta: [['inventario.movimientos', 'venta'], ['inventario.movimientos', 'merma']] },
  'inventario.conteo_semanal/cierre_sabado': {
    acciones: [['inventario.conteo_semanal', 'diferencias_conteo', { principal: true }], ['inventario.conteo_semanal', 'fotos_conteo'], ['inventario.conteo_semanal', 'devolver_conteo', { si: (c) => c.estado === 'cerrado' }]],
  },
  'inventario.ajustes_y_aprobacion/consultar_ajustes': {
    acciones: [['inventario.ajustes_y_aprobacion', 'aprobar_ajuste', { principal: true, si: (a) => a.estado === 'pendiente' }]],
  },
  'inventario.solicitudes_de_mercancia/solicitudes_sucursal': {
    acciones: [['inventario.solicitudes_de_mercancia', 'confirmar_solicitud', { principal: true, si: (s) => s.estado === 'enviada' }]],
  },
  'inventario.recepcion_de_mercancia/entrega_lunes': {
    acciones: [
      ['inventario.recepcion_de_mercancia', 'validar_recepcion', { principal: true, si: (r) => r.estado === 'capturada' }],
      ['inventario.recepcion_de_mercancia', 'esperado_recibido'], ['inventario.recepcion_de_mercancia', 'sobrantes'], ['inventario.recepcion_de_mercancia', 'lote_recibido'],
      ['inventario.recepcion_de_mercancia', 'evidencia'], ['inventario.recepcion_de_mercancia', 'devolver_recepcion', { si: (r) => r.estado === 'capturada' }],
    ],
  },
};

// Pasos que suelen seguir a un submenú abierto en el panel lateral: «submódulo/submenú» → [[submódulo, submenú]].
// Aparecen abajo del panel («Continuar con…»); si el submenú guarda algo, el panel no se cierra y los resalta.
const NC = 'nutriologos.consulta_y_mediciones';
const NA = 'nutriologos.aplicacion_de_inyectables';
const NE = 'nutriologos.expediente_clinico';
const NP = 'nutriologos.protocolos_y_dosis';
// Primera consulta del paciente (no tiene consultas antes de esta cita): el sistema la guía paso a paso.
export const esPrimera = (sel = {}) => [sel.cita, sel.consulta, sel.paciente].some((x) => x && Number(x.primera) === 1);
export const PASOS_PRIMERA = [
  { t: 'Mediciones', abre: [NC, 'registrar_mediciones'], en: [NC + '/registrar_mediciones', NC + '/modificar_mediciones'] },
  { t: 'Expediente', abre: [NE, 'consultar_expediente'], en: [NE + '/consultar_expediente', NE + '/alergias', NE + '/padecimientos', NE + '/sangre'] },
  { t: 'Protocolo', abre: [NP, 'asignar_protocolo'], en: [NP + '/asignar_protocolo'] },
  { t: 'Dosis y cierre', abre: [NA, 'aplicar_dosis'], en: [NA + '/aplicar_dosis', NC + '/cerrar_consulta'] },
];
// Al guardar estos submenús el panel pasa solo al siguiente paso (abrir la consulta → tomar las mediciones).
export const AVANZA_SOLO = new Set([NC + '/abrir_consulta']);
export const SIGUIENTES = {
  'recepcion.pacientes/alta_paciente': [['recepcion.agenda_de_citas', 'agendar']],
  'recepcion.recordatorios_y_recuperacion/enviar_whatsapp': [['recepcion.recordatorios_y_recuperacion', 'confirmar_envio']],
  [NC + '/abrir_consulta']: [[NC, 'registrar_mediciones']],
  [NC + '/registrar_mediciones']: (sel) => (esPrimera(sel) ? [[NE, 'consultar_expediente'], [NP, 'asignar_protocolo'], [NC, 'cerrar_consulta']] : [[NC, 'comparar'], [NA, 'aplicar_dosis'], [NC, 'cerrar_consulta']]),
  [NE + '/consultar_expediente']: (sel) => (esPrimera(sel) ? [[NE, 'alergias'], [NE, 'padecimientos'], [NE, 'sangre'], [NP, 'asignar_protocolo']] : []),
  [NE + '/alergias']: (sel) => (esPrimera(sel) ? [[NE, 'padecimientos'], [NE, 'sangre'], [NP, 'asignar_protocolo']] : []),
  [NE + '/padecimientos']: (sel) => (esPrimera(sel) ? [[NE, 'sangre'], [NE, 'alergias'], [NP, 'asignar_protocolo']] : []),
  [NE + '/sangre']: (sel) => (esPrimera(sel) ? [[NP, 'asignar_protocolo'], [NE, 'alergias'], [NE, 'padecimientos']] : []),
  [NP + '/asignar_protocolo']: (sel) => (esPrimera(sel) ? [[NA, 'aplicar_dosis'], [NC, 'cerrar_consulta']] : []),
  [NC + '/comparar']: [[NA, 'aplicar_dosis'], [NC, 'modificar_mediciones'], [NC, 'cerrar_consulta']],
  [NC + '/modificar_mediciones']: [[NC, 'comparar'], [NC, 'cerrar_consulta']],
  [NA + '/aplicar_dosis']: [[NC, 'cerrar_consulta']],
  'inventario.conteo_semanal/diferencias_conteo': [['inventario.conteo_semanal', 'fotos_conteo'], ['inventario.conteo_semanal', 'devolver_conteo']],
  'inventario.conteo_semanal/fotos_conteo': [['inventario.conteo_semanal', 'diferencias_conteo'], ['inventario.conteo_semanal', 'devolver_conteo']],
  'inventario.recepcion_de_mercancia/esperado_recibido': [['inventario.recepcion_de_mercancia', 'evidencia'], ['inventario.recepcion_de_mercancia', 'validar_recepcion'], ['inventario.recepcion_de_mercancia', 'devolver_recepcion']],
  'inventario.recepcion_de_mercancia/evidencia': [['inventario.recepcion_de_mercancia', 'validar_recepcion'], ['inventario.recepcion_de_mercancia', 'devolver_recepcion']],
  'inventario.recepcion_de_mercancia/validar_recepcion': [['inventario.recepcion_de_mercancia', 'devolver_recepcion']],
};

// Clave de ATAJOS de una pantalla (los seis submódulos de tipo de producto comparten la suya).
export const claveAtajos = (sd, id) => (sd.tipo ? 'catalogo_tipo/' + id : `${sd.clave}/${id}`);

// Submenús que solo se abren como botón: «submódulo/submenú» → pantalla donde está el botón { m, s, x }.
// Solo cuenta si la pantalla anfitriona es del mismo submódulo y el usuario puede verla.
export function anfitriones(mods) {
  const r = new Map();
  for (const m of mods) {
    for (const sd of m.submodulos) {
      const ids = new Set(sd.submenus.filter((y) => !y.sis).map((y) => y.id));
      const hosts = sd.submenus.filter((y) => ATAJOS[claveAtajos(sd, y.id)]);
      const esHost = new Set(hosts.map((y) => y.id));
      for (const y of hosts) {
        const a = ATAJOS[claveAtajos(sd, y.id)];
        for (const [c, id] of [...(a.acciones || []), ...(a.alta || []), ...(a.botones || [])]) {
          const clave = c === '@' ? sd.clave : c;
          if (clave !== sd.clave || !ids.has(id) || esHost.has(id) || r.has(clave + '/' + id)) continue;
          r.set(clave + '/' + id, { m: m.id, s: sd.clave, x: y.id });
        }
      }
    }
  }
  return r;
}

// Texto corto del botón directo de una fila.
export const CORTO = {
  agendar: 'Agendar cita', confirmar_cita: 'Confirmar', enviar_whatsapp: 'WhatsApp', registrar_intento: 'Registrar intento',
  abrir_consulta: 'Abrir consulta', registrar_mediciones: 'Tomar mediciones', modificar_usuario: 'Editar', modificar_sucursal: 'Editar',
  modificar_parametro: 'Editar', permisos_rol: 'Ver permisos', modificar_ap: 'Editar', modificar_equivalencia: 'Editar', presentaciones: 'Presentaciones',
  modificar: 'Editar', modificar_niveles: 'Editar niveles', modificar_lote: 'Editar', diferencias_conteo: 'Diferencias', aprobar_ajuste: 'Revisar',
  confirmar_solicitud: 'Revisar', validar_recepcion: 'Revisar',
  alergias: 'Alergias', padecimientos: 'Padecimientos', sangre: 'Tipo de sangre', marcar_leido: 'Marcar como leído',
  asignar_protocolo: 'Asignar protocolo', subir_dosis: 'Subir dosis', finalizar_protocolo: 'Finalizar protocolo', aplicar_dosis: 'Aplicar dosis', previas: 'Protocolos y aplicaciones previas', exportar: 'Exportar a PDF o Excel',
};
