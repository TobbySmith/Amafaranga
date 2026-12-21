const { execSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const desktopDir = path.resolve(__dirname, '..');
const rootDir = path.resolve(desktopDir, '..');
const bundleDir = path.join(desktopDir, 'bundle');

// 1. Build production Vite frontend (dist/)
console.log('[Amafaranga Windows] Building frontend...');
execSync('npm run build', { cwd: rootDir, stdio: 'inherit' });

// 2. Bundle Express + live Rwanda SSE server into a standalone ESM file
console.log('[Amafaranga Windows] Bundling Express backend server...');
fs.rmSync(bundleDir, { recursive: true, force: true });
fs.mkdirSync(bundleDir, { recursive: true });

const esbuildPath = require.resolve('esbuild', { paths: [rootDir] });
const esbuild = require(esbuildPath);

esbuild
  .build({
    entryPoints: [path.join(rootDir, 'server.ts')],
    bundle: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    external: ['vite'],
    banner: {
      js: "import { createRequire as __createRequire } from 'module'; const require = __createRequire(import.meta.url);",
    },
    outfile: path.join(bundleDir, 'server.mjs'),
  })
  .then(() => {
    // 3. Copy built dist/ assets into bundle/dist
    const srcDist = path.join(rootDir, 'dist');
    const outDist = path.join(bundleDir, 'dist');
    if (!fs.existsSync(srcDist)) {
      throw new Error('Frontend build output dist/ not found.');
    }
    fs.cpSync(srcDist, outDist, { recursive: true, force: true });
    console.log('[Amafaranga Windows] Bundle ready at windows-desktop/bundle');
  })
  .catch((err) => {
    console.error('[Amafaranga Windows] Bundle failed:', err);
    process.exit(1);
  });
