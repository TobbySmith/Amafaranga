const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('amafarangaDesktop', {
  platform: 'windows',
  isDesktopApp: true,
  getVersion: () => ipcRenderer.invoke('desktop:get-version'),
  checkForUpdates: () => ipcRenderer.invoke('desktop:check-updates'),
  installUpdate: () => ipcRenderer.send('desktop:install-update'),
  onUpdateStatus: (callback) => {
    if (typeof callback !== 'function') return () => {};
    const handler = (_event, payload) => callback(payload);
    ipcRenderer.on('desktop:update-status', handler);
    return () => {
      ipcRenderer.removeListener('desktop:update-status', handler);
    };
  },
});
