// Puente entre la ventana de configuración y el proceso principal (sin acceso directo a Node desde la página).
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('clidep', {
  leer: () => ipcRenderer.invoke('config:leer'),
  probarMysql: (conexion) => ipcRenderer.invoke('mysql:probar', conexion),
  instalar: (datos) => ipcRenderer.invoke('mysql:instalar', datos),
  alAvanzar: (fn) => ipcRenderer.on('mysql:avance', (_, t) => fn(t)),
  probarServidor: (url) => ipcRenderer.invoke('servidor:probar', url),
  guardar: (config) => ipcRenderer.invoke('config:guardar', config),
});
