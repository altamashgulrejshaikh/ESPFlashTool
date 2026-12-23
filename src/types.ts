export interface PortInfo {
  portName: string;
  displayName: string;
  vendorId?: string;
  productId?: string;
  serialNumber?: string;
  manufacturer?: string;
  status?: string;
}

export interface FirmwareFile {
  name: string;
  path: string;
  size: number;
  modified: string;
  address: string; // hex address string e.g. "0x1000" or "0x0000"
  exists: boolean;
}

export type FirmwareMode = 'application' | 'complete' | 'single';
export type ChipType = 'ESP8266' | 'ESP32' | 'ESP32-S3' | 'ESP32-C3' | 'ESP32-C6';

export interface FirmwareConfig {
  mode: FirmwareMode;
  chipType: ChipType;
  files: FirmwareFile[];
}

export interface FlashSettings {
  baudRate: number;
  eraseBeforeFlash: boolean;
  verifyAfterFlash: boolean;
  autoReset: boolean;
  chipType?: ChipType;
}

export type DeviceStatus =
  | 'Waiting'
  | 'Connecting'
  | 'Synchronizing'
  | 'Erasing'
  | 'Writing'
  | 'Verifying'
  | 'Completed'
  | 'Failed'
  | 'Cancelled'
  | 'Disconnected';

export interface DeviceFlashState {
  portName: string;
  selected: boolean;
  info?: PortInfo;
  status: DeviceStatus;
  progress: number; // 0 to 100
  stageText: string;
  speed?: string;
  eta?: string;
  logs: string[];
  chipName?: string;
  macAddress?: string;
  emacAddress?: string;
  macLoading?: boolean;
  errorReason?: string;
  flashingActive: boolean;
}

export interface AppConfig {
  firmware: FirmwareConfig | null;
  settings: FlashSettings;
  theme?: 'dark' | 'light';
}

declare global {
  interface Window {
    electron: {
      listPorts: () => Promise<PortInfo[]>;
      checkEsptool: () => Promise<{ ok: boolean; error?: string; cmd?: string }>;
      flashId: (portName: string) => Promise<{ ok: boolean; output?: string; error?: string }>;
      readMac: (portName: string) => Promise<{
        ok: boolean;
        mac?: string;
        emac?: string;
        chipName?: string;
        error?: string;
      }>;
      selectFiles: () => Promise<Array<{
        name: string;
        path: string;
        size: number;
        modified: string;
      }> | null>;
      getPathForFile: (file: File) => string;
      flashDevice: (payload: {
        portName: string;
        baudRate: number;
        eraseAll: boolean;
        autoReset?: boolean;
        chipType?: string;
        files: Array<{ path: string; address: string }>;
      }) => Promise<{ ok: boolean; error?: string }>;
      cancelFlash: (portName: string) => Promise<{ ok: boolean; error?: string }>;
      onFlashProgress: (cb: (data: { portName: string; line: string }) => void) => () => void;
      onFlashDone: (cb: (data: { portName: string; success: boolean; error?: string }) => void) => () => void;
      onPnpMetadataUpdated?: (cb: () => void) => () => void;
      loadConfig: () => Promise<any>;
      saveConfig: (config: any) => Promise<boolean>;
      verifyFiles: (filePaths: string[]) => Promise<Record<string, boolean>>;
      readFileAsBuffer: (filePath: string) => Promise<Uint8Array>;
    };
  }
}
