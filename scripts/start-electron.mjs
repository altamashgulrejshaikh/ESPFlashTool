import { spawn } from 'child_process';
import electron from 'electron';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

console.log('Waiting for Vite dev server to spin up...');
setTimeout(() => {
  console.log('Spawning Electron process...');
  const child = spawn(electron, [path.join(__dirname, '../dist-electron/main.cjs')], {
    stdio: 'inherit',
    env: process.env,
  });

  child.on('close', (code) => {
    process.exit(code || 0);
  });
}, 3000);
