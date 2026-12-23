# Product Requirements Document (PRD)
## ESPFlash Studio — Multi-Device Production Firmware Flasher

**Version:** 1.0.6  
**Target Platform:** Windows (x64 Portable Desktop Application)  
**Target Audience:** Hardware Production & Manufacturing Team  

---

## 1. Executive Summary & Purpose

**ESPFlash Studio** is an offline-ready desktop utility built specifically for the **Production Team** to streamline firmware programming across **ESP32** and **ESP8266** hardware devices.

### 1.1 Problem Statement
In the current production workflow, technicians flash firmware into ESP chips **one device at a time** using sequential single-device tools or manual command-line scripts. This creates several operational bottlenecks:
- **Slow Production Throughput:** Flashing boards one by one scales linearly with unit count and consumes significant operator time per batch.
- **Manual Repetitive Effort:** Operators must repeatedly run commands or re-select COM ports and binaries for every single unit.
- **Device Identification Confusion:** When multiple USB-to-UART boards are plugged into a production hub simultaneously, adapters often share identical USB bridge metadata (`VID`, `PID`, `SN`), making it difficult to distinguish physical boards without reading each chip's unique **MAC address**.
- **Web Serial Limitations:** Browser-based Web Serial tools suffer from unreliable COM port detection and permission prompts on Windows production stations.

### 1.2 Project Goal & Business Impact
ESPFlash Studio eliminates the one-by-one flashing bottleneck by enabling operators to:
1. **Flash Multiple Devices Simultaneously:** Connect multiple ESP32 and/or ESP8266 boards over USB and dump firmware into all selected devices in parallel with a single click.
2. **Increase Production Speed:** Parallel flashing across multiple COM ports cuts total batch programming time dramatically compared to sequential flashing.
3. **Ensure Accurate Device Tracking:** Automatically reads and displays each connected chip's unique **MAC** (and **EMAC** for ESP32 devices) directly alongside its COM port.
4. **Provide Reliable Native Execution:** Replaces browser Web Serial APIs with native `esptool` subprocess execution and Windows Registry COM port discovery.

---

## 2. Target Users

| Persona | Role | Primary Needs |
| :--- | :--- | :--- |
| **Production Technician** | Flashes firmware onto assembled PCBs / modules on the production line | Fast multi-device parallel flashing, instant port detection, clear pass/fail status, MAC/EMAC visibility |
| **Production Lead / QA Engineer** | Configures firmware binaries, offsets, and baud rates for a production run | Chipset-specific defaults (ESP8266 vs ESP32), offset validation, erase-before-flash control, copyable logs |

---

## 3. Supported Hardware & Chipsets

The application supports selecting the target chipset from a dropdown menu and configuring flash commands accordingly:

| Chipset | `esptool --chip` | Default Single/App Offset | Notes |
| :--- | :--- | :--- | :--- |
| **ESP8266** | `esp8266` | `0x0000` (`0x1000` for `user1`) | Automatically applies `--flash-size detect`; displays Wi-Fi `MAC` |
| **ESP32** | `esp32` | `0x10000` (`0x1000` bootloader, `0x8000` partitions) | Displays `MAC` and derived `EMAC` (`MAC + 3`) |
| **ESP32-S3** | `esp32s3` | `0x10000` (`0x0000` bootloader, `0x8000` partitions) | Displays `MAC` and derived `EMAC` |
| **ESP32-C3** | `esp32c3` | `0x10000` (`0x0000` bootloader, `0x8000` partitions) | Displays `MAC` and derived `EMAC` |
| **ESP32-C6** | `esp32c6` | `0x10000` (`0x0000` bootloader, `0x8000` partitions) | Displays `MAC` and derived `EMAC` |

---

## 4. Functional Requirements

### FR-1: Fast Device & COM Port Auto-Detection
- Query active Windows COM ports directly via the Windows Registry (`HKLM\HARDWARE\DEVICEMAP\SERIALCOMM`) for sub-10ms detection without blocking the UI thread.
- Auto-poll every 5 seconds when no flash operation is active, plus provide a manual **Refresh Devices** trigger.
- Resolve background PnP metadata asynchronously without stalling port listing.

### FR-2: Multi-Device MAC & EMAC Identification
- When one or multiple devices are connected, automatically query `esptool read-mac` / `read_mac` per port in the background.
- Display **MAC details only** (Base/Wi-Fi `MAC`, plus derived `EMAC` for ESP32 family; `MAC` only for ESP8266) along with the COM port and detected chip badge—omitting noisy USB-UART bridge `VID`/`PID`/`SN` fields.
- Provide a loading state while reading MAC and a manual **Read MAC** retry action per card if a board was not ready on initial connection.
- Parse chip name and MAC/EMAC directly from live flashing logs as well.

### FR-3: Target Chipset Selection Dropdown
- Provide a dedicated **Target Device / Chipset** dropdown (`ESP8266`, `ESP32`, `ESP32-S3`, `ESP32-C3`, `ESP32-C6`) visible at all times inside **Firmware Configuration**.
- Automatically recalculate default hex offsets when switching chipsets (e.g., switching to `ESP8266` sets `.bin` offset to `0x0000`).

### FR-4: File-Based Firmware Upload & Reset Workflow
- Support uploading `.bin` firmware files via native OS file picker (`Upload Firmware` button) or drag-and-drop onto the Firmware Configuration area (folder upload option removed).
- Automatically map standard partitions (`bootloader`, `partition`, `boot_app0`/`ota`, `app`/`main`, `merged`/`factory`) based on the selected chipset.
- Provide a **Clear Firmware** action (in both the toolbar and the Firmware Configuration card) that removes all uploaded files, resets custom offset state, and resets the section into an interactive clickable upload zone.
- Provide an **Advanced** toggle to edit hex offsets (`0x...`), validate hex formatting and duplicate addresses, and reset to defaults.

### FR-5: Concurrent Multi-Device Flashing Engine
- Allow operators to **Select All**, **Deselect All**, or toggle individual devices via checkboxes.
- **Flash Selected Devices** launches parallel `esptool` child processes across all selected ports concurrently.
- Also support single-device **Flash Device** and **Retry Flash** actions on individual cards.
- Stream unbuffered `esptool` stdout/stderr (`PYTHONUNBUFFERED=1`) batched at 40ms intervals to each device card's live progress bar, status badge (`Waiting`, `Connecting`, `Synchronizing`, `Erasing`, `Writing`, `Verifying`, `Completed`, `Failed`), and copyable terminal log console.
- Provide actionable failure diagnostics for common production issues (bootloader sync timeout vs. COM port locked by another program).

### FR-6: Flashing Options & Persistence
- Configurable **Transmission Baud Rate**: `115200`, `230400`, `460800`, `921600`.
- Configurable **Erase Full Flash Before Write** (`--erase-all`).
- Configurable **Auto-Reset Chip and Run Application** (`--after hard-reset` / `hard_reset` vs. `no-reset` / `no_reset`).
- Automatic flash verification indicator (`Verify Flash Contents after Write (Auto)`).
- Persist selected chipset, firmware file paths, offsets, and flashing options across restarts via `userData/config.json`.

---

## 5. Non-Functional Requirements

- **Performance & Responsiveness:** Sub-10ms COM port polling via registry; batched terminal log rendering (40ms window) to maintain smooth UI responsiveness even when flashing multiple boards simultaneously at `921600` baud.
- **Offline Production Ready:** Distributed as a standalone portable Windows executable (`ESPFlash Studio 1.0.6.exe`) requiring no internet access on the factory floor.
- **UI Consistency:** Built with **shadcn/ui** components (`Button`, `Card`, `Badge`, `Checkbox`, `Switch`, `Select`, `Input`, `Progress`), Tailwind CSS v4 dark theme, and Lucide icons.
- **esptool Compatibility:** Supports both `esptool v5+` (hyphenated commands/options) and `esptool v4` and earlier (underscored commands/options), resolving either direct `esptool` CLI or `python -m esptool` / `python3` / `py`.

---

## 6. Technical Architecture

- **Desktop Shell (`electron/main.ts`, `electron/preload.ts`):** Compiled via `esbuild` to CommonJS (`main.cjs`, `preload.cjs`) for reliable execution inside Electron ASAR portable builds. Handles IPC (`list-ports`, `check-esptool`, `read-mac`, `flash-id`, `flash-device`, `cancel-flash`, `select-files`, `verify-files`, `load-config`, `save-config`).
- **Frontend UI (`src/App.tsx`, `src/components/`):** React 19 + TypeScript + Vite 8 + Tailwind CSS v4 + shadcn/ui + Radix UI primitives.
- **Packaging (`package.json`):** Packaged via `electron-builder` into a Windows x64 portable executable (`dist-package/ESPFlash Studio 1.0.6.exe`).

---

## 7. System Prerequisites (Production Station)

1. **OS:** Windows 10 or Windows 11 (x64)
2. **USB-to-Serial Drivers:** Appropriate drivers installed for target boards (e.g., Silicon Labs CP210x, WCH CH340, FTDI, or ESP USB JTAG)
3. **Python & esptool:** `esptool` installed and accessible on system `PATH` (`pip install esptool`)

---

## 8. Release & Distribution

- **Repository:** https://github.com/altamashgulrejshaikh/ESPFlashTool
- **Artifact:** `ESPFlash Studio 1.0.6.exe` (Windows x64 Portable)
- **Distribution Channel:** GitHub Repository (source code + `PRD.md`) and GitHub Releases (`.exe` binary attachment).
