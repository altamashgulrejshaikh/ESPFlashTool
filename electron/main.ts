import { app, BrowserWindow, ipcMain, dialog } from 'electron';
import path from 'path';
import fs from 'fs';
import { exec, spawn, ChildProcess } from 'child_process';

// esbuild CJS bundles inject __dirname at runtime
declare const __dirname: string;

let mainWindow: BrowserWindow | null = null;

const isDev = process.env.NODE_ENV === 'development' || !app.isPackaged;

// ─── Logging ───────────────────────────────────────────────────────────────
function logToFile(message: string) {
  try {
    const logDir = app.getPath('userData');
    if (!fs.existsSync(logDir)) fs.mkdirSync(logDir, { recursive: true });
    const logPath = path.join(logDir, 'app.log');
    fs.appendFileSync(logPath, `[${new Date().toISOString()}] ${message}\n`, 'utf8');
  } catch (e) {
    console.error('log write failed', e);
  }
}

// ─── Window ────────────────────────────────────────────────────────────────
function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1200,
    height: 800,
    minWidth: 800,
    minHeight: 600,
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  if (!isDev) mainWindow.setMenuBarVisibility(false);

  if (isDev) {
    mainWindow.loadURL('http://localhost:5173');
    mainWindow.webContents.openDevTools();
  } else {
    // app.getAppPath() always resolves correctly inside ASAR packages
    mainWindow.loadFile(path.join(app.getAppPath(), 'dist', 'index.html'));
  }

  mainWindow.once('ready-to-show', () => mainWindow?.show());
  mainWindow.on('closed', () => { mainWindow = null; });
}

// ─── esptool resolution ────────────────────────────────────────────────────
// Priority (mirrors the reference Python script on Windows):
//   1. `esptool`           – installed via pip, available on PATH as a CLI tool
//   2. `python -m esptool` – pip installed but only importable, not on PATH as CLI
//   3. `python3 -m esptool`/ `py -m esptool` – alternate python launchers
interface EsptoolInfo {
  cmd: string;          // the executable to spawn  e.g. 'esptool' or 'python'
  args: string[];       // prefix args            e.g. [] or ['-m','esptool']
  majorVersion: number; // e.g. 5 for esptool v5.x, 4 for v4.x
  ok: boolean;
  error?: string;
}

let cachedEsptool: EsptoolInfo | null = null;

function parseEsptoolMajor(stdout: string): number {
  const m = stdout.match(/esptool(?:\.py)?\s+v?(\d+)/i) || stdout.match(/^(\d+)\.\d+/m);
  return m ? parseInt(m[1], 10) : 4;
}

async function resolveEsptool(): Promise<EsptoolInfo> {
  if (cachedEsptool?.ok) return cachedEsptool;

  // 1. Try direct `esptool` CLI (what the reference script uses on Windows)
  const directVer = await new Promise<{ ok: boolean; major: number }>((resolve) => {
    exec('esptool version', (err, stdout) => {
      if (!err && stdout.toLowerCase().includes('esptool')) {
        resolve({ ok: true, major: parseEsptoolMajor(stdout) });
      } else {
        resolve({ ok: false, major: 4 });
      }
    });
  });
  if (directVer.ok) {
    logToFile(`esptool resolved: direct CLI (v${directVer.major})`);
    cachedEsptool = { cmd: 'esptool', args: [], majorVersion: directVer.major, ok: true };
    return cachedEsptool;
  }

  // 2. Try python launchers with -m esptool
  for (const py of ['python', 'python3', 'py']) {
    const pyVer = await new Promise<{ ok: boolean; major: number }>((resolve) => {
      exec(`${py} -m esptool version`, (err, stdout) => {
        if (!err && stdout.toLowerCase().includes('esptool')) {
          resolve({ ok: true, major: parseEsptoolMajor(stdout) });
        } else {
          resolve({ ok: false, major: 4 });
        }
      });
    });
    if (pyVer.ok) {
      logToFile(`esptool resolved: ${py} -m esptool (v${pyVer.major})`);
      cachedEsptool = { cmd: py, args: ['-m', 'esptool'], majorVersion: pyVer.major, ok: true };
      return cachedEsptool;
    }
  }

  logToFile('esptool not found on PATH');
  return {
    cmd: '', args: [], majorVersion: 4, ok: false,
    error: 'esptool not found.\nInstall it with:  pip install esptool\nThen restart the application.',
  };
}

// ─── IPC: check-esptool ────────────────────────────────────────────────────
ipcMain.handle('check-esptool', async () => {
  const info = await resolveEsptool();
  logToFile(`check-esptool result: ok=${info.ok} cmd=${info.cmd} v=${info.majorVersion}`);
  if (!info.ok) return { ok: false, error: info.error };
  return { ok: true, cmd: info.cmd };
});

// ─── IPC: flash-id (chip detection before flash – mirrors get_flash_size()) ─
ipcMain.handle('flash-id', async (_event, portName: string) => {
  const info = await resolveEsptool();
  if (!info.ok) return { ok: false, error: info.error };

  const flashIdCmd = info.majorVersion >= 5 ? 'flash-id' : 'flash_id';
  const args = [...info.args, '--port', portName, flashIdCmd];
  logToFile(`flash_id: ${info.cmd} ${args.join(' ')}`);

  return new Promise<{ ok: boolean; output?: string; error?: string }>((resolve) => {
    exec(`${info.cmd} ${args.map(a => `"${a}"`).join(' ')}`, (err, stdout, stderr) => {
      const output = (stdout + '\n' + stderr).trim();
      logToFile(`flash_id output: ${output}`);
      if (err && !output.toLowerCase().includes('flash')) {
        resolve({ ok: false, error: output || err.message });
      } else {
        resolve({ ok: true, output });
      }
    });
  });
});


// ─── Fast PnP Metadata Cache ──────────────────────────────────────────────
const pnpMetadataCache = new Map<string, {
  displayName: string;
  vendorId: string;
  productId: string;
  serialNumber: string;
  manufacturer: string;
}>();
let isPnpQueryRunning = false;

function refreshPnpMetadata() {
  if (isPnpQueryRunning) return;
  isPnpQueryRunning = true;
  const wmiQuery = `Get-CimInstance Win32_PnPEntity -ErrorAction SilentlyContinue | Where-Object { $_.Caption -match 'COM\\d+' } | Select-Object Caption, DeviceID, Manufacturer | ConvertTo-Json -Compress`;
  const wmiB64 = Buffer.from(wmiQuery, 'utf16le').toString('base64');
  exec(`powershell -NoProfile -ExecutionPolicy Bypass -EncodedCommand ${wmiB64}`, (err, stdout) => {
    isPnpQueryRunning = false;
    if (err || !stdout.trim()) return;
    try {
      const output = stdout.trim();
      const m = output.match(/([{\[][\s\S]*[}\]])/);
      const parsed = JSON.parse(m ? m[1] : output);
      const rows = Array.isArray(parsed) ? parsed : [parsed];
      rows.forEach((wmi: any) => {
        const caption = wmi.Caption || '';
        const mCom = caption.match(/\((COM\d+)\)/i);
        if (!mCom) return;
        const portName = mCom[1].toUpperCase();
        const devId = wmi.DeviceID || '';
        const mVid = devId.match(/VID_([0-9A-Fa-f]{4})/i);
        const mPid = devId.match(/PID_([0-9A-Fa-f]{4})/i);
        const parts = devId.split('\\');
        pnpMetadataCache.set(portName, {
          displayName: caption.split(' (COM')[0] || caption,
          vendorId: mVid ? mVid[1].toUpperCase() : '',
          productId: mPid ? mPid[1].toUpperCase() : '',
          serialNumber: parts.length > 2 ? parts[parts.length - 1] : '',
          manufacturer: wmi.Manufacturer || 'Unknown',
        });
      });
      // Notify window if new metadata was discovered
      mainWindow?.webContents.send('pnp-metadata-updated');
    } catch (_) {}
  });
}

// Initial warm-up of PnP cache
setTimeout(refreshPnpMetadata, 500);

// ─── IPC: list-ports (sub-millisecond registry-based, non-blocking) ────────
ipcMain.handle('list-ports', async () => {
  // 1. Read active COM ports from registry (near-instant: 5-10ms)
  const registryPorts: string[] = await new Promise((resolve) => {
    exec('reg query HKLM\\HARDWARE\\DEVICEMAP\\SERIALCOMM', (error, stdout) => {
      if (error) { resolve([]); return; }
      const found: string[] = [];
      for (const line of stdout.split('\n')) {
        const m = line.match(/\s+REG_SZ\s+(COM\d+)/i);
        if (m) found.push(m[1].toUpperCase());
      }
      resolve(found);
    });
  });

  if (registryPorts.length === 0) return [];

  let needsPnpRefresh = false;
  const result = registryPorts.map((port) => {
    const cached = pnpMetadataCache.get(port);
    if (!cached) needsPnpRefresh = true;
    return {
      portName: port,
      displayName: cached?.displayName || `Serial Device (${port})`,
      vendorId: cached?.vendorId || '',
      productId: cached?.productId || '',
      serialNumber: cached?.serialNumber || '',
      manufacturer: cached?.manufacturer || 'Generic USB-to-UART',
      status: 'OK',
    };
  });

  // If a new port was plugged in, refresh PnP in background without blocking
  if (needsPnpRefresh) {
    refreshPnpMetadata();
  }

  return result;
});

// ─── Active flash processes (keyed by portName) ───────────────────────────
const flashProcesses = new Map<string, ChildProcess>();

// Map UI ChipType to esptool --chip argument
function mapChipToEsptoolArg(chipType?: string): string {
  switch ((chipType || '').toUpperCase()) {
    case 'ESP8266':
      return 'esp8266';
    case 'ESP32-S3':
    case 'ESP32S3':
      return 'esp32s3';
    case 'ESP32-C3':
    case 'ESP32C3':
      return 'esp32c3';
    case 'ESP32-C6':
    case 'ESP32C6':
      return 'esp32c6';
    case 'ESP32':
      return 'esp32';
    default:
      return 'auto';
  }
}

// ─── IPC: flash-device ────────────────────────────────────────────────────
// Mirrors: esptool --chip <chip> --port COMx --baud N --before default-reset --after hard-reset
//          write-flash [--erase-all] [--flash-size detect] -z 0xADDR file.bin ...
ipcMain.handle('flash-device', async (_event, payload: {
  portName: string;
  baudRate: number;
  eraseAll: boolean;
  autoReset?: boolean;
  chipType?: string;
  files: Array<{ path: string; address: string }>;
}) => {
  const { portName, baudRate, eraseAll, autoReset = true, chipType, files } = payload;
  const esptoolChip = mapChipToEsptoolArg(chipType);
  logToFile(`flash-device: port=${portName} chip=${esptoolChip} baud=${baudRate} eraseAll=${eraseAll} autoReset=${autoReset}`);

  const info = await resolveEsptool();
  if (!info.ok) {
    return { ok: false, error: info.error || 'esptool not available' };
  }

  // Kill any existing flash process for this port
  if (flashProcesses.has(portName)) {
    try { flashProcesses.get(portName)!.kill(); } catch (_) { }
    flashProcesses.delete(portName);
  }

  const isV5 = info.majorVersion >= 5;
  const beforeReset = isV5 ? 'default-reset' : 'default_reset';
  const afterReset = autoReset
    ? (isV5 ? 'hard-reset' : 'hard_reset')
    : (isV5 ? 'no-reset' : 'no_reset');
  const writeCmd = isV5 ? 'write-flash' : 'write_flash';

  const args = [
    ...info.args,            // e.g. ['-m', 'esptool'] or []
    '--chip', esptoolChip,
    '--port', portName,
    '--baud', String(baudRate),
    '--before', beforeReset,
    '--after', afterReset,
    writeCmd,
  ];

  if (eraseAll) args.push('--erase-all');
  if (esptoolChip === 'esp8266') {
    args.push('--flash-size', 'detect');
  }
  args.push('-z'); // compressed write

  for (const f of files) {
    args.push(f.address, f.path);
  }

  const fullCmd = `${info.cmd} ${args.join(' ')}`;
  logToFile(`Spawning: ${fullCmd}`);

  return new Promise<{ ok: boolean; error?: string }>((resolve) => {
    const proc = spawn(info.cmd, args, {
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, PYTHONUNBUFFERED: '1' },
    });
    flashProcesses.set(portName, proc);

    const sendLine = (line: string) => {
      line = line.trim();
      if (!line) return;
      logToFile(`[${portName}] ${line}`);
      mainWindow?.webContents.send('flash-progress', { portName, line });
    };

    let stderr = '';
    proc.stdout?.on('data', (chunk: Buffer) => {
      chunk.toString().split(/[\r\n]+/).forEach(sendLine);
    });
    proc.stderr?.on('data', (chunk: Buffer) => {
      const text = chunk.toString();
      stderr += text;
      text.split(/[\r\n]+/).forEach(sendLine);
    });

    proc.on('close', (code) => {
      flashProcesses.delete(portName);
      logToFile(`esptool exited code=${code} port=${portName}`);
      if (code === 0) {
        mainWindow?.webContents.send('flash-done', { portName, success: true });
        resolve({ ok: true });
      } else {
        const errorMsg = stderr.trim() || `esptool exited with code ${code}`;
        mainWindow?.webContents.send('flash-done', { portName, success: false, error: errorMsg });
        resolve({ ok: false, error: errorMsg });
      }
    });

    proc.on('error', (err) => {
      flashProcesses.delete(portName);
      logToFile(`spawn error port=${portName}: ${err.message}`);
      mainWindow?.webContents.send('flash-done', { portName, success: false, error: err.message });
      resolve({ ok: false, error: err.message });
    });
  });
});

// ─── IPC: cancel-flash ────────────────────────────────────────────────────
ipcMain.handle('cancel-flash', async (_event, portName: string) => {
  const proc = flashProcesses.get(portName);
  if (proc) {
    proc.kill('SIGTERM');
    flashProcesses.delete(portName);
    logToFile(`Flash cancelled for ${portName}`);
    return { ok: true };
  }
  return { ok: false, error: 'No active flash process for this port' };
});

// ─── IPC: select-files (native Windows file picker) ───────────────────────
ipcMain.handle('select-files', async () => {
  if (!mainWindow) return null;
  const result = await dialog.showOpenDialog(mainWindow, {
    properties: ['openFile', 'multiSelections'],
    title: 'Select Firmware Binary Files',
    filters: [
      { name: 'ESP Binary & Config Files', extensions: ['bin', 'json'] },
      { name: 'All Files', extensions: ['*'] },
    ],
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  logToFile(`select-files chosen: ${JSON.stringify(result.filePaths)}`);

  try {
    return result.filePaths.map((fullPath) => {
      const stat = fs.statSync(fullPath);
      return {
        name: path.basename(fullPath),
        path: fullPath,
        size: stat.size,
        modified: stat.mtime.toISOString(),
      };
    });
  } catch (err: any) {
    logToFile(`select-files read error: ${err.message}`);
    return null;
  }
});

// ─── IPC: read-mac (queries MAC & calculates EMAC from esptool) ───────────
ipcMain.handle('read-mac', async (_event, portName: string) => {
  const info = await resolveEsptool();
  if (!info.ok) return { ok: false, error: info.error };

  const readMacCmd = info.majorVersion >= 5 ? 'read-mac' : 'read_mac';
  const args = [...info.args, '--port', portName, readMacCmd];
  logToFile(`read-mac: ${info.cmd} ${args.join(' ')}`);

  return new Promise<{ ok: boolean; mac?: string; emac?: string; chipName?: string; error?: string }>((resolve) => {
    exec(`${info.cmd} ${args.map((a) => `"${a}"`).join(' ')}`, (err, stdout, stderr) => {
      const output = (stdout + '\n' + stderr).trim();
      logToFile(`read-mac output for ${portName}: ${output}`);

      // Extract Chip Name (works for both ESP8266EX and ESP32 series)
      let chipName: string | undefined;
      const chipMatch = output.match(/Chip is\s+([^\r\n]+)/i);
      if (chipMatch) {
        chipName = chipMatch[1].trim();
      } else {
        const detectMatch = output.match(/Detecting chip type\.\.\.\s*([^\r\n]+)/i);
        if (detectMatch) chipName = detectMatch[1].trim();
      }

      // Prefer BASE MAC (for EUI64 chips like C6/H2), fallback to standard 6-byte MAC
      const baseMacMatch = output.match(/BASE MAC:\s*([0-9a-fA-F]{2}(?::[0-9a-fA-F]{2}){5})/i);
      const macMatch = baseMacMatch || output.match(/\bMAC:\s*([0-9a-fA-F]{2}(?::[0-9a-fA-F]{2}){5})\b/i);

      if (macMatch) {
        const mac = macMatch[1].toUpperCase();
        const isEsp8266 = chipName?.toUpperCase().includes('ESP8266');
        // ESP8266 has Wi-Fi MAC only (no Ethernet MAC peripheral). ESP32 derives EMAC = Base MAC + 3.
        let emac: string | undefined;
        if (!isEsp8266) {
          try {
            const hexBytes = mac.split(':').map((h) => parseInt(h, 16));
            if (hexBytes.length === 6) {
              const sum = hexBytes[5] + 3;
              hexBytes[5] = sum & 0xff;
              if (sum > 0xff) hexBytes[4] = (hexBytes[4] + 1) & 0xff;
              emac = hexBytes.map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(':');
            }
          } catch (_) {}
        }
        resolve({ ok: true, mac, emac, chipName });
      } else {
        resolve({ ok: false, error: output || err?.message || 'Could not read MAC' });
      }
    });
  });
});

// ─── IPC: verify-files ─────────────────────────────────────────────────────
ipcMain.handle('verify-files', async (_event, filePaths: string[]) => {
  const results: Record<string, boolean> = {};
  for (const fp of filePaths) {
    if (!fp) continue;
    results[fp] = fs.existsSync(fp);
  }
  return results;
});

// ─── IPC: read-file-as-buffer ─────────────────────────────────────────────
ipcMain.handle('read-file-as-buffer', async (_event, filePath: string) => {
  try {
    return new Uint8Array(fs.readFileSync(filePath));
  } catch (e: any) {
    throw new Error(`Failed to read file: ${e.message}`);
  }
});

// ─── IPC: config ──────────────────────────────────────────────────────────
const getConfigPath = () => path.join(app.getPath('userData'), 'config.json');

ipcMain.handle('load-config', async () => {
  try {
    const p = getConfigPath();
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, 'utf8'));
  } catch (e) { console.error('load-config error', e); }
  return {};
});

ipcMain.handle('save-config', async (_event, configData: any) => {
  try {
    const p = getConfigPath();
    if (!fs.existsSync(path.dirname(p))) fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, JSON.stringify(configData, null, 2), 'utf8');
    return true;
  } catch (e) { console.error('save-config error', e); return false; }
});

// ─── App lifecycle ─────────────────────────────────────────────────────────
app.whenReady().then(() => {
  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
