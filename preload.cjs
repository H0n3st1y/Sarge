// The only bridge between the app window and the main process.
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("sarge", {
  desktop: true,
  request: (method, path, body) => ipcRenderer.invoke("sarge:request", { method, path, body }),
  copy: (text) => ipcRenderer.invoke("sarge:copy", text),
});
