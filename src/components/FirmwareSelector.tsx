import React, { useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Cpu,
  FileCode2,
  HelpCircle,
  RefreshCw,
  Settings2,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { Card, CardContent, CardHeader, CardTitle } from './ui/card';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import { Input } from './ui/input';
import { Switch } from './ui/switch';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from './ui/select';
import type { ChipType, FirmwareConfig, FirmwareFile } from '../types';

const CHIP_OPTIONS: Array<{ value: ChipType; label: string; hint: string }> = [
  { value: 'ESP8266', label: 'ESP8266', hint: 'NodeMCU / Wemos D1 / ESP8266EX' },
  { value: 'ESP32', label: 'ESP32', hint: 'Classic WROOM / WROVER' },
  { value: 'ESP32-S3', label: 'ESP32-S3', hint: 'Dual-Core + USB OTG' },
  { value: 'ESP32-C3', label: 'ESP32-C3', hint: 'RISC-V Wi-Fi / BLE' },
  { value: 'ESP32-C6', label: 'ESP32-C6', hint: 'Wi-Fi 6 / Zigbee / Thread' },
];

export function getDefaultAddressForFile(filename: string, chip: ChipType, totalFiles = 1): string {
  const lower = filename.toLowerCase();
  if (chip === 'ESP8266') {
    if (lower.includes('user1')) return '0x1000';
    return '0x0000';
  }
  if (lower.includes('bootloader')) {
    return chip === 'ESP32' ? '0x1000' : '0x0000';
  }
  if (lower.includes('partition')) {
    return '0x8000';
  }
  if (lower.includes('boot_app0') || lower.includes('ota')) {
    return '0xe000';
  }
  if (lower.includes('merged') || lower.includes('factory')) {
    return '0x0000';
  }
  if (lower.includes('app') || lower.includes('main')) {
    return '0x10000';
  }
  return totalFiles === 1 ? '0x10000' : '0x10000';
}

interface FirmwareSelectorProps {
  firmware: FirmwareConfig | null;
  selectedChip: ChipType;
  onUpdateAddresses: (updatedFiles: FirmwareFile[]) => void;
  onUpdateChipType: (chipType: ChipType) => void;
  onUploadFirmware: (files?: FileList) => void;
  onClearFirmware: () => void;
}

export const FirmwareSelector: React.FC<FirmwareSelectorProps> = ({
  firmware,
  selectedChip,
  onUpdateAddresses,
  onUpdateChipType,
  onUploadFirmware,
  onClearFirmware,
}) => {
  const [advancedMode, setAdvancedMode] = useState(false);
  const [addresses, setAddresses] = useState<Record<string, string>>({});
  const [isDragging, setIsDragging] = useState(false);
  const localFileInputRef = useRef<HTMLInputElement>(null);

  // Reset address edits whenever firmware is cleared or replaced
  useEffect(() => {
    setAddresses({});
    if (!firmware || firmware.files.length === 0) {
      setAdvancedMode(false);
    }
  }, [firmware]);

  const formatSize = (bytes: number) => {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  const handleUploadClick = () => {
    if (window.electron?.selectFiles) {
      onUploadFirmware();
    } else {
      localFileInputRef.current?.click();
    }
  };

  const handleLocalFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onUploadFirmware(e.target.files);
      e.target.value = '';
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLButtonElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onUploadFirmware(e.dataTransfer.files);
    }
  };

  const handleAddressChange = (filename: string, value: string) => {
    if (!firmware) return;
    const next = { ...addresses, [filename]: value };
    setAddresses(next);

    const updatedFiles = firmware.files.map((file) =>
      file.name === filename ? { ...file, address: value } : file
    );
    onUpdateAddresses(updatedFiles);
  };

  const handleResetAddresses = () => {
    if (!firmware) return;
    const updatedFiles = firmware.files.map((file) => ({
      ...file,
      address: getDefaultAddressForFile(file.name, selectedChip, firmware.files.length),
    }));
    setAddresses({});
    onUpdateAddresses(updatedFiles);
  };

  const isValidHex = (val: string) => /^0x[0-9a-fA-F]+$/.test(val);

  const checkDuplicates = () => {
    const seen = new Set<string>();
    const dupes = new Set<string>();
    if (!firmware) return dupes;
    firmware.files.forEach((f) => {
      if (seen.has(f.address)) dupes.add(f.address);
      seen.add(f.address);
    });
    return dupes;
  };

  const hasFiles = Boolean(firmware && firmware.files.length > 0);
  const duplicates = checkDuplicates();
  const hasErrors =
    hasFiles &&
    (firmware!.files.some((f) => !f.exists || !isValidHex(f.address)) || duplicates.size > 0);

  return (
    <Card>
      <CardHeader className="border-b border-border pb-3.5">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Settings2 className="w-4 h-4 text-primary" />
            <CardTitle className="uppercase tracking-wider text-xs font-bold text-foreground">
              Firmware Configuration
            </CardTitle>
          </div>

          {hasFiles && (
            <div className="flex items-center gap-3">
              <div className="flex items-center gap-2">
                <span className="text-[11px] font-semibold text-muted-foreground">
                  Advanced
                </span>
                <Switch
                  checked={advancedMode}
                  onCheckedChange={setAdvancedMode}
                  aria-label="Toggle advanced offset editing"
                />
              </div>
              <Button
                variant="destructive"
                size="sm"
                onClick={onClearFirmware}
                className="h-7 px-2.5 text-[11px]"
              >
                <Trash2 className="w-3 h-3" />
                Clear
              </Button>
            </div>
          )}
        </div>
      </CardHeader>

      <CardContent className="pt-4 flex flex-col gap-4">
        <input
          type="file"
          ref={localFileInputRef}
          onChange={handleLocalFileChange}
          className="hidden"
          multiple
          accept=".bin,.json"
        />

        {/* Target Device Type Dropdown (Always visible) */}
        <div className="flex flex-col gap-1.5">
          <label className="text-xs text-muted-foreground font-semibold flex items-center gap-1.5">
            <Cpu className="w-3.5 h-3.5 text-primary" />
            Target Device / Chipset
            <span title="Select the target ESP chipset (ESP8266 or ESP32 family)">
              <HelpCircle className="w-3.5 h-3.5 text-muted-foreground/70 hover:text-foreground cursor-help" />
            </span>
          </label>

          <Select
            value={selectedChip}
            onValueChange={(val) => onUpdateChipType(val as ChipType)}
          >
            <SelectTrigger>
              <SelectValue placeholder="Select target chipset" />
            </SelectTrigger>
            <SelectContent>
              {CHIP_OPTIONS.map((chip) => (
                <SelectItem key={chip.value} value={chip.value}>
                  <span className="flex items-center gap-2">
                    <span className="font-bold font-mono text-foreground">{chip.label}</span>
                    <span className="text-[11px] text-muted-foreground">— {chip.hint}</span>
                  </span>
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {/* Empty / Reset State: Clickable Upload Dropzone */}
        {!hasFiles ? (
          <button
            type="button"
            onClick={handleUploadClick}
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={handleDrop}
            className={`w-full rounded-xl border-2 border-dashed p-7 flex flex-col items-center justify-center text-center transition-all duration-100 cursor-pointer group ${
              isDragging
                ? 'border-primary bg-primary/10'
                : 'border-border bg-secondary/25 hover:border-primary/60 hover:bg-secondary/45'
            }`}
          >
            <div className="w-11 h-11 rounded-full bg-primary/15 border border-primary/30 flex items-center justify-center mb-3 group-hover:scale-105 transition-transform">
              <UploadCloud className="w-5 h-5 text-primary" />
            </div>
            <h3 className="text-sm font-semibold text-foreground">
              Click to Upload Firmware Files
            </h3>
            <p className="text-xs text-muted-foreground max-w-xs mt-1 leading-relaxed">
              Select <span className="font-mono text-foreground">.bin</span> firmware files for{' '}
              <span className="font-semibold text-primary">{selectedChip}</span>
              {selectedChip === 'ESP8266' ? ' (default offset 0x0000)' : ''}, or drag and drop them here.
            </p>
          </button>
        ) : (
          <>
            {/* Summary Info Box */}
            <div className="rounded-lg bg-secondary/40 border border-border px-3 py-2.5 flex items-center justify-between text-xs">
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground">Mode:</span>
                <Badge variant="default" className="capitalize">
                  {firmware!.mode} Mode
                </Badge>
              </div>
              <div className="flex items-center gap-2">
                <span className="text-muted-foreground">Total Size:</span>
                <span className="font-mono font-bold text-foreground">
                  {formatSize(firmware!.files.reduce((acc, f) => acc + (f.size || 0), 0))}
                </span>
              </div>
            </div>

            {/* Binaries List */}
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between text-[11px] text-muted-foreground font-semibold px-1.5">
                <span>Binary File</span>
                <div className="flex items-center gap-12">
                  <span>Size</span>
                  <span className="w-20 text-right">Offset</span>
                </div>
              </div>

              {firmware!.files.map((file) => {
                const invalidAddress = !isValidHex(file.address);
                const isDupe = duplicates.has(file.address);
                const hasFileError = !file.exists || invalidAddress || isDupe;

                return (
                  <div
                    key={`${file.name}-${file.path}`}
                    className={`flex items-center justify-between p-3 rounded-lg border text-xs font-medium transition-colors ${
                      hasFileError
                        ? 'bg-red-950/25 border-red-500/40 text-red-200'
                        : 'bg-secondary/30 border-border text-foreground'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0 max-w-[55%]">
                      {file.exists ? (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      ) : (
                        <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
                      )}
                      <div className="truncate">
                        <p
                          className="font-semibold text-foreground truncate select-text flex items-center gap-1.5"
                          title={file.path}
                        >
                          <FileCode2 className="w-3.5 h-3.5 text-primary shrink-0" />
                          {file.name}
                        </p>
                        <p className="text-[10px] text-muted-foreground font-mono select-text truncate">
                          {file.path}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-4 shrink-0">
                      <span className="text-muted-foreground font-mono text-[11px]">
                        {formatSize(file.size)}
                      </span>

                      {advancedMode ? (
                        <div className="flex flex-col items-end gap-1">
                          <Input
                            type="text"
                            value={addresses[file.name] ?? file.address}
                            onChange={(e) => handleAddressChange(file.name, e.target.value)}
                            placeholder="0x0"
                            className={`w-24 h-7 text-center font-bold font-mono ${
                              invalidAddress || isDupe
                                ? 'border-red-500 text-red-400 focus-visible:ring-red-500'
                                : 'text-blue-400'
                            }`}
                          />
                          {invalidAddress && (
                            <span className="text-[9px] text-red-400">Must be hex (e.g. 0x0000)</span>
                          )}
                          {isDupe && (
                            <span className="text-[9px] text-red-400">Duplicate address</span>
                          )}
                        </div>
                      ) : (
                        <span className="w-20 text-right font-mono font-bold text-blue-400 bg-background/80 px-2 py-1 rounded-md border border-border select-all">
                          {file.address}
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Advanced Action Panel */}
            {advancedMode && (
              <div className="flex items-center justify-between bg-secondary/35 p-2.5 rounded-lg border border-border">
                <span className="text-[11px] text-muted-foreground">
                  Offset editing enabled for {selectedChip}.
                </span>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={handleResetAddresses}
                  className="h-7 px-2.5 text-[11px]"
                >
                  <RefreshCw className="w-3 h-3" />
                  Reset Defaults
                </Button>
              </div>
            )}

            {/* Quick replace / upload different files */}
            <div className="flex items-center justify-end">
              <Button
                variant="ghost"
                size="sm"
                onClick={handleUploadClick}
                className="text-xs text-primary hover:text-primary"
              >
                <UploadCloud className="w-3.5 h-3.5" />
                Change Firmware Files
              </Button>
            </div>

            {/* Validation Warnings Alert Banner */}
            {hasErrors && (
              <div className="flex items-start gap-2 bg-red-950/30 border border-red-500/40 p-3 rounded-lg text-xs text-red-300 leading-relaxed">
                <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
                <div className="flex flex-col gap-0.5">
                  <span className="font-bold">Firmware configuration invalid:</span>
                  {!firmware!.files.every((f) => f.exists) && (
                    <span>• One or more binary files do not exist at the specified path.</span>
                  )}
                  {firmware!.files.some((f) => !isValidHex(f.address)) && (
                    <span>• One or more offsets are not formatted in hexadecimal (e.g. 0x0000).</span>
                  )}
                  {duplicates.size > 0 && (
                    <span>• Duplicate address found. Each binary file must map to a unique offset.</span>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
};
