const { app, BrowserWindow, session, shell } = require('electron');
const { spawn } = require('child_process');
const http = require('http');
const net = require('net');
const path = require('path');

const ALLOWED_EXTERNAL_HOSTS = new Set([
  'statistics.gov.rw',
  'www.bnr.rw',
  'www.imf.org',
]);

let mainWindow = null;
let serverProcess = null;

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
