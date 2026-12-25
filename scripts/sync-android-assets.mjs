import fs from 'node:fs';
import path from 'node:path';

const root = process.cwd();
const distDir = path.join(root, 'dist');
const publicDir = path.join(root, 'app/src/main/assets/public');
const assetsConfigPath = path.join(root, 'app/src/main/assets/capacitor.config.json');
const rootConfigPath = path.join(root, 'capacitor.config.json');

if (!fs.existsSync(distDir)) {
  console.error('dist/ folder not found. Run "npm run build" first.');
  process.exit(1);
}

fs.mkdirSync(publicDir, { recursive: true });

// Preserve cordova.js / cordova_plugins.js while refreshing built web bundles
for (const entry of fs.readdirSync(publicDir)) {
  if (entry === 'cordova.js' || entry === 'cordova_plugins.js') continue;
  fs.rmSync(path.join(publicDir, entry), { recursive: true, force: true });
}

fs.cpSync(distDir, publicDir, { recursive: true, force: true });

if (fs.existsSync(rootConfigPath)) {
  fs.copyFileSync(rootConfigPath, assetsConfigPath);
}

console.log('Synced dist/ and capacitor.config.json to app/src/main/assets/');
