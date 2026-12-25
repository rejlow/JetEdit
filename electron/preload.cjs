/** Bridge for the renderer: receives `jetedit://auth-callback...` links. */

const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("jetedit", {
  onDeepLink(callback) {
    ipcRenderer.on("jetedit:deep-link", (_event, url) => callback(String(url)));
  },
});
