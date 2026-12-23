import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  Settings,
  Wifi,
  CheckSquare,
  Square,
  Zap,
  Eraser,
  RefreshCcw,
  ShieldCheck,
  AlertTriangle,
  X,
} from 'lucide-react';
import { Toolbar } from './components/Toolbar';
import { FirmwareSelector, getDefaultAddressForFile } from './components/FirmwareSelector';
import { DeviceCard } from './components/DeviceCard';
import { Card, CardContent, CardHeader, CardTitle } from './components/ui/card';
import { Button } from './components/ui/button';
import { Checkbox } from './components/ui/checkbox';
import { Badge } from './components/ui/badge';
import type {
  PortInfo,
  FirmwareConfig,
  FlashSettings,
  DeviceFlashState,
  ChipType,
  FirmwareFile,
} from './types';

const DEFAULT_SETTINGS: FlashSettings = {
  baudRate: 921600,
  eraseBeforeFlash: true,
  verifyAfterFlash: true,
  autoReset: true,
  chipType: 'ESP32',
};

function computeEmacFromMac(mac: string): string | undefined {
  try {
    const hexBytes = mac.split(':').map((h) => parseInt(h, 16));
    if (hexBytes.length !== 6) return undefined;
    const sum = hexBytes[5] + 3;
    hexBytes[5] = sum & 0xff;
    if (sum > 0xff) hexBytes[4] = (hexBytes[4] + 1) & 0xff;
    return hexBytes.map((b) => b.toString(16).padStart(2, '0').toUpperCase()).join(':');
  } catch {
    return undefined;
  }
}

export const App: React.FC = () => {
  const [ports, setPorts] = useState<PortInfo[]>([]);
  const [scanning, setScanning] = useState(false);
  const [selectedChip, setSelectedChip] = useState<ChipType>('ESP32');
  const [firmware, setFirmware] = useState<FirmwareConfig | null>(null);
  const [settings, setSettings] = useState<FlashSettings>(DEFAULT_SETTINGS);
  const [devices, setDevices] = useState<Record<string, DeviceFlashState>>({});
  const [esptoolWarning, setEsptoolWarning] = useState<string | null>(null);

  const devicesRef = useRef<Record<string, DeviceFlashState>>({});
  useEffect(() => {
    devicesRef.current = devices;
  }, [devices]);

  const firmwareRef = useRef<FirmwareConfig | null>(null);
  useEffect(() => {
    firmwareRef.current = firmware;
  }, [firmware]);

  const macQueriedRef = useRef<Set<string>>(new Set());

  const readMacForPort = useCallback(async (portName: string) => {
    if (!window.electron?.readMac) return;
    macQueriedRef.current.add(portName);

    setDevices((current) => {
      const target = current[portName];
      if (!target) return current;
      return { ...current, [portName]: { ...target, macLoading: true } };
    });

    try {
      const res = await window.electron.readMac(portName);
      if (res.ok && res.mac) {
        setDevices((current) => {
          const target = current[portName];
          if (!target) return current;
          return {
            ...current,
            [portName]: {
              ...target,
              macLoading: false,
              macAddress: res.mac,
              emacAddress: res.emac,
              chipName: res.chipName || target.chipName,
            },
          };
        });
      } else {
        macQueriedRef.current.delete(portName);
        setDevices((current) => {
          const target = current[portName];
          if (!target) return current;
          return { ...current, [portName]: { ...target, macLoading: false } };
        });
      }
    } catch {
      macQueriedRef.current.delete(portName);
      setDevices((current) => {
        const target = current[portName];
        if (!target) return current;
        return { ...current, [portName]: { ...target, macLoading: false } };
      });
    }
  }, []);

  // Scan COM ports on Windows via IPC
  const refreshPorts = useCallback(async () => {
    setScanning(true);
    try {
      const detectedPorts = await window.electron.listPorts();
      setPorts(detectedPorts);

      const activePortSet = new Set(detectedPorts.map((p) => p.portName));
      for (const p of macQueriedRef.current) {
        if (!activePortSet.has(p)) macQueriedRef.current.delete(p);
      }

      const currentFw = firmwareRef.current;
      if (currentFw && currentFw.files.length > 0) {
        const paths = currentFw.files.map((f) => f.path);
        const verification = await window.electron.verifyFiles(paths);
        const updatedFiles = currentFw.files.map((file) => ({
          ...file,
          exists: !!verification[file.path],
        }));
        setFirmware((prev) => (prev ? { ...prev, files: updatedFiles } : null));
      }

      setDevices((prev) => {
        const next: Record<string, DeviceFlashState> = {};
        detectedPorts.forEach((p) => {
          const existing = prev[p.portName];
          next[p.portName] = {
            portName: p.portName,
            selected: existing ? existing.selected : true,
            info: p,
            status: existing ? existing.status : 'Waiting',
            progress: existing ? existing.progress : 0,
            stageText: existing ? existing.stageText : 'Ready',
            logs: existing ? existing.logs : [],
            flashingActive: existing ? existing.flashingActive : false,
            chipName: existing ? existing.chipName : undefined,
            macAddress: existing ? existing.macAddress : undefined,
            emacAddress: existing ? existing.emacAddress : undefined,
            macLoading: existing ? existing.macLoading : false,
            errorReason: existing ? existing.errorReason : undefined,
          };
        });
        return next;
      });

      // Read MAC / EMAC for newly detected ports
      detectedPorts.forEach((p) => {
        const existing = devicesRef.current[p.portName];
        if (
          !existing?.macAddress &&
          !existing?.flashingActive &&
          !macQueriedRef.current.has(p.portName)
        ) {
          void readMacForPort(p.portName);
        }
      });
    } catch (e) {
      console.error('Error refreshing COM ports:', e);
    } finally {
      setScanning(false);
    }
  }, [readMacForPort]);

  // Startup initialization & IPC listeners
  useEffect(() => {
    const initializeConfig = async () => {
      try {
        const esptoolCheck = await window.electron.checkEsptool();
        if (!esptoolCheck.ok) {
          setEsptoolWarning(esptoolCheck.error || 'esptool not found');
        }

        const config = await window.electron.loadConfig();
        if (config.settings) {
          setSettings(config.settings);
          if (config.settings.chipType) {
            setSelectedChip(config.settings.chipType);
          }
        }
        if (config.firmware && Array.isArray(config.firmware.files) && config.firmware.files.length > 0) {
          const paths = config.firmware.files.map((f: any) => f.path);
          const verification = await window.electron.verifyFiles(paths);
          const loadedChip: ChipType = config.firmware.chipType || config.settings?.chipType || 'ESP32';
          setSelectedChip(loadedChip);
          setFirmware({
            ...config.firmware,
            chipType: loadedChip,
            files: config.firmware.files.map((f: any) => ({
              ...f,
              exists: !!verification[f.path],
            })),
          });
        }
      } catch (e) {
        console.error('Failed to load startup config:', e);
      }
      refreshPorts();
    };

    initializeConfig();

    const unsubPnp = window.electron.onPnpMetadataUpdated?.(() => {
      window.electron
        .listPorts()
        .then((updatedPorts) => {
          setPorts(updatedPorts);
          setDevices((prev) => {
            const next = { ...prev };
            updatedPorts.forEach((p) => {
              if (next[p.portName]) {
                next[p.portName] = { ...next[p.portName], info: p };
              }
            });
            return next;
          });
        })
        .catch(() => {});
    });

    // High-performance batched log streaming
    const logBuffer: Record<string, string[]> = {};
    let batchTimer: ReturnType<typeof setTimeout> | null = null;

    const flushLogBatch = () => {
      batchTimer = null;
      if (Object.keys(logBuffer).length === 0) return;

      const snapshot = { ...logBuffer };
      for (const k of Object.keys(logBuffer)) delete logBuffer[k];

      setDevices((prev) => {
        const next = { ...prev };
        let hasChanges = false;

        for (const [portName, lines] of Object.entries(snapshot)) {
          const dev = next[portName];
          if (!dev) continue;
          hasChanges = true;

          let stageText = dev.stageText;
          let status = dev.status;
          let progress = dev.progress;
          let chipName = dev.chipName;
          let macAddress = dev.macAddress;
          let emacAddress = dev.emacAddress;

          for (const clean of lines) {
            const pctMatch = clean.match(/\((\d+)\s*%\)/);
            if (pctMatch) {
              progress = parseInt(pctMatch[1], 10);
            }

            const chipMatch = clean.match(/Chip is\s+([^\r\n]+)/i);
            if (chipMatch) {
              chipName = chipMatch[1].trim();
            }

            const macMatch = clean.match(/(?:BASE\s+)?MAC:\s*([0-9a-fA-F]{2}(?::[0-9a-fA-F]{2}){5})\b/i);
            if (macMatch) {
              macAddress = macMatch[1].toUpperCase();
              const isEsp8266 = chipName?.toUpperCase().includes('ESP8266');
              if (!isEsp8266) {
                emacAddress = computeEmacFromMac(macAddress);
              } else {
                emacAddress = undefined;
              }
            }

            const lower = clean.toLowerCase();
            if (lower.includes('connecting')) {
              stageText = 'Connecting to chip...';
              status = 'Connecting';
            } else if (lower.includes('chip is')) {
              stageText = clean;
              status = 'Synchronizing';
            } else if (lower.includes('erasing')) {
              stageText = 'Erasing flash memory...';
              status = 'Erasing';
            } else if (lower.includes('writing at')) {
              stageText = progress !== undefined ? `Writing flash (${progress}%)` : 'Writing flash...';
              status = 'Writing';
            } else if (lower.includes('hard resetting')) {
              stageText = 'Resetting chip...';
              status = 'Verifying';
            }
          }

          next[portName] = {
            ...dev,
            status,
            stageText,
            progress,
            chipName,
            macAddress,
            emacAddress,
            logs: [...dev.logs.slice(-150), ...lines],
          };
        }

        return hasChanges ? next : prev;
      });
    };

    const unsubProgress = window.electron.onFlashProgress(({ portName, line }) => {
      const clean = line.replace(/\r/g, '').trim();
      if (!clean) return;

      if (!logBuffer[portName]) logBuffer[portName] = [];
      logBuffer[portName].push(clean);

      if (!batchTimer) {
        batchTimer = setTimeout(flushLogBatch, 40);
      }
    });

    const unsubDone = window.electron.onFlashDone(({ portName, success, error }) => {
      if (batchTimer) {
        clearTimeout(batchTimer);
        flushLogBatch();
      }
      setDevices((prev) => {
        const dev = prev[portName];
        if (!dev) return prev;
        if (success) {
          return {
            ...prev,
            [portName]: {
              ...dev,
              status: 'Completed',
              progress: 100,
              stageText: 'Flash Completed Successfully',
              flashingActive: false,
              errorReason: undefined,
            },
          };
        } else {
          let errorReason = error || 'Unknown error';
          if (
            errorReason.includes('Failed to connect') ||
            errorReason.includes('sync') ||
            errorReason.includes('Timed out')
          ) {
            errorReason =
              'Connection failed. Hold the BOOT/FLASH button on your ESP board while clicking Flash, then release when "Connecting..." appears.';
          } else if (
            errorReason.includes('Access is denied') ||
            errorReason.includes('PermissionError')
          ) {
            errorReason =
              'Port access denied. Close any other serial monitor (Arduino IDE, VS Code, PuTTY) that may be holding this COM port.';
          }
          return {
            ...prev,
            [portName]: {
              ...dev,
              status: 'Failed',
              stageText: 'Flashing Failed',
              flashingActive: false,
              errorReason,
              logs: [...dev.logs.slice(-150), `[ERROR] ${error || 'Flash failed'}`],
            },
          };
        }
      });
    });

    const timer = setInterval(() => {
      const isFlashing = Object.values(devicesRef.current).some((d) => d.flashingActive);
      if (!isFlashing) refreshPorts();
    }, 5000);

    return () => {
      clearInterval(timer);
      unsubPnp?.();
      unsubProgress?.();
      unsubDone?.();
    };
  }, [refreshPorts]);

  const saveAppConfig = async (
    updatedFirmware: FirmwareConfig | null,
    updatedSettings: FlashSettings
  ) => {
    try {
      await window.electron.saveConfig({
        firmware: updatedFirmware,
        settings: updatedSettings,
      });
    } catch (e) {
      console.error('Failed to save config:', e);
    }
  };

  const handleUpdateAddresses = (updatedFiles: FirmwareFile[]) => {
    if (!firmware) return;
    const updated = { ...firmware, files: updatedFiles };
    setFirmware(updated);
    saveAppConfig(updated, settings);
  };

  const handleUpdateChipType = (chipType: ChipType) => {
    setSelectedChip(chipType);
    const updatedSettings: FlashSettings = { ...settings, chipType };
    setSettings(updatedSettings);

    if (firmware && firmware.files.length > 0) {
      const updatedFiles = firmware.files.map((f) => ({
        ...f,
        address: getDefaultAddressForFile(f.name, chipType, firmware.files.length),
      }));
      const updatedFw: FirmwareConfig = {
        ...firmware,
        chipType,
        files: updatedFiles,
      };
      setFirmware(updatedFw);
      saveAppConfig(updatedFw, updatedSettings);
    } else {
      saveAppConfig(null, updatedSettings);
    }
  };

  const handleClearFirmware = () => {
    setFirmware(null);
    saveAppConfig(null, { ...settings, chipType: selectedChip });
  };

  const getFilePath = (file: File): string => {
    if (window.electron?.getPathForFile) {
      try {
        const p = window.electron.getPathForFile(file);
        if (p) return p;
      } catch {}
    }
    return (file as any).path || '';
  };

  // Native file picker implementation
  const handleNativeLoadFiles = async () => {
    if (!window.electron?.selectFiles) return;
    const fileInfos = await window.electron.selectFiles();
    if (!fileInfos || fileInfos.length === 0) return;

    const binFiles = fileInfos.filter((f) => f.name.toLowerCase().endsWith('.bin'));
    const targetFiles = binFiles.length > 0 ? binFiles : fileInfos;

    let mode: FirmwareConfig['mode'] = 'single';
    const firmwareFiles: FirmwareFile[] = [];

    const bootloader = targetFiles.find((f) => f.name.toLowerCase().includes('bootloader'));
    const partitions = targetFiles.find(
      (f) => f.name.toLowerCase().includes('partition') || f.name.toLowerCase().includes('partitions')
    );
    const appBin = targetFiles.find(
      (f) => f.name.toLowerCase().includes('app') || f.name.toLowerCase() === 'main.bin'
    );

    if (selectedChip !== 'ESP8266' && bootloader && partitions && appBin) {
      mode = 'complete';
      firmwareFiles.push({
        name: bootloader.name,
        path: bootloader.path,
        size: bootloader.size,
        modified: bootloader.modified,
        address: getDefaultAddressForFile(bootloader.name, selectedChip, targetFiles.length),
        exists: true,
      });
      firmwareFiles.push({
        name: partitions.name,
        path: partitions.path,
        size: partitions.size,
        modified: partitions.modified,
        address: getDefaultAddressForFile(partitions.name, selectedChip, targetFiles.length),
        exists: true,
      });
      firmwareFiles.push({
        name: appBin.name,
        path: appBin.path,
        size: appBin.size,
        modified: appBin.modified,
        address: getDefaultAddressForFile(appBin.name, selectedChip, targetFiles.length),
        exists: true,
      });
    } else {
      targetFiles.forEach((f) => {
        firmwareFiles.push({
          name: f.name,
          path: f.path,
          size: f.size,
          modified: f.modified,
          address: getDefaultAddressForFile(f.name, selectedChip, targetFiles.length),
          exists: true,
        });
      });
      mode = firmwareFiles.length === 1 ? 'single' : 'application';
    }

    if (firmwareFiles.length > 0) {
      const config: FirmwareConfig = {
        mode,
        chipType: selectedChip,
        files: firmwareFiles,
      };
      setFirmware(config);
      saveAppConfig(config, { ...settings, chipType: selectedChip });
    }
  };

  // Drag-and-drop / HTML input fallback
  const parseLoadedFiles = async (fileList: FileList) => {
    const filesArray = Array.from(fileList).filter((f) => f.name.toLowerCase().endsWith('.bin'));
    if (filesArray.length === 0) return;

    let mode: FirmwareConfig['mode'] = 'single';
    const firmwareFiles: FirmwareFile[] = [];

    const bootloader = filesArray.find((f) => f.name.toLowerCase().includes('bootloader'));
    const partitions = filesArray.find(
      (f) => f.name.toLowerCase().includes('partition') || f.name.toLowerCase().includes('partitions')
    );
    const appBin = filesArray.find(
      (f) => f.name.toLowerCase().includes('app') || f.name.toLowerCase() === 'main.bin'
    );

    if (selectedChip !== 'ESP8266' && bootloader && partitions && appBin) {
      mode = 'complete';
      [bootloader, partitions, appBin].forEach((f) => {
        firmwareFiles.push({
          name: f.name,
          path: getFilePath(f),
          size: f.size,
          modified: new Date(f.lastModified).toISOString(),
          address: getDefaultAddressForFile(f.name, selectedChip, filesArray.length),
          exists: true,
        });
      });
    } else {
      filesArray.forEach((f) => {
        firmwareFiles.push({
          name: f.name,
          path: getFilePath(f),
          size: f.size,
          modified: new Date(f.lastModified).toISOString(),
          address: getDefaultAddressForFile(f.name, selectedChip, filesArray.length),
          exists: true,
        });
      });
      mode = firmwareFiles.length === 1 ? 'single' : 'application';
    }

    if (firmwareFiles.length > 0) {
      const config: FirmwareConfig = {
        mode,
        chipType: selectedChip,
        files: firmwareFiles,
      };
      setFirmware(config);
      saveAppConfig(config, { ...settings, chipType: selectedChip });
    }
  };

  const handleLoadIndividualFiles = (files?: FileList) => {
    if (files && files.length > 0) {
      parseLoadedFiles(files);
    } else {
      handleNativeLoadFiles();
    }
  };

  const handleToggleSelectDevice = (portName: string) => {
    setDevices((prev) => {
      const dev = prev[portName];
      if (!dev) return prev;
      return {
        ...prev,
        [portName]: { ...dev, selected: !dev.selected },
      };
    });
  };

  const executeFlashRoutine = async (portName: string) => {
    if (!firmware || firmware.files.length === 0) return;

    for (const file of firmware.files) {
      if (!file.exists) {
        setDevices((prev) => ({
          ...prev,
          [portName]: {
            ...prev[portName],
            status: 'Failed',
            stageText: 'Flashing Failed',
            flashingActive: false,
            errorReason: `File not found: ${file.name}. Please re-select your firmware files.`,
          },
        }));
        return;
      }
    }

    const targetChip = firmware.chipType || selectedChip;

    setDevices((prev) => ({
      ...prev,
      [portName]: {
        ...prev[portName],
        flashingActive: true,
        status: 'Connecting',
        progress: 0,
        stageText: `Launching esptool (${targetChip})...`,
        logs: [
          `[INFO] Flash started at ${new Date().toLocaleTimeString()} | Target: ${targetChip} | Baud: ${settings.baudRate}`,
        ],
        errorReason: undefined,
      },
    }));

    await window.electron.flashDevice({
      portName,
      baudRate: settings.baudRate,
      eraseAll: settings.eraseBeforeFlash,
      autoReset: settings.autoReset,
      chipType: targetChip,
      files: firmware.files.map((f) => ({ path: f.path, address: f.address })),
    });
  };

  const handleFlashSelected = async () => {
    const selectedDevices = Object.values(devices).filter((d) => d.selected && !d.flashingActive);
    if (selectedDevices.length === 0 || !firmware || firmware.files.length === 0) return;

    const promises = selectedDevices.map((d) => executeFlashRoutine(d.portName));
    await Promise.all(promises);
  };

  const handleFlashSingle = (portName: string) => {
    executeFlashRoutine(portName);
  };

  const handleToggleSelectAll = (select: boolean) => {
    setDevices((prev) => {
      const next: Record<string, DeviceFlashState> = {};
      Object.keys(prev).forEach((key) => {
        next[key] = {
          ...prev[key],
          selected: prev[key].flashingActive ? prev[key].selected : select,
        };
      });
      return next;
    });
  };

  const activeDevices = Object.values(devices);
  const selectedDevicesCount = activeDevices.filter((d) => d.selected).length;
  const isAnyFlashing = activeDevices.some((d) => d.flashingActive);
  const hasValidFirmware = Boolean(
    firmware &&
      firmware.files.length > 0 &&
      firmware.files.every((f) => f.exists && /^0x[0-9a-fA-F]+$/.test(f.address)) &&
      new Set(firmware.files.map((f) => f.address.toLowerCase())).size === firmware.files.length
  );

  return (
    <div className="flex flex-col h-screen overflow-hidden bg-background text-foreground">
      {/* esptool warning banner */}
      {esptoolWarning && (
        <div className="flex items-center gap-3 px-5 py-2.5 bg-amber-950/70 border-b border-amber-700/60 text-amber-200 text-xs font-medium">
          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
          <span>
            <strong>esptool not found:</strong> {esptoolWarning}
          </span>
          <button
            type="button"
            onClick={() => setEsptoolWarning(null)}
            className="ml-auto text-amber-400 hover:text-white cursor-pointer"
            aria-label="Dismiss warning"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Toolbar */}
      <Toolbar
        firmware={firmware}
        selectedChip={selectedChip}
        ports={ports}
        scanning={scanning}
        onRefreshPorts={refreshPorts}
        onClearFirmware={handleClearFirmware}
        onLoadIndividualFiles={handleLoadIndividualFiles}
      />

      {/* Main Split Layout */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden p-5 gap-5">
        {/* Left Column - Configuration */}
        <div className="w-full lg:w-[37%] flex flex-col gap-5 overflow-y-auto pr-1">
          <FirmwareSelector
            firmware={firmware}
            selectedChip={selectedChip}
            onUpdateAddresses={handleUpdateAddresses}
            onUpdateChipType={handleUpdateChipType}
            onUploadFirmware={handleLoadIndividualFiles}
            onClearFirmware={handleClearFirmware}
          />

          {/* Flash Settings Panel */}
          <Card>
            <CardHeader className="border-b border-border pb-3.5">
              <div className="flex items-center gap-2">
                <Settings className="w-4 h-4 text-primary" />
                <CardTitle className="uppercase tracking-wider text-xs font-bold text-foreground">
                  Flashing Options
                </CardTitle>
              </div>
            </CardHeader>

            <CardContent className="pt-4 flex flex-col gap-4 text-xs font-medium">
              {/* Baud Rate */}
              <div className="flex flex-col gap-2">
                <label className="text-muted-foreground font-semibold">
                  Transmission Baud Rate
                </label>
                <div className="grid grid-cols-4 gap-1.5 font-mono">
                  {[115200, 230400, 460800, 921600].map((rate) => (
                    <Button
                      key={rate}
                      type="button"
                      size="sm"
                      variant={settings.baudRate === rate ? 'default' : 'outline'}
                      onClick={() => {
                        const updated = { ...settings, baudRate: rate };
                        setSettings(updated);
                        saveAppConfig(firmware, updated);
                      }}
                      className="font-mono text-xs"
                    >
                      {rate}
                    </Button>
                  ))}
                </div>
              </div>

              {/* Checkboxes Options */}
              <div className="flex flex-col gap-3 bg-secondary/35 p-3.5 rounded-lg border border-border">
                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <Checkbox
                    checked={settings.eraseBeforeFlash}
                    onCheckedChange={(checked) => {
                      const updated = { ...settings, eraseBeforeFlash: checked === true };
                      setSettings(updated);
                      saveAppConfig(firmware, updated);
                    }}
                  />
                  <span className="flex items-center gap-1.5 text-slate-200">
                    <Eraser className="w-3.5 h-3.5 text-orange-400" />
                    Erase Full Flash Before Write
                  </span>
                </label>

                <label className="flex items-center gap-2.5 select-none opacity-70 cursor-not-allowed">
                  <Checkbox checked={settings.verifyAfterFlash} disabled />
                  <span className="flex items-center gap-1.5 text-slate-300">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-400" />
                    Verify Flash Contents after Write (Auto)
                  </span>
                </label>

                <label className="flex items-center gap-2.5 cursor-pointer select-none">
                  <Checkbox
                    checked={settings.autoReset}
                    onCheckedChange={(checked) => {
                      const updated = { ...settings, autoReset: checked === true };
                      setSettings(updated);
                      saveAppConfig(firmware, updated);
                    }}
                  />
                  <span className="flex items-center gap-1.5 text-slate-200">
                    <RefreshCcw className="w-3.5 h-3.5 text-cyan-400" />
                    Auto-Reset Chip and Run Application
                  </span>
                </label>
              </div>
            </CardContent>
          </Card>
        </div>

        {/* Right Column - Device Monitor & Main Action */}
        <div className="flex-1 flex flex-col overflow-hidden gap-4">
          {/* Main Action Header */}
          <Card className="p-3.5 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2">
              <Button
                variant="ghost"
                size="sm"
                onClick={() => handleToggleSelectAll(true)}
                className="text-blue-400 hover:text-blue-300"
              >
                <CheckSquare className="w-3.5 h-3.5" />
                Select All
              </Button>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => handleToggleSelectAll(false)}
              >
                <Square className="w-3.5 h-3.5" />
                Deselect All
              </Button>
              {selectedDevicesCount > 0 && (
                <Badge variant="secondary" className="font-mono ml-1">
                  {selectedDevicesCount} selected
                </Badge>
              )}
            </div>

            <Button
              variant="success"
              size="lg"
              onClick={handleFlashSelected}
              disabled={isAnyFlashing || selectedDevicesCount === 0 || !hasValidFirmware}
              className="uppercase tracking-wider font-bold text-xs px-6"
            >
              <Zap className="w-4 h-4 fill-current" />
              Flash Selected Devices
            </Button>
          </Card>

          {/* Grid Monitor */}
          <div className="flex-1 overflow-y-auto pr-1">
            {activeDevices.length === 0 ? (
              <Card className="p-12 flex flex-col items-center justify-center text-center h-full">
                <div className="w-14 h-14 rounded-full bg-secondary/70 flex items-center justify-center border border-border mb-4">
                  <Wifi className="w-7 h-7 text-muted-foreground animate-pulse" />
                </div>
                <h3 className="text-base font-semibold text-foreground">
                  No ESP Devices Detected
                </h3>
                <p className="text-xs text-muted-foreground max-w-sm mt-1 leading-relaxed">
                  Connect your ESP8266 or ESP32 boards using USB serial cables. They will be auto-detected, or click{' '}
                  <span className="text-primary font-semibold">Refresh Devices</span> in the toolbar.
                </p>
              </Card>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                {activeDevices.map((device) => (
                  <DeviceCard
                    key={device.portName}
                    device={device}
                    canFlash={hasValidFirmware}
                    onToggleSelect={handleToggleSelectDevice}
                    onFlashSingle={handleFlashSingle}
                    onRetryReadMac={readMacForPort}
                  />
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
export default App;
