// Diagrama de modularidad del Sistema CLIDEP convertido en datos: es la única fuente de la navegación.
// Niveles: módulo → (bloque) → submódulo → submenú, en el mismo orden del diagrama (submódulos de izquierda a derecha,
// submenús de arriba abajo). Un submenú con sis: true «lo hace el sistema solo, no es una opción que se elija»
// (en el diagrama: borde punteado y cursiva). La clave del submódulo es el permiso de rol_permiso.

const s = (id, t, extra = {}) => ({ id, t, ...extra });
const sis = (id, t, extra = {}) => ({ id, t, sis: true, ...extra });

export const MODULOS = [
  {
    id: 'nucleo', t: 'Núcleo común', sub: 'Compartido',
    submodulos: [
      { clave: 'nucleo.inicio_de_sesion', t: 'Inicio de sesión', submenus: [s('iniciar_sesion', 'Iniciar sesión'), s('cambiar_contrasena', 'Cambiar contraseña'), s('cerrar_sesion', 'Cerrar sesión')] },
      { clave: 'nucleo.notificaciones', t: 'Notificaciones', submenus: [s('consultar_avisos', 'Consultar mis avisos'), sis('avisos_coordinadora', 'Avisos a la coordinadora'), sis('avisos_nutriologo', 'Avisos al nutriólogo'), s('marcar_leido', 'Marcar como leído'), s('historial_avisos', 'Historial de avisos', { roles: ['direccion'] })] },
      { clave: 'nucleo.usuarios_y_roles', t: 'Usuarios y roles', submenus: [s('consultar_usuarios', 'Consultar usuarios'), s('alta_usuario', 'Dar de alta usuario'), s('modificar_usuario', 'Modificar usuario'), s('restablecer', 'Restablecer contraseña'), s('baja_usuario', 'Dar de baja o reactivar usuario'), s('consultar_roles', 'Consultar roles'), s('permisos_rol', 'Consultar permisos por rol')] },
      { clave: 'nucleo.sucursales', t: 'Sucursales', submenus: [s('consultar_sucursales', 'Consultar sucursales'), s('alta_sucursal', 'Dar de alta sucursal'), s('modificar_sucursal', 'Modificar sucursal'), s('baja_sucursal', 'Dar de baja o reactivar sucursal')] },
      { clave: 'nucleo.parametros_del_sistema', t: 'Parámetros del sistema', submenus: [s('consultar_parametros', 'Consultar parámetros'), s('modificar_parametro', 'Modificar parámetro')] },
      { clave: 'nucleo.bitacora_de_acceso', t: 'Bitácora de acceso', submenus: [sis('registro_accesos', 'Registro de accesos a pacientes'), s('consultar_accesos', 'Consultar accesos a pacientes')] },
    ],
  },
  {
    id: 'recepcion', t: 'Recepción', sub: 'Brandon',
    submodulos: [
      { clave: 'recepcion.pacientes', t: 'Pacientes', dfd: '1.0', submenus: [s('consultar_pacientes', 'Consultar pacientes'), s('alta_paciente', 'Dar de alta paciente'), s('modificar_paciente', 'Modificar datos del paciente'), s('modificar_contacto', 'Modificar datos de contacto'), s('modificar_emergencia', 'Modificar contacto de emergencia'), s('colaborador', 'Marcar o quitar como colaborador'), s('baja_paciente', 'Dar de baja o reactivar paciente'), s('eliminar_paciente', 'Eliminar paciente registrado por error'), sis('tipo_paciente', 'Tipo de paciente')] },
      { clave: 'recepcion.agenda_de_citas', t: 'Agenda de citas', dfd: '1.0', submenus: [s('agenda_dia', 'Agenda del día'), s('citas_paciente', 'Consultar citas del paciente'), s('agendar', 'Agendar cita'), sis('que_se_aplica', 'Qué se aplica en la cita'), s('confirmar_cita', 'Confirmar cita'), s('reagendar', 'Reagendar cita'), s('cancelar_cita', 'Cancelar cita'), s('no_asistio', 'Marcar no asistió')] },
      { clave: 'recepcion.recordatorios_y_recuperacion', t: 'Recordatorios y recuperación', dfd: '1.0', submenus: [s('consultar_recordatorios', 'Consultar recordatorios'), s('enviar_whatsapp', 'Enviar recordatorio por WhatsApp'), s('confirmar_envio', 'Confirmar envío'), s('abandono', 'Pacientes en abandono'), s('registrar_intento', 'Registrar intento de recuperación'), s('historial_intentos', 'Historial de intentos del paciente')] },
    ],
  },
  {
    id: 'nutriologos', t: 'Nutriólogos', sub: 'Ángel',
    submodulos: [
      { clave: 'nutriologos.consulta_y_mediciones', t: 'Consulta y mediciones', dfd: '2.0', submenus: [s('citas_dia', 'Citas del día'), s('abrir_consulta', 'Abrir consulta'), s('registrar_mediciones', 'Registrar mediciones'), s('comparar', 'Comparar con la anterior'), s('modificar_mediciones', 'Modificar mediciones y notas'), s('cerrar_consulta', 'Cerrar consulta')] },
      { clave: 'nutriologos.expediente_clinico', t: 'Expediente clínico', dfd: '2.0', submenus: [s('consultar_expediente', 'Consultar expediente clínico'), s('alergias', 'Alergias: agregar, modificar o quitar'), s('padecimientos', 'Padecimientos: agregar, modificar o quitar'), s('sangre', 'Tipo de sangre: registrar o modificar'), s('catalogo_ap', 'Consultar catálogo de alergias y padecimientos'), s('alta_ap', 'Dar de alta alergia o padecimiento'), s('modificar_ap', 'Modificar alergia o padecimiento'), s('baja_ap', 'Dar de baja o reactivar alergia o padecimiento')] },
      { clave: 'nutriologos.protocolos_y_dosis', t: 'Protocolos y dosis', dfd: '2.0', submenus: [s('consultar_equivalencias', 'Consultar equivalencias'), s('alta_equivalencia', 'Dar de alta equivalencia'), s('modificar_equivalencia', 'Modificar equivalencia'), s('baja_equivalencia', 'Dar de baja o reactivar equivalencia'), s('protocolo_vigente', 'Consultar protocolo vigente'), s('asignar_protocolo', 'Asignar protocolo'), s('subir_dosis', 'Subir dosis (nuevo protocolo)'), s('finalizar_protocolo', 'Finalizar protocolo')] },
      { clave: 'nutriologos.aplicacion_de_inyectables', t: 'Aplicación de inyectables', dfd: '2.0', submenus: [s('consultar_aplicaciones', 'Consultar aplicaciones'), s('aplicar_dosis', 'Aplicar dosis'), sis('descuento_consumibles', 'Descuento de consumibles'), sis('salida_inventario', 'Salida a Inventario')] },
      { clave: 'nutriologos.historial_del_paciente', t: 'Historial del paciente', dfd: '2.0', submenus: [s('evolucion', 'Evolución entre consultas'), s('previas', 'Protocolos y aplicaciones previas')] },
    ],
  },
  {
    id: 'inventario', t: 'Inventario', sub: 'Landon',
    submodulos: [
      ...[
        ['inventario.catalogo_general', 'Catálogo general', [s('buscar_catalogo', 'Buscar en todo el catálogo'), s('presentaciones', 'Presentaciones: agregar, modificar o quitar')]],
        ['inventario.suplementos_en_polvo', 'Suplementos en polvo', 'suplemento_polvo', 'suplementos', 'suplemento'],
        ['inventario.pastillas', 'Pastillas', 'pastilla', 'pastillas', 'pastilla'],
        ['inventario.shakers', 'Shakers', 'shaker', 'shakers', 'shaker'],
        ['inventario.medicamentos', 'Medicamentos', 'medicamento', 'medicamentos', 'medicamento'],
        ['inventario.insumos_medicos', 'Insumos médicos', 'insumo_medico', 'insumos', 'insumo'],
        ['inventario.equipo_basculas', 'Equipo (básculas)', 'equipo', 'básculas', 'báscula'],
      ].map(([clave, t, a, pl, sg]) => ({
        clave, t, dfd: '6.0', bloque: 'Catálogo de productos', tipo: Array.isArray(a) ? null : a,
        submenus: Array.isArray(a) ? a : [
          s('consultar', 'Consultar ' + pl), s('alta', 'Dar de alta ' + sg), s('modificar', 'Modificar ' + sg), s('baja', 'Dar de baja o reactivar ' + sg),
          ...(a === 'medicamento' ? [s('consumibles', 'Consumibles por aplicación: agregar, modificar o quitar')] : []),
        ],
      })),
      { clave: 'inventario.existencias_y_alertas', t: 'Existencias y alertas', dfd: '6.0 · 4.0', bloque: 'Inventario', submenus: [s('consultar_existencias', 'Consultar existencias'), s('alta_en_sucursal', 'Dar de alta producto en la sucursal', { roles: ['coordinadora', 'direccion'] }), s('modificar_niveles', 'Modificar stock oficial y niveles', { roles: ['coordinadora', 'direccion'] }), s('baja_de_sucursal', 'Dar de baja producto de la sucursal', { roles: ['coordinadora', 'direccion'] }), sis('alertas', 'Alertas de stock bajo y crítico')] },
      { clave: 'inventario.lotes_y_caducidad', t: 'Lotes y caducidad', dfd: '4.0', bloque: 'Inventario', submenus: [s('consultar_lotes', 'Consultar lotes'), s('alta_lote', 'Dar de alta lote', { roles: ['coordinadora', 'direccion'] }), s('modificar_lote', 'Modificar código o caducidad del lote', { roles: ['coordinadora', 'direccion'] }), s('proximos', 'Próximos a vencer')] },
      { clave: 'inventario.movimientos', t: 'Movimientos', dfd: '4.0', bloque: 'Inventario', submenus: [s('consultar_movimientos', 'Consultar movimientos'), sis('entradas_recepcion', 'Entradas por recepción'), s('venta', 'Registrar salida por venta'), sis('salidas_aplicacion', 'Salidas por aplicación'), s('merma', 'Registrar merma o daño')] },
      { clave: 'inventario.conteo_semanal', t: 'Conteo semanal', dfd: '5.0', bloque: 'Inventario', submenus: [s('cierre_sabado', 'Cierre del sábado'), s('fotos_conteo', 'Fotos del conteo'), s('diferencias_conteo', 'Diferencias del conteo'), s('devolver_conteo', 'Devolver conteo para corrección')] },
      { clave: 'inventario.ajustes_y_aprobacion', t: 'Ajustes y aprobación', dfd: '4.0 · 5.0', bloque: 'Inventario', submenus: [s('consultar_ajustes', 'Consultar ajustes'), sis('ajustes_conteo', 'Ajustes pendientes del conteo'), s('aprobar_ajuste', 'Aprobar o rechazar ajuste')] },
      { clave: 'inventario.solicitudes_de_mercancia', t: 'Solicitudes de mercancía', dfd: '5.0', bloque: 'Compras', submenus: [s('solicitudes_sucursal', 'Solicitudes por sucursal'), s('confirmar_solicitud', 'Confirmar solicitud')] },
      { clave: 'inventario.recepcion_de_mercancia', t: 'Recepción de mercancía', dfd: '3.0', bloque: 'Compras', submenus: [s('entrega_lunes', 'Entrega de los lunes'), s('esperado_recibido', 'Esperado contra recibido'), s('sobrantes', 'Sobrantes y faltantes'), s('lote_recibido', 'Lote y caducidad recibidos'), s('evidencia', 'Evidencia de la entrega'), s('devolver_recepcion', 'Devolver recepción para corrección'), s('validar_recepcion', 'Validar recepción')] },
      { clave: 'inventario.reportes', t: 'Reportes', dfd: '7.0', bloque: 'Reportes y dashboard', submenus: [s('reporte_movimientos', 'Reporte de movimientos'), s('exportar', 'Exportar a PDF o Excel')] },
      { clave: 'inventario.dashboard', t: 'Dashboard', dfd: '7.0', bloque: 'Reportes y dashboard', submenus: [s('indicadores', 'Indicadores para el propietario'), s('recepciones_sucursal', 'Recepciones por sucursal'), s('discrepancias', 'Discrepancias detectadas'), s('semanal', 'Relación semanal de citas, aplicaciones y ventas'), s('pacientes_tipo', 'Pacientes por tipo')] },
      { clave: 'inventario.api_de_integracion', t: 'API de integración', dfd: '2.0 · 3.0 · 4.0', bloque: 'API', submenus: [sis('salida_aplicacion', 'Salida por aplicación e insumos'), sis('entrada_recepcion', 'Entrada por recepción validada'), sis('cantidad_esperada', 'Consulta de cantidad esperada')] },
    ],
  },
];

// Módulo App móvil: cliente aparte (/movil). Bloques: Todos los roles → Recepcionista → Nutriólogo → En segundo plano.
export const APP_MOVIL = [
  { bloque: 'Todos los roles', submodulos: [{ clave: 'app.inicio_de_sesion', t: 'Inicio de sesión', submenus: [s('iniciar_sesion', 'Iniciar sesión'), s('cerrar_sesion', 'Cerrar sesión')] }] },
  {
    bloque: 'Recepcionista', submodulos: [
      { clave: 'app.pacientes', t: 'Pacientes', dfd: '1.0', submenus: [s('consultar_pacientes', 'Consultar pacientes'), s('alta_paciente', 'Dar de alta paciente'), s('modificar_contacto', 'Modificar datos de contacto')] },
      { clave: 'app.agenda_de_citas', t: 'Agenda de citas', dfd: '1.0', submenus: [s('agenda_dia', 'Agenda del día'), s('agendar', 'Agendar o reagendar cita'), s('estado_cita', 'Confirmar, cancelar o marcar no asistió')] },
      { clave: 'app.recordatorios_y_recuperacion', t: 'Recordatorios y recuperación', dfd: '1.0', submenus: [s('consultar_recordatorios', 'Consultar recordatorios'), s('enviar_whatsapp', 'Enviar recordatorio por WhatsApp'), s('confirmar_envio', 'Confirmar envío'), s('abandono', 'Pacientes en abandono'), s('registrar_intento', 'Registrar intento de recuperación')] },
    ],
  },
  {
    bloque: 'Nutriólogo', submodulos: [
      { clave: 'app.recepcion_de_mercancia', t: 'Recepción de mercancía', dfd: '3.0', submenus: [s('cantidad_esperada', 'Consultar cantidad esperada'), s('capturar_productos', 'Capturar productos y cantidades'), s('capturar_lote', 'Capturar lote y caducidad'), s('evidencia', 'Tomar evidencia fotográfica'), s('mis_recepciones', 'Consultar mis recepciones'), s('corregir_recepcion', 'Corregir y reenviar recepción')] },
      { clave: 'app.conteo_semanal_y_solicitud', t: 'Conteo semanal y solicitud', dfd: '5.0', submenus: [s('mis_conteos', 'Consultar mis conteos y solicitudes'), s('registrar_conteo', 'Registrar conteo físico'), s('foto_producto', 'Tomar foto de cada producto'), s('armar_solicitud', 'Armar solicitud de mercancía'), s('modificar_solicitud', 'Modificar o cancelar solicitud'), s('corregir_conteo', 'Corregir y reenviar conteo')] },
    ],
  },
  { bloque: 'En segundo plano', submodulos: [{ clave: 'app.envio_y_sincronizacion', t: 'Envío y sincronización', dfd: '3.0 · 5.0', submenus: [sis('guardado_sin_senal', 'Guardado sin señal'), sis('reenvio_automatico', 'Reenvío automático')] }] },
];

export const BLOQUES_INVENTARIO = ['Catálogo de productos', 'Inventario', 'Compras', 'Reportes y dashboard', 'API'];
export const ROLES = { direccion: 'Dirección', coordinadora: 'Coordinadora', nutriologo: 'Nutriólogo', recepcionista: 'Recepcionista' };

// Submódulos de cada módulo que el usuario puede abrir (según sus permisos).
export function visibles(usuario) {
  const p = new Set(usuario.permisos || []);
  return MODULOS.map((m) => ({ ...m, submodulos: m.submodulos.filter((x) => p.has(x.clave)).map((x) => ({ ...x, submenus: x.submenus.filter((y) => !y.roles || y.roles.includes(usuario.rol)) })) }))
    .filter((m) => m.submodulos.length);
}
// Dirección consulta todo y solo captura en estos submódulos del Núcleo (lo mismo que valida el servidor).
export function soloConsulta(usuario, clave) {
  if (usuario.rol !== 'direccion') return false;
  return !['nucleo.inicio_de_sesion', 'nucleo.notificaciones', 'nucleo.usuarios_y_roles', 'nucleo.sucursales', 'nucleo.parametros_del_sistema', 'inventario.dashboard'].includes(clave);
}
