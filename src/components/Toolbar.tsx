import React, { useRef } from 'react';
import { FileCode2, RotateCw, Trash2, Cpu, CheckCircle2 } from 'lucide-react';
import { Button } from './ui/button';
import { Badge } from './ui/badge';
import type { ChipType, FirmwareConfig, PortInfo } from '../types';

interface ToolbarProps {
  firmware: FirmwareConfig | null;
  selectedChip: ChipType;
  ports: PortInfo[];
  scanning: boolean;
  onRefreshPorts: () => void;
  onClearFirmware: () => void;
  onLoadIndividualFiles: (files?: FileList) => void;
}

export const Toolbar: React.FC<ToolbarProps> = ({
  firmware,
  selectedChip,
  ports,
  scanning,
  onRefreshPorts,
  onClearFirmware,
  onLoadIndividualFiles,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileClick = () => {
    if (window.electron?.selectFiles) {
      onLoadIndividualFiles();
    } else {
      fileInputRef.current?.click();
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      onLoadIndividualFiles(e.target.files);
      e.target.value = '';
    }
  };

  return (
    <header className="w-full px-6 py-3.5 flex flex-col md:flex-row items-center justify-between gap-4 border-b border-border bg-card/85 backdrop-blur-sm">
      {/* Brand Logo & Title */}
      <div className="flex items-center gap-3">
        <div className="relative">
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-blue-600 to-indigo-600 flex items-center justify-center shadow-lg shadow-blue-500/20">
            <Cpu className="w-5 h-5 text-white" />
          </div>
          <div className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-emerald-500 rounded-full border-2 border-card" />
        </div>
        <div>
          <h1 className="text-lg font-bold tracking-tight text-foreground">
            ESPFlash Studio
          </h1>
          <p className="text-xs text-muted-foreground flex items-center gap-1.5 font-medium">
            <span className="font-mono text-slate-300">v1.0.6</span>
            <span className="w-1 h-1 bg-slate-600 rounded-full" />
            <span className="text-blue-400 font-semibold">ESP8266 &amp; ESP32 Flasher</span>
          </p>
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex items-center flex-wrap justify-center gap-2.5">
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileChange}
          className="hidden"
          multiple
          accept=".bin,.json"
        />

        <Button variant="secondary" onClick={handleFileClick}>
          <FileCode2 className="w-4 h-4 text-indigo-400" />
          Upload Firmware
        </Button>

        {firmware && firmware.files.length > 0 && (
          <Button variant="destructive" onClick={onClearFirmware}>
            <Trash2 className="w-4 h-4" />
            Clear Firmware
          </Button>
        )}

        <div className="w-px h-6 bg-border mx-0.5" />

        <Button onClick={onRefreshPorts} disabled={scanning}>
          <RotateCw className={`w-4 h-4 ${scanning ? 'animate-spin' : ''}`} />
          Refresh Devices
        </Button>
      </div>

      {/* Summary Stats */}
      <div className="flex items-center gap-2.5">
        <Badge variant="secondary" className="px-2.5 py-1 text-xs">
          <span className="w-2 h-2 rounded-full bg-blue-500" />
          <span className="text-muted-foreground">Devices:</span>
          <span className="font-mono text-foreground">{ports.length}</span>
        </Badge>
        <Badge variant="default" className="px-2.5 py-1 text-xs font-mono">
          <Cpu className="w-3.5 h-3.5 text-blue-400" />
          {selectedChip}
        </Badge>
        {firmware && firmware.files.length > 0 && (
          <Badge variant="success" className="px-2.5 py-1 text-xs capitalize">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {firmware.mode}
          </Badge>
        )}
      </div>
    </header>
  );
};
