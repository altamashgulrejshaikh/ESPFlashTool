import { contextBridge, ipcRenderer, webUtils } from 'electron';

contextBridge.exposeInMainWorld('electron', {
  // Port discovery
  listPorts: () => ipcRenderer.invoke('list-ports'),

  // esptool check
  checkEsptool: () => ipcRenderer.invoke('check-esptool'),

  // Chip/flash detection (like get_flash_size() in the reference script)
  flashId: (portName: string) => ipcRenderer.invoke('flash-id', portName),

  // Device MAC & EMAC reader
  readMac: (portName: string) => ipcRenderer.invoke('read-mac', portName),

  // Native file picker (avoids browser File.path stripping in Electron)
  selectFiles: () => ipcRenderer.invoke('select-files'),

  // Helper to extract absolute path from File object (Electron webUtils)
  getPathForFile: (file: File) => {
    try {
      return webUtils.getPathForFile(file);
    } catch {
      return (file as any).path || '';
    }
  },

  // Flash a device using Python esptool subprocess
  flashDevice: (payload: {
    portName: string;
    baudRate: number;
    eraseAll: boolean;
    autoReset?: boolean;
    chipType?: string;
    files: Array<{ path: string; address: string }>;
  }) => ipcRenderer.invoke('flash-device', payload),

  // Cancel an in-progress flash
  cancelFlash: (portName: string) => ipcRenderer.invoke('cancel-flash', portName),

  // Listen to streamed flash output lines from main process
  onFlashProgress: (cb: (data: { portName: string; line: string }) => void) => {
    const handler = (_event: any, data: any) => cb(data);
    ipcRenderer.on('flash-progress', handler);
    return () => ipcRenderer.removeListener('flash-progress', handler);
  },

  // Listen for flash completion events
  onFlashDone: (cb: (data: { portName: string; success: boolean; error?: string }) => void) => {
    const handler = (_event: any, data: any) => cb(data);
    ipcRenderer.on('flash-done', handler);
    return () => ipcRenderer.removeListener('flash-done', handler);
  },

  // Listen for PnP metadata updates (asynchronous friendly name enrichment)
  onPnpMetadataUpdated: (cb: () => void) => {
    const handler = () => cb();
    ipcRenderer.on('pnp-metadata-updated', handler);
    return () => ipcRenderer.removeListener('pnp-metadata-updated', handler);
  },

  // Config persistence
  loadConfig: () => ipcRenderer.invoke('load-config'),
  saveConfig: (config: any) => ipcRenderer.invoke('save-config', config),

  // File utilities
  verifyFiles: (filePaths: string[]) => ipcRenderer.invoke('verify-files', filePaths),
  readFileAsBuffer: (filePath: string) => ipcRenderer.invoke('read-file-as-buffer', filePath),
});
