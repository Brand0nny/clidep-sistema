# Sistema CLIDEP · versión 3

Escritorio y App móvil sobre una **API REST única** y la base MySQL del modelo físico (`bd/CLIDEP_MySQL.sql`), con un ETL que
alimenta el Dashboard y Power BI. La estructura del sistema es la del **diagrama de modularidad**: módulo → (bloque) → submódulo → submenú,
en el mismo orden y con los mismos nombres. Ningún módulo mezcla pantallas de otro.

| Módulo del diagrama | Escritorio | Servidor (rutas) |
|---|---|---|
| Núcleo común (6 submódulos) | menú *Núcleo común* | `servidor/modulos/nucleo` · `/api/nucleo` |
| Recepción (3) | menú *Recepción* | `servidor/modulos/recepcion` · `/api/recepcion` |
| Nutriólogos (5) | menú *Nutriólogos* | `servidor/modulos/nutriologos` · `/api/nutriologos` |
| Inventario (5 bloques, 17 submódulos) | menú *Inventario* | `servidor/modulos/inventario` · `/api/inventario` |
| App móvil (4 bloques) | cliente aparte en `/movil` | usa las rutas de los módulos dueños de los datos · `/api/app/menu` |

La navegación sale de un solo archivo, `cliente/src/mapa.js`, que es el diagrama convertido en datos. Cada rol ve solo los submódulos de su permiso
(`rol_permiso`; la clave del permiso es el submódulo). Los submenús que el diagrama marca con borde punteado y cursiva («lo hace el sistema solo»)
aparecen como enlaces al pie de la pantalla de su submódulo y explican qué hace el sistema y lo último que hizo. En cada formulario, el identificador va subrayado, los datos
derivados con borde punteado y lo que está por confirmar con la clínica en gris, igual que en el diagrama.

**Menos pantallas.** Los submenús que trabajan sobre un registro (modificar, dar de baja, confirmar, cancelar, aprobar…) y las altas siguen
en el diagrama y en los permisos, pero ya no son pantallas aparte: son botones de la pantalla de consulta de su mismo submódulo y se abren en
un panel lateral con el registro ya elegido. Solo quedan como pantallas las consultas (de 127 opciones a 44). La relación
«submenú → botón en tal pantalla» está en `cliente/src/acciones.js` (`ATAJOS` y `anfitriones()`); un enlace directo a uno de esos
submenús abre su pantalla con el panel encima.


## 1. Dos bases: la de la clínica y la de prueba

| Base | Para qué | Se crea con |
|---|---|---|
| **Clínica** (`clidep` + `clidep_dw`) | Los datos reales. Empieza con roles, permisos, sucursales, catálogo y parámetros, y una sola cuenta: el administrador (rol Dirección), que da de alta a los demás usuarios. | La configuración inicial del .exe o `npm run instalar-bd`. **Nunca se borra** salvo con `--reinstalar-operacion`. |
| **Prueba** (`clidep_prueba` + `clidep_prueba_dw`) | Datos ficticios para practicar y hacer demostraciones: pacientes, citas de hoy y mañana, movimientos, conteos. | Igual; se vuelve a crear cada vez que se instala. |

Al iniciar sesión (escritorio y App móvil) solo se escriben correo y contraseña: el servidor busca la cuenta primero en la base de la clínica y después en la de prueba, y la sesión queda atada a la base donde la encontró. En la de prueba aparece la etiqueta amarilla «Base de prueba» en la barra.
Cada sesión trabaja solo en su base (el servidor lo revisa en cada petición). La herramienta «Demostración: transacciones» (simular una falla
antes del COMMIT) y «Simular sin señal» de la App móvil **solo existen en la base de prueba**.

## 2. Instalar en la clínica con el .exe (recomendado)

1. En la computadora que será el **servidor**: instala **MySQL Server 8** (con su contraseña de `root`).
2. Genera el instalador una sola vez (en cualquier computadora con Windows e internet): doble clic en **`generar-exe.bat`**
   (necesita Node.js 20 o más reciente). Deja en `instaladores/`:
   - `Sistema-CLIDEP-Instalador-3.3.0.exe` (instala con accesos directos) y
   - `Sistema-CLIDEP-Portable-3.3.0.exe` (se abre sin instalar).
   Equivale a `npm install` y `npm run exe`.
3. Instala y abre el sistema. La primera vez pregunta cómo trabajará esa computadora:
   - **Esta computadora es el servidor**: pide la conexión a MySQL, la cuenta del administrador y si se instala la base de prueba; crea las bases
     y enciende el sistema. Si Windows pregunta por el firewall, permite el acceso en redes privadas.
   - **Conectarse a un servidor**: en las demás computadoras de la clínica; pide la dirección del servidor.
4. La dirección para las otras computadoras y para la App móvil está en el menú **Ayuda › Dirección para la App móvil y otras computadoras**
   del servidor, y también en el menú del usuario dentro del sistema («Dirección para la App móvil»). Ejemplo: `http://192.168.1.50:3000`.
5. Entra con la cuenta del administrador (el sistema reconoce solo que es de la base de la clínica) y da de alta, en Núcleo común, las direcciones y horarios de las sucursales y los usuarios
   (coordinadora, nutriólogos y recepcionistas).

La computadora servidor debe tener el sistema abierto para que las demás y la App móvil lo usen (al cerrarlo, avisa). Su configuración y las
fotos se guardan en `%APPDATA%\Sistema CLIDEP` (menú Ayuda › Carpeta de datos). La configuración se cambia en **Sistema › Configuración de conexión**.

## 3. App móvil (APK para Android)

1. En una computadora con **Android Studio** instalado (trae Java y el SDK de Android; ábrelo una vez para que termine de descargar el SDK):
   doble clic en **`generar-apk.bat`** (o `npm run apk`). Deja `instaladores/CLIDEP-App-movil-3.5.0.apk`.
2. Copia el APK al celular y ábrelo (Android pide permitir instalar apps de ese origen).
3. La primera vez la app pide la **dirección del servidor** (la del punto 2.4). El celular debe estar en la misma red Wi-Fi que el servidor,
   o el servidor debe estar en la nube.

El script crea el proyecto Capacitor en `movil-android/` y una **llave de firma** en `movil-android/llave/clidep-movil.jks`
(contraseña `clidep-movil`, o la de `CLIDEP_LLAVE_CONTRASENA`). Guárdala: las actualizaciones del APK deben firmarse con la misma llave.
La App móvil también funciona sin instalar, en el navegador del celular: `http://<servidor>:3000/movil`.

### App de demostración (CLIDEP Demo)

`npm run apk-demo` genera `instaladores/CLIDEP-App-demo-3.5.0.apk`: la misma App, pero **no se conecta al servidor de la clínica**.
Trae dentro el servidor del sistema (las mismas rutas y reglas) y una base **SQLite** (sql.js) con los datos de ejemplo de la base de prueba.
Sirve para enseñar la App sin red, sin MySQL y sin tocar datos reales.

- Se instala aparte de la App real (identificador `mx.clidep.demo`, nombre «CLIDEP Demo»); pueden convivir en el mismo celular.
- En la entrada se elige **Recepcionista** o **Nutrióloga** con un toque (cuentas de demostración, contraseña `clidep123`).
- Lo que se captura se guarda en el celular. Cada día empieza con datos nuevos, y en **Cuenta › Reiniciar la demostración** se regresa a los de ejemplo.
- `prueba/demo.js` revisa en GitHub que el servidor interno funcione con sql.js (`npm run prueba-demo` para correrla en tu computadora).

### Compilar el .exe y el APK en GitHub (sin instalar Node.js ni Android Studio)

El archivo `.github/workflows/compilar.yml` hace todo en los servidores de GitHub cada vez que se sube un cambio a `main`
(o a mano: pestaña **Actions › Compilar CLIDEP › Run workflow**). Corre tres trabajos:

| Trabajo | Qué hace | Resultado (sección «Artifacts» de la ejecución) |
|---|---|---|
| Pruebas del sistema (MySQL 8) | Crea las dos bases en un MySQL 8 real, arranca el servidor y corre `prueba/transacciones.js`, `prueba/escenarios.js` y `prueba/demo.js` | Verde si todo pasó |
| Instalador de Windows (.exe) | `npm run exe` en Windows | `Sistema-CLIDEP-Windows` (instalador y portable) |
| App móvil (.apk) | `npm run apk` y `npm run apk-demo` con Java 17 y el SDK de Android | `CLIDEP-App-movil`, `CLIDEP-App-demo` y, la primera vez, `llave-de-firma-GUARDALA` |

1. Crea un repositorio **privado** vacío en GitHub.
2. Sube el **contenido** de la carpeta `clidep-sistema` (no la carpeta misma), de modo que `.github`, `servidor`, `cliente` y `package.json`
   queden en la raíz del repositorio. Con el navegador: **Add file › Upload files**, arrastra todo y **Commit changes**.
3. En **Actions** espera a que los tres trabajos terminen en verde (unos 10 minutos) y descarga los artifacts (vienen en .zip).

La primera ejecución crea una llave de firma nueva y la deja como artifact `llave-de-firma-GUARDALA`. Para que los siguientes APK se
instalen encima del anterior sin desinstalarlo, guárdala como secreto del repositorio (**Settings › Secrets and variables › Actions**):
`CLIDEP_LLAVE_BASE64` = el archivo `clidep-movil.jks` en base64 (en PowerShell:
`[Convert]::ToBase64String([IO.File]::ReadAllBytes("clidep-movil.jks")) | Set-Clipboard`) y, si la cambiaste, `CLIDEP_LLAVE_CONTRASENA`.

## 4. Usar sin el .exe (desarrollo o servidor en la nube)

```bash
npm install
copy .env.ejemplo .env           # en Windows;  cp .env.ejemplo .env  en Mac/Linux  → pon tu contraseña de MySQL
npm run instalar-bd              # crea la base de la clínica si no existe (pide la cuenta del administrador) y la de prueba
npm start                        # http://localhost:3000   ·   App móvil: http://localhost:3000/movil
npm run escritorio               # la misma aplicación de escritorio del .exe, sin empaquetar
```

Opciones de `instalar-bd`: `-- --solo-prueba` (solo vuelve a crear la de prueba), `-- --sin-prueba`, `-- --reinstalar-operacion`
(borra la de la clínica; pide escribir BORRAR). En un servidor en la nube pon `URL_PUBLICA` en `.env` para que el sistema muestre esa
dirección a la App móvil.

### Servidor en la nube (un comando)

En un servidor Ubuntu 22.04 o 24.04 (DigitalOcean, AWS Lightsail…) con un dominio que ya apunte a su IP:

```bash
sudo git clone https://github.com/Brand0nny/clidep-sistema.git /opt/clidep
cd /opt/clidep && sudo bash scripts/nube/instalar-servidor.sh sistema.clidep.mx
```

El script instala MySQL, Node.js 20 y Caddy; crea un usuario de MySQL propio (no usa root) y el `.env`; crea las bases (pide la cuenta
del administrador); deja el sistema como servicio que arranca solo; activa HTTPS con certificado automático; cierra el firewall
(solo SSH, 80 y 443: MySQL no queda expuesto) y programa un respaldo cada noche. Se puede volver a correr sin perder datos.
`--simular` muestra lo que haría sin cambiar nada; `--sin-prueba` no crea la base de prueba. En GitHub, el trabajo
«Instalación en un servidor Ubuntu (nube)» lo prueba completo en cada cambio, con respaldo y restauración.

| Tarea | Comando |
|---|---|
| Respaldo ahora (la base de la clínica y las fotos, se guardan 14 días en `/var/clidep/respaldos`) | `sudo DIR_SISTEMA=/opt/clidep clidep-respaldo` |
| Regresar a un respaldo (pide escribir RESTAURAR y antes respalda cómo estaba) | `sudo bash scripts/nube/restaurar.sh /var/clidep/respaldos/clidep_<fecha>.sql.gz [fotos_<fecha>.tgz]` |
| Actualizar a la última versión de GitHub (respalda antes) | `sudo bash scripts/nube/actualizar.sh` |
| Ver el registro del sistema | `journalctl -u clidep -f` |

Las computadoras de las sucursales instalan el .exe y eligen **Conectarse a un servidor** con `https://sistema.clidep.mx`; la App
móvil usa la misma dirección. Copia los respaldos fuera del servidor con regularidad (por ejemplo a almacenamiento S3).

**Base de datos administrada** (DigitalOcean Managed MySQL, AWS RDS…) en lugar de MySQL en el mismo servidor: estas bases exigen
conexión cifrada. Pon en `.env` `DB_SSL=1` y en `DB_SSL_CA` la ruta del certificado que da el proveedor en su panel; el sistema
comprueba con él que se conecta a la base correcta. Todas las tablas tienen llave primaria y no hay disparadores ni funciones
almacenadas, como piden esos servicios. `prueba/ssl.js` revisa en GitHub la conexión cifrada.

Cuentas de la **base de prueba** (contraseña `clidep123`):

| Rol | Correo | Escritorio | App móvil |
|---|---|---|---|
| Recepcionista (Apodaca 1) | mariana.lopez@clidep.mx | Recepción | Agenda de hoy, Recordatorios, Pacientes |
| Nutrióloga (Apodaca 1) | daniela.garza@clidep.mx | Nutriólogos, Inventario (Existencias, Lotes, Movimientos de su sucursal) | Llegó mercancía, Conteo del sábado |
| Coordinadora | coordinacion@clidep.mx | Inventario completo y sus pendientes | Solo inicio de sesión |
| Dirección | direccion@clidep.mx | Todo; captura solo en Núcleo común, el resto lo consulta | Todos los bloques |

Cada rol empieza en la pantalla de su día: la recepcionista en la Agenda del día, la nutrióloga en Citas del día, la coordinadora
en sus pendientes (entregas por validar, ajustes con su foto, solicitudes y productos en crítico, cada uno con su botón) y avisos y dirección en el Dashboard. Cuando un paso suele seguir a otro (dar de alta un
paciente → agendar su cita; abrir consulta → mediciones → aplicar dosis → cerrar), el panel lateral lo ofrece abajo en «Continuar con».
En la App móvil, la entrega del lunes se revisa como una remisión (producto por producto, con las fotos de la caja arriba) y el conteo
del sábado lleva la cámara en cada producto; la entrega no se envía sin al menos una foto ni sin lote y caducidad de los medicamentos.

Recorrido del escritorio: la **barra** tiene el logotipo, el buscador de pacientes, la campana de avisos y el menú del usuario;
debajo, la **franja de módulos rectores** del rol: cada uno abre un menú desplegable con sus submódulos (en Inventario, agrupados por
bloque); se usa con ratón o teclado (Enter o flecha abajo abre, flechas recorren, Escape cierra). Arriba del título se ve en qué módulo y
submódulo se está. Bajo el título, los **botones redondos** cambian entre las pantallas del
submódulo, y lo que hace el sistema solo aparece como enlace al pie. `Ctrl K` busca cualquier opción por nombre. En las tablas, cada fila
trae su acción más común como botón y las demás en «⋯»; las altas y otras acciones están en los botones del encabezado. Todas se abren en
un panel lateral que se cierra solo al guardar. La letra es Atkinson Hyperlegible Next (licencia OFL, incluida en `cliente/fuentes`, sin
depender de internet).

La App móvil tiene abajo una pestaña por submódulo del rol (recepcionista: Agenda, Pacientes y Recordar; nutrióloga: Entrega y Conteo)
y los submenús del diagrama son acciones dentro de cada pestaña (la tabla `DIAGRAMA` de `cliente/src/movil/App.jsx` dice dónde quedó
cada uno). La agenda es un horario del día con la línea de «Ahora»; lo que falta hacer (cita sin confirmar, recordatorio por mandar,
paciente sin llamar, producto sin revisar) va marcado con amarillo de marcatextos, y cada renglón trae «Llamar», confirmar o «Mandar» por
WhatsApp a la mano. El aviso de señal solo aparece cuando no hay señal o hay capturas guardadas en el celular.

El logotipo de CLIDEP (`recursos/marca/clidep-marca.svg`, trazado del logo de la clínica) se usa en el escritorio, en la App móvil y en
los íconos del .exe y del APK.

## 5. Cómo se garantiza que el sistema es transaccional

Toda operación que escribe pasa por `transaccion()` (`servidor/bd.js`):

1. `SET TRANSACTION ISOLATION LEVEL READ COMMITTED` y `START TRANSACTION`.
2. Las filas que se van a modificar se **bloquean** con `SELECT … FOR UPDATE` (existencias, consulta, recepción, ajuste, nutriólogo al agendar), siempre en el mismo orden para evitar interbloqueos.
3. Se ejecutan todas las sentencias: movimiento, renglones por lote, subtipo (entrada, salida o ajuste), actualización del stock, avisos y bitácora.
4. **COMMIT** si todo salió bien; **ROLLBACK** ante cualquier error (regla del negocio, restricción de la base, falla de conexión). Si MySQL detecta un interbloqueo, la transacción completa se repite hasta 3 veces.

Además:

- La base hace cumplir las reglas con sus 61 llaves foráneas y 76 restricciones `CHECK`. La API traduce esos errores a mensajes claros.
- **Ningún módulo escribe en las tablas de otro** (diagrama de dependencias): Nutriólogos pide la salida de stock a Inventario · *API de integración* y el registro de accesos a Núcleo común · *Bitácora de acceso*; Inventario pide los avisos a Núcleo común · *Notificaciones*. Esas llamadas ocurren **dentro de la misma transacción**, así la aplicación y su salida (o la validación y su entrada) se guardan juntas o no se guarda ninguna.
- **Solo Inventario cambia el stock**, y siempre con un movimiento (lote que vence primero).
- Las capturas del celular llevan `uuid_cliente`: si un envío se repite, la API devuelve el registro existente en lugar de duplicarlo.
- **La App funciona sin señal**: abre con la sesión guardada (dura 30 días en el celular), usa la última copia de lo que consultó (entrega esperada, plantilla del conteo, agenda), guarda las capturas y sus fotos en el celular (las fotos en IndexedDB) y las envía solas al volver la señal. Si la sesión venció, lo pendiente espera al siguiente inicio de sesión; si entra otra persona en ese celular, no se envía con su cuenta.
- **Sesiones**: la clave que las firma se genera al azar si no se define `JWT_SECRETO` (se guarda en `datos/clave-sesiones.txt`). Una cuenta dada de baja, o con otro rol o sucursal, deja de valer en ese momento.
- **Herramienta de demostración** (se abre desde la etiqueta «Base de prueba» de la barra; no es un módulo del sistema y solo aparece en la base de prueba): muestra cada transacción con su resultado y permite «Simular una falla en la siguiente operación» justo antes del COMMIT. La falla simulada nunca puede tocar la base de la clínica.

Prueba automática de todo esto contra tu MySQL (con el servidor encendido, en otra terminal):

```bash
npm run prueba
```

Trabaja en la base de prueba y revisa 59 puntos: que la base de la clínica y la de prueba estén separadas (las cuentas y sesiones de una no sirven en la otra, y la simulación de fallas no existe en la de la clínica), permisos por submódulo, menú de la App móvil, cita → consulta → aplicación con su salida por la API de integración, reglas del diagrama (eliminar paciente, alta de producto y de producto en la sucursal, baja con o sin historial), ROLLBACK completo, 8 ventas simultáneas, merma, conteo, ajustes, solicitud, recepción, reenvíos sin duplicar, ETL, dashboard, y al final que **el stock de cada existencia sea igual a la suma de sus movimientos**. Después corre `prueba/escenarios.js`, con días reales de trabajo: entrega con faltante devuelta y corregida, paciente nuevo sin cita hasta su primera dosis, cambio de dosis, dos recepcionistas apartando el mismo horario a la vez, recordatorios por WhatsApp, recuperación de pacientes, conteo devuelto y ajustes aprobados o rechazados, y seguridad por sucursal (una nutrióloga de otra sucursal no ve nada de Apodaca 1, una cuenta dada de baja deja de entrar en ese momento). Agrega registros a la base de prueba; después puedes reinstalarla con `npm run instalar-bd -- --solo-prueba`. Para revisar la parte de la base de la clínica, define `ADMIN_CORREO` y `ADMIN_CONTRASENA` antes de correrla.

## 6. Flujo de datos (ETL) y dashboard

`servidor/etl/etl.js` pasa la operación de cada base a su esquema de reportes (`clidep` → `clidep_dw` y `clidep_prueba` → `clidep_prueba_dw`):

1. **Extraer**: todas las consultas en una transacción de solo lectura con instantánea consistente (`START TRANSACTION WITH CONSISTENT SNAPSHOT, READ ONLY`), así todo corresponde al mismo instante.
2. **Transformar**: fechas y semana, signo de cada movimiento en el stock, semáforo de existencias, tipo de paciente, sucursal del paciente.
3. **Cargar**: una transacción reemplaza dimensiones y hechos. Si falla, ROLLBACK y el dashboard conserva la última carga buena.

Corre al iniciar el servidor, cada `ETL_MINUTOS` minutos y con el botón «Actualizar ahora (ETL)» de Inventario › Dashboard › Indicadores para el propietario. Cada ejecución queda en `clidep_dw.etl_ejecucion`.
El submódulo **Dashboard** (bloque Reportes y dashboard de Inventario, DFD 7.0) lee solo `clidep_dw` y muestra al corte de qué hora están los datos y cuántos movimientos faltan por cargar.

## 7. Power BI

Conecta Power BI a **`clidep_dw`** (no a `clidep`; para practicar, a `clidep_prueba_dw`): *Obtener datos › Base de datos MySQL*, servidor `localhost` (o la dirección del servidor), base `clidep_dw`, y carga las tablas `dim_*` y `hecho_*`. Ya están transformadas, así que no hacen falta consultas SQL.

Relaciones (uno a varios, dirección única):

| Desde | Hacia |
|---|---|
| `dim_fecha[fecha]` | `fecha` de `hecho_movimiento`, `hecho_cita`, `hecho_aplicacion`, `hecho_recepcion`, `hecho_conteo` |
| `dim_sucursal[id_sucursal]` | `id_sucursal` de todos los hechos |
| `dim_producto[id_producto]` | `id_producto` de `hecho_movimiento`, `hecho_aplicacion`, `hecho_recepcion`, `hecho_conteo`, `hecho_existencia` |

Medidas de ejemplo:

```DAX
Citas = CALCULATE ( COUNTROWS ( hecho_cita ), hecho_cita[estado] <> "cancelada" )
Aplicaciones = COUNTROWS ( hecho_aplicacion )
Ventas = CALCULATE ( DISTINCTCOUNT ( hecho_movimiento[id_movimiento] ), hecho_movimiento[motivo] = "venta" )
Productos en crítico = CALCULATE ( COUNTROWS ( hecho_existencia ), hecho_existencia[semaforo] = "critico" )
Recepciones con diferencia = CALCULATE ( DISTINCTCOUNT ( hecho_recepcion[id_recepcion] ), hecho_recepcion[diferencia] <> 0 )
```

Para la relación semanal usa `dim_fecha[semana_inicio]` en el eje. Después de operar en el sistema: «Actualizar ahora (ETL)» y en Power BI **Inicio › Actualizar**.

## 8. Guion sugerido para la demo (10 minutos, en la base de prueba)

1. **Recepcionista** · Recepción › Pacientes › *Consultar pacientes*: en la fila de un paciente, botón **Agendar cita** (panel lateral; la API rechaza horarios encimados). En Agenda de citas › *Agenda del día*, botón **Confirmar** de la fila.
2. **Nutrióloga** · Nutriólogos › Consulta y mediciones › *Citas del día*: en la fila, **Abrir consulta** → **Mediciones** → «⋯» › *Comparar con la anterior*. Aplicación de inyectables › botón **Aplicar dosis**. Luego *Salida a Inventario* (automático) muestra el movimiento que registró Inventario por la API de integración y el stock que quedó.
3. **Atomicidad** · «Demostración: transacciones» → *Simular una falla* y registra una venta en Inventario › Movimientos › botón **Registrar salida por venta**: ROLLBACK y el stock no cambia. Repite sin la falla: COMMIT.
4. **App móvil** (nutrióloga) · Cuenta › Envíos guardados en el celular: activa *Simular sin señal* → pestaña Conteo: cuenta, *Siguiente: pedir mercancía* → *Enviar conteo*: queda guardado en el celular. Desactiva *Sin señal*: se reenvía solo y no se duplica.
5. **Coordinadora** · Inventario › Conteo semanal › *Cierre del sábado*: fila › **Diferencias** → Ajustes y aprobación › fila › **Revisar** (aprobar o rechazar) → Solicitudes de mercancía › fila › **Revisar** (confirmar). En la App, la nutrióloga captura la entrega y la coordinadora la valida en Compras › Recepción de mercancía › fila › **Revisar**.
6. **Dashboard** · Inventario › Dashboard › *Indicadores para el propietario*: «N movimientos sin cargar» → *Actualizar ahora (ETL)* → los indicadores reflejan la operación. En Power BI, Actualizar.


## 9. Notas

**Sucursales.** Las dos bases traen las siete sucursales de la clínica: Apodaca 1, Apodaca 2, Apodaca 3, San Nicolás, Escobedo,
Cumbres y Mitras. Apodaca 1 es la que antes aparecía como Medical. En la base de prueba solo Apodaca 1 tiene datos: todo el personal, los
pacientes, citas y consultas, y el inventario completo (conteos, movimientos, solicitudes y entregas). Al iniciar, el servidor renombra
Medical a Apodaca 1 y agrega las sucursales que falten en una base instalada con una versión anterior.

**Folio del paciente.** Al dar de alta a un paciente se le asigna un folio (`CLD-00045`), que es también el de su expediente. Todas las
búsquedas de pacientes (barra, Consultar pacientes, expediente, protocolo, historial y App móvil) aceptan el folio completo, sin guion o
solo el número (hasta 5 cifras); el nombre completo en cualquier orden y sin importar acentos («lucia salinas» encuentra a Lucía Salinas);
o el teléfono (6 cifras o más). Las bases instaladas antes reciben su folio al iniciar el servidor.


**Mediciones de la consulta.** El nutriólogo registra peso, estatura, % de grasa, % de músculo y grasa visceral (los datos de la báscula de
bioimpedancia; peso y % de músculo venían del borrador de interfaces). El IMC es derivado: el sistema lo calcula con peso y estatura y muestra
su clasificación de la OMS; no se guarda. Si el paciente ya tiene una medición anterior, la estatura se llena sola. Al iniciar, el servidor
agrega las columnas nuevas a las bases instaladas con una versión anterior (`servidor/actualizar-esquema.js`), sin tocar sus datos.

**Primera consulta guiada.** Cuando el paciente no tiene consultas anteriores, la fila dice «Primera consulta» y, al abrirla, el panel pasa
directo a las mediciones y muestra los pasos 1 Mediciones, 2 Expediente (alergias, padecimientos, tipo de sangre), 3 Protocolo y
4 Dosis y cierre. La base de prueba trae un paciente nuevo por nutriólogo con cita hoy a las 12:30 para practicarla.


- Las fotos (evidencia de la entrega y fotos del conteo) se guardan en `datos/fotos/` (con el .exe, en `%APPDATA%\Sistema CLIDEP\fotos`, o en `DIR_FOTOS`); la base solo guarda la dirección.
- *Exportar a PDF o Excel*: Excel descarga un `.xlsx` real (resumen y movimientos); PDF abre la impresión del sistema (Guardar como PDF).
- Los datos «por confirmar» con la clínica (cantidad de consumibles por aplicación, stock máximo, punto de reorden, canal de captación, convenio, número de serie, resultado del intento) siguen marcados así en las pantallas.
- «Ir a…» (`Ctrl K`) también encuentra los submenús que son botones («Modificar usuario · botón en Consultar usuarios») y abre su pantalla con el panel.
- La paleta está en `cliente/src/estilos.css` y `cliente/src/movil/movil.css` (`--berenjena`, `--marca` y `--marca-profundo`).
- La letra (Instrument Sans, e IBM Plex Mono para los identificadores) se descarga de Google Fonts; sin internet se usa Inter o la letra del sistema y todo funciona igual.
