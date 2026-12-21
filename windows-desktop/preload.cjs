const { contextBridge } = require('electron');

contextBridge.exposeInMainWorld('amafarangaDesktop', {
  platform: 'windows',
  isDesktopApp: true,
});
