const { app, BrowserWindow, ipcMain, session, shell } = require('electron');
const { spawn } = require('child_process');
const http = require('http');
const net = require('net');
const path = require('path');

let autoUpdater = null;
try {
  ({ autoUpdater } = require('electron-updater'));
} catch {
  autoUpdater = null;
}

const ALLOWED_EXTERNAL_HOSTS = new Set([
  'statistics.gov.rw',
  'www.bnr.rw',
  'www.imf.org',
  'github.com',
]);

let mainWindow = null;
let serverProcess = null;
let lastUpdateStatus = { state: 'idle', currentVersion: app.getVersion() };
let updaterConfigured = false;

function sendUpdateStatus(payload) {
  lastUpdateStatus = {
    currentVersion: app.getVersion(),
    ...payload,
  };
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send('desktop:update-status', lastUpdateStatus);
  }
}

function formatUpdaterError(err) {
  const raw = String(err?.message || err || '');
  if (raw.includes('404') && (raw.includes('releases.atom') || raw.includes('github.com'))) {
    return 'GitHub Releases returned 404. Make the repository public (or configure a public releases repo) so automatic updates can download.';
  }
  if (raw.includes('ENOTFOUND') || raw.includes('ETIMEDOUT') || raw.includes('ECONNREFUSED')) {
    return 'Offline or unable to reach GitHub right now. Automatic updates will retry later.';
  }
  return raw.split('\n')[0].slice(0, 180) || 'Could not check for updates right now.';
}

function setupAutoUpdater() {
  if (updaterConfigured || !autoUpdater || !app.isPackaged) {
    return;
  }
  updaterConfigured = true;
  autoUpdater.autoDownload = true;
  autoUpdater.autoInstallOnAppQuit = true;
  autoUpdater.allowDowngrade = false;

  autoUpdater.on('checking-for-update', () => {
    sendUpdateStatus({ state: 'checking', message: 'Checking for updates...' });
  });

  autoUpdater.on('update-available', (info) => {
    sendUpdateStatus({
      state: 'available',
      version: info?.version || '',
      message: `Downloading update v${info?.version || 'latest'}...`,
    });
  });

  autoUpdater.on('update-not-available', () => {
    sendUpdateStatus({
      state: 'up-to-date',
      message: `Up to date (v${app.getVersion()})`,
    });
  });

  autoUpdater.on('download-progress', (progress) => {
    sendUpdateStatus({
      state: 'downloading',
      percent: Math.round(progress?.percent || 0),
      message: `Downloading update (${Math.round(progress?.percent || 0)}%)...`,
    });
  });

  autoUpdater.on('update-downloaded', (info) => {
    sendUpdateStatus({
      state: 'downloaded',
      version: info?.version || '',
      message: `Update v${info?.version || 'new'} is ready to install.`,
    });
  });

  autoUpdater.on('error', (err) => {
    sendUpdateStatus({
      state: 'error',
      message: formatUpdaterError(err),
    });
  });

  // Check shortly after startup, then every 30 minutes automatically
  setTimeout(() => {
    void autoUpdater.checkForUpdates().catch(() => {});
  }, 5000);

  setInterval(() => {
    void autoUpdater.checkForUpdates().catch(() => {});
  }, 30 * 60 * 1000);
}

ipcMain.handle('desktop:get-version', () => app.getVersion());

ipcMain.handle('desktop:check-updates', async () => {
  if (!app.isPackaged) {
    return {
      ok: false,
      state: 'dev',
      message: 'Auto-updates run in the installed Windows app.',
    };
  }
  if (!autoUpdater) {
    return {
      ok: false,
      state: 'error',
      message: 'Updater module is unavailable in this build.',
    };
  }
  if (process.env.PORTABLE_EXECUTABLE_FILE) {
    return {
      ok: false,
      state: 'portable',
      message: 'Install the Setup EXE once to enable silent automatic updates.',
    };
  }
  try {
    await autoUpdater.checkForUpdates();
    return { ok: true, ...lastUpdateStatus };
  } catch (err) {
    return {
      ok: false,
      state: 'error',
      message: formatUpdaterError(err),
    };
  }
});

ipcMain.on('desktop:install-update', () => {
  if (autoUpdater && app.isPackaged && lastUpdateStatus.state === 'downloaded') {
    setImmediate(() => {
      autoUpdater.quitAndInstall(false, true);
    });
  }
});

function isSafeExternalUrl(rawUrl) {
  try {
    const parsed = new URL(rawUrl);
    return (
      parsed.protocol === 'https:' &&
      ALLOWED_EXTERNAL_HOSTS.has(parsed.hostname)
    );
  } catch {
    return false;
  }
}

const PREFERRED_PORT = 47831;

function canUsePort(port) {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', () => resolve(false));
    srv.listen(port, '127.0.0.1', () => {
      srv.close(() => resolve(true));
    });
  });
}

function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      const port = typeof addr === 'object' && addr ? addr.port : 3000;
      srv.close(() => resolve(port));
    });
  });
}

async function getStablePort() {
  if (await canUsePort(PREFERRED_PORT)) {
    return PREFERRED_PORT;
  }
  return getFreePort();
}

function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  return new Promise((resolve, reject) => {
    const check = () => {
      const req = http.get(url, (res) => {
        res.resume();
        resolve();
      });
      req.on('error', () => {
        if (Date.now() - start > timeoutMs) {
          reject(new Error('Local Amafaranga server did not start in time.'));
        } else {
          setTimeout(check, 200);
        }
      });
      req.end();
    };
    check();
  });
}

function startEmbeddedServer(port) {
  const serverScript = app.isPackaged
    ? path.join(process.resourcesPath, 'server.mjs')
    : path.join(__dirname, 'bundle', 'server.mjs');

  const distDir = app.isPackaged
    ? path.join(process.resourcesPath, 'dist')
    : path.join(__dirname, 'bundle', 'dist');

  const child = spawn(process.execPath, [serverScript], {
    env: {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      NODE_ENV: 'production',
      HOST: '127.0.0.1',
      PORT: String(port),
      STATIC_DIST_DIR: distDir,
    },
    stdio: 'ignore',
    windowsHide: true,
  });

  child.on('exit', () => {
    serverProcess = null;
  });

  return child;
}

async function createWindow() {
  const port = await getStablePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  serverProcess = startEmbeddedServer(port);
  await waitForServer(baseUrl);

  mainWindow = new BrowserWindow({
    width: 1320,
    height: 840,
    minWidth: 960,
    minHeight: 640,
    title: 'Amafaranga — Personal Salary & Budget Manager',
    backgroundColor: '#000000',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (isSafeExternalUrl(url)) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  mainWindow.webContents.on('will-navigate', (event, targetUrl) => {
    try {
      const parsed = new URL(targetUrl);
      if (parsed.origin !== baseUrl) {
        event.preventDefault();
        if (isSafeExternalUrl(targetUrl)) {
          void shell.openExternal(targetUrl);
        }
      }
    } catch {
      event.preventDefault();
    }
  });

  try {
    await session.defaultSession.clearStorageData({
      storages: ['serviceworkers', 'cachestorage'],
    });
    await session.defaultSession.clearCache();
  } catch {
    // Non-fatal: continue loading updated local bundle
  }

  await mainWindow.loadURL(baseUrl);
  setupAutoUpdater();

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();
if (!gotSingleInstanceLock) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (mainWindow.isMinimized()) mainWindow.restore();
      mainWindow.focus();
    }
  });

  app.whenReady().then(() => {
    void createWindow();
  });

  app.on('before-quit', () => {
    if (serverProcess && !serverProcess.killed) {
      serverProcess.kill();
    }
  });

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') {
      app.quit();
    }
  });
}
