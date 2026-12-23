import React, { useEffect, useRef, useState } from 'react';
import {
  RotateCw,
  AlertTriangle,
  Terminal,
  Copy,
  Check,
  Usb,
  Cpu,
  Wifi,
  Network,
  Zap,
  Loader2,
} from 'lucide-react';
import { Card, CardContent } from './ui/card';
import { Checkbox } from './ui/checkbox';
import { Badge } from './ui/badge';
import { Button } from './ui/button';
import { Progress } from './ui/progress';
import type { DeviceFlashState } from '../types';

interface DeviceCardProps {
  device: DeviceFlashState;
  canFlash: boolean;
  onToggleSelect: (portName: string) => void;
  onFlashSingle: (portName: string) => void;
  onRetryReadMac: (portName: string) => void;
}

export const DeviceCard: React.FC<DeviceCardProps> = ({
  device,
  canFlash,
  onToggleSelect,
  onFlashSingle,
  onRetryReadMac,
}) => {
  const [copied, setCopied] = useState(false);
  const logContainerRef = useRef<HTMLDivElement>(null);

  // Auto-scroll logs to bottom
  useEffect(() => {
    if (logContainerRef.current) {
      logContainerRef.current.scrollTop = logContainerRef.current.scrollHeight;
    }
  }, [device.logs]);

  const handleCopyLogs = async (e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      await navigator.clipboard.writeText(device.logs.join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error('Failed to copy logs:', err);
    }
  };

  const getStatusVariant = (
    status: DeviceFlashState['status']
  ): 'secondary' | 'default' | 'warning' | 'success' | 'destructive' | 'info' => {
    switch (status) {
      case 'Waiting':
        return 'secondary';
      case 'Connecting':
      case 'Synchronizing':
        return 'info';
      case 'Erasing':
        return 'warning';
      case 'Writing':
      case 'Verifying':
        return 'default';
      case 'Completed':
        return 'success';
      case 'Failed':
        return 'destructive';
      default:
        return 'secondary';
    }
  };

  const getProgressIndicatorClass = (status: DeviceFlashState['status']) => {
    if (status === 'Failed') return 'bg-red-500';
    if (status === 'Completed') return 'bg-emerald-500';
    if (status === 'Erasing') return 'bg-orange-500';
    if (status === 'Writing') return 'bg-blue-500';
    return 'bg-slate-500';
  };

  const isBusy = device.flashingActive;

  return (
    <Card
      className={`transition-all duration-100 ${
        device.selected
          ? 'border-primary/50 bg-card/90 shadow-lg shadow-blue-500/5'
          : 'border-border bg-card/45 hover:border-slate-700'
      }`}
    >
      <CardContent className="p-4 flex flex-col gap-3">
        {/* Top Details Header */}
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-3 min-w-0">
            <Checkbox
              checked={device.selected}
              disabled={isBusy}
              onCheckedChange={() => onToggleSelect(device.portName)}
              aria-label={`Select ${device.portName}`}
            />

            <div className="flex items-center gap-2 flex-wrap min-w-0">
              <span className="flex items-center gap-1.5 text-sm font-bold text-blue-400 font-mono tracking-wide select-all">
                <Usb className="w-4 h-4 text-blue-400 shrink-0" />
                {device.portName}
              </span>

              {device.chipName && (
                <Badge variant="default" className="font-mono text-[10px]">
                  <Cpu className="w-3 h-3" />
                  {device.chipName}
                </Badge>
              )}
            </div>
          </div>

          <Badge
            variant={getStatusVariant(device.status)}
            className={`uppercase tracking-wider text-[10px] ${
              ['Connecting', 'Synchronizing', 'Erasing', 'Writing', 'Verifying'].includes(
                device.status
              )
                ? 'animate-pulse'
                : ''
            }`}
          >
            {device.status}
          </Badge>
        </div>

        {/* Dedicated MAC Details Box (MAC & EMAC only, no USB bridge VID/PID/SN clutter) */}
        <div className="rounded-lg bg-secondary/45 border border-border px-3 py-2 flex items-center justify-between gap-2 flex-wrap text-[11px] font-mono">
          <div className="flex items-center gap-3 flex-wrap">
            {device.macAddress ? (
              <span
                className="flex items-center gap-1.5 text-blue-300 font-semibold select-all"
                title="Device MAC Address"
              >
                <Wifi className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                <span className="text-muted-foreground font-sans text-[10px] uppercase">MAC:</span>
                {device.macAddress}
              </span>
            ) : device.macLoading ? (
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400" />
                Reading MAC address...
              </span>
            ) : (
              <span className="flex items-center gap-1.5 text-muted-foreground">
                <Wifi className="w-3.5 h-3.5 text-slate-500" />
                MAC: Unavailable
              </span>
            )}

            {device.emacAddress && (
              <span
                className="flex items-center gap-1.5 text-teal-300 font-semibold select-all"
                title="Ethernet MAC (EMAC)"
              >
                <Network className="w-3.5 h-3.5 text-teal-400 shrink-0" />
                <span className="text-muted-foreground font-sans text-[10px] uppercase">EMAC:</span>
                {device.emacAddress}
              </span>
            )}
          </div>

          {!device.macAddress && !device.macLoading && !isBusy && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => onRetryReadMac(device.portName)}
              className="h-6 px-2 text-[10px] text-blue-400 hover:text-blue-300"
            >
              <RotateCw className="w-3 h-3" />
              Read MAC
            </Button>
          )}
        </div>

        {/* Progress Bar */}
        {(device.flashingActive || device.status === 'Completed' || device.status === 'Failed') && (
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between text-xs font-semibold">
              <span className="truncate max-w-[75%] text-slate-300">{device.stageText}</span>
              <span className="font-mono text-foreground">{device.progress}%</span>
            </div>
            <Progress
              value={device.progress}
              indicatorClassName={getProgressIndicatorClass(device.status)}
            />
          </div>
        )}

        {/* Terminal logs console */}
        <div className="relative rounded-lg border border-border overflow-hidden">
          <div className="flex items-center justify-between bg-slate-950/90 px-3 py-1.5 border-b border-border text-[10px] text-muted-foreground font-semibold select-none">
            <div className="flex items-center gap-1.5">
              <Terminal className="w-3.5 h-3.5 text-slate-500" />
              <span>Terminal Output</span>
            </div>

            {device.logs.length > 0 && (
              <button
                type="button"
                onClick={handleCopyLogs}
                className="px-1.5 py-0.5 hover:bg-secondary text-muted-foreground hover:text-foreground rounded transition-colors flex items-center gap-1 cursor-pointer"
                title="Copy terminal logs"
              >
                {copied ? (
                  <Check className="w-3 h-3 text-emerald-400" />
                ) : (
                  <Copy className="w-3 h-3" />
                )}
                <span>{copied ? 'Copied' : 'Copy'}</span>
              </button>
            )}
          </div>

          <div
            ref={logContainerRef}
            className="terminal-font text-[10px] bg-black/80 p-2.5 h-28 overflow-y-auto terminal-scrollbar select-text leading-relaxed text-slate-300"
          >
            {device.logs.length === 0 ? (
              <span className="text-slate-600 italic">No output logs. Ready for flashing...</span>
            ) : (
              device.logs.map((log, i) => (
                <div key={i} className="whitespace-pre-wrap break-all">
                  {log}
                </div>
              ))
            )}
          </div>
        </div>

        {/* Error Cause Alert Info (If Failed) */}
        {device.status === 'Failed' && device.errorReason && (
          <div className="bg-red-950/30 border border-red-500/35 p-2.5 rounded-lg text-[11px] text-red-300 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Possible Cause:</p>
              <p className="leading-normal text-red-200/90">{device.errorReason}</p>
            </div>
          </div>
        )}

        {/* Card Action Controls Footer */}
        <div className="flex items-center justify-end gap-2">
          {device.status === 'Failed' && (
            <Button
              variant="destructive"
              size="sm"
              disabled={!canFlash}
              onClick={() => onFlashSingle(device.portName)}
            >
              <RotateCw className="w-3.5 h-3.5" />
              Retry Flash
            </Button>
          )}

          {!device.flashingActive && device.status !== 'Failed' && (
            <Button
              variant="secondary"
              size="sm"
              onClick={() => onFlashSingle(device.portName)}
              disabled={!device.selected || !canFlash}
              className="hover:bg-primary hover:text-primary-foreground hover:border-primary"
            >
              <Zap className="w-3.5 h-3.5 text-blue-400" />
              Flash Device
            </Button>
          )}
        </div>
      </CardContent>
    </Card>
  );
};
