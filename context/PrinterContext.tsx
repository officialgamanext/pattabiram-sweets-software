'use client';

import React, { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import { generateTestReceipt, generateReceiptEscPos, ReceiptData } from '@/lib/escpos';
import {
  getBusinessSettings,
  getBusinessSettingsSync,
  useBusinessSettings,
  formatStoreAddress,
  formatStorePhone,
  calculateTax,
} from '@/lib/businessSettings';
import { toast } from '@/context/ToastContext';

export type PrinterType = 'USB' | 'Bluetooth' | 'None';
export type UsbSubtype = 'WebUSB' | 'Serial' | 'None';
export type PaperWidth = '58mm' | '80mm';

interface PrinterContextType {
  isConnected: boolean;
  printerType: PrinterType;
  usbSubtype: UsbSubtype;
  printerName: string;
  paperWidth: PaperWidth;
  isPrinting: boolean;
  statusMessage: string;
  lastError: string | null;
  connectUsbPrinter: () => Promise<boolean>;
  connectWebUsbPrinter: () => Promise<boolean>;
  connectUsbSerialPrinter: () => Promise<boolean>;
  connectBluetoothPrinter: () => Promise<boolean>;
  disconnectPrinter: () => Promise<void>;
  printRaw: (data: Uint8Array | string) => Promise<boolean>;
  printTestSlip: () => Promise<boolean>;
  printReceipt: (data: ReceiptData) => Promise<boolean>;
  printWindow: () => void;
  setPaperWidth: (width: PaperWidth) => void;
  clearError: () => void;
}

const PrinterContext = createContext<PrinterContextType | undefined>(undefined);

// Known thermal printer BLE service UUIDs
const BLE_SERVICES = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-9fafd205e455',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ae00-0000-1000-8000-00805f9b34fb',
  '00001800-0000-1000-8000-00805f9b34fb',
  '00001801-0000-1000-8000-00805f9b34fb',
];

const SAVED_PRINTER_KEY = 'pattabiram_printer_saved_device';

interface SavedPrinterProfile {
  type: 'USB' | 'Bluetooth';
  usbSubtype?: UsbSubtype;
  vendorId?: number;
  productId?: number;
  serialNumber?: string;
  productName?: string;
  bluetoothId?: string;
  bluetoothName?: string;
}

function readSavedPrinter(): SavedPrinterProfile | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(SAVED_PRINTER_KEY);
    return raw ? (JSON.parse(raw) as SavedPrinterProfile) : null;
  } catch {
    return null;
  }
}

function writeSavedPrinter(profile: SavedPrinterProfile): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(SAVED_PRINTER_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage errors
  }
}

function clearSavedPrinter(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(SAVED_PRINTER_KEY);
  } catch {
    // ignore storage errors
  }
}

export const PrinterProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { settings: liveBusinessSettings } = useBusinessSettings();
  const [isConnected, setIsConnected] = useState<boolean>(false);
  const [printerType, setPrinterType] = useState<PrinterType>('None');
  const [usbSubtype, setUsbSubtype] = useState<UsbSubtype>('None');
  const [printerName, setPrinterName] = useState<string>('');
  const [paperWidth, setPaperWidthState] = useState<PaperWidth>('80mm');
  const [isPrinting, setIsPrinting] = useState<boolean>(false);
  const [statusMessage, setStatusMessage] = useState<string>('Ready');
  const [lastError, setLastError] = useState<string | null>(null);

  // Active hardware handles kept in refs to avoid re-rendering
  const serialPortRef = useRef<any>(null);
  const bleDeviceRef = useRef<any>(null);
  const bleCharacteristicRef = useRef<any>(null);
  const usbDeviceRef = useRef<any>(null);
  const usbInterfaceRef = useRef<number | null>(null);
  const usbEndpointRef = useRef<number | null>(null);
  const printQueueRef = useRef<Promise<boolean>>(Promise.resolve(true));
  const autoReconnectRanRef = useRef<boolean>(false);

  // Load saved preferences on mount
  useEffect(() => {
    try {
      const v2Migrated = localStorage.getItem('pattabiram_printer_v2_migrated');
      const savedWidth = localStorage.getItem('pattabiram_printer_width') as PaperWidth;

      if (!v2Migrated) {
        // Automatically default all devices to 80mm so full 3-inch paper width is occupied
        setPaperWidthState('80mm');
        localStorage.setItem('pattabiram_printer_width', '80mm');
        localStorage.setItem('pattabiram_printer_v2_migrated', 'true');
      } else if (savedWidth === '58mm' || savedWidth === '80mm') {
        setPaperWidthState(savedWidth);
      } else {
        setPaperWidthState('80mm');
        localStorage.setItem('pattabiram_printer_width', '80mm');
      }
    } catch {
      // ignore
    }
  }, []);

  const setPaperWidth = (width: PaperWidth) => {
    setPaperWidthState(width);
    try {
      localStorage.setItem('pattabiram_printer_width', width);
      localStorage.setItem('pattabiram_printer_v2_migrated', 'true');
    } catch {
      // ignore
    }
  };

  const clearError = () => setLastError(null);

  // Release hardware handles without clearing the saved auto-reconnect profile
  const releaseHardwareHandles = useCallback(async () => {
    if (serialPortRef.current) {
      try {
        await printQueueRef.current.catch(() => {});
        if (serialPortRef.current.writable && !serialPortRef.current.writable.locked) {
          await serialPortRef.current.close();
        }
      } catch {
        // ignore
      }
      serialPortRef.current = null;
    }

    if (bleDeviceRef.current && bleDeviceRef.current.gatt && bleDeviceRef.current.gatt.connected) {
      try {
        bleDeviceRef.current.gatt.disconnect();
      } catch {
        // ignore
      }
    }
    bleDeviceRef.current = null;
    bleCharacteristicRef.current = null;

    if (usbDeviceRef.current) {
      try {
        if (usbInterfaceRef.current !== null) {
          try {
            await usbDeviceRef.current.releaseInterface(usbInterfaceRef.current);
          } catch {
            // ignore
          }
        }
        await usbDeviceRef.current.close();
      } catch {
        // ignore
      }
      usbDeviceRef.current = null;
      usbInterfaceRef.current = null;
      usbEndpointRef.current = null;
    }

    setIsConnected(false);
    setPrinterType('None');
    setUsbSubtype('None');
    setPrinterName('');
    setStatusMessage('Disconnected');
  }, []);

  // Disconnect active printer (manual action clears saved auto-reconnect target)
  const disconnectPrinter = useCallback(async () => {
    try {
      clearSavedPrinter();
      await releaseHardwareHandles();
    } catch (e: any) {
      console.error('Error disconnecting printer:', e);
    }
  }, [releaseHardwareHandles]);

  // Shared setup for a granted WebUSB device (used by manual connect and silent auto-reconnect)
  const attachWebUsbDevice = useCallback(async (device: any, showToast: boolean): Promise<boolean> => {
    await releaseHardwareHandles();

    if (!device.opened) {
      await device.open();
    }
    if (!device.configuration) {
      await device.selectConfiguration(1);
    }

    let targetInterfaceNumber: number | null = null;
    let targetEndpointNumber: number | null = null;

    if (device.configuration && device.configuration.interfaces) {
      for (const iface of device.configuration.interfaces) {
        for (const alt of iface.alternates) {
          const outEp = alt.endpoints.find((ep: any) => ep.direction === 'out');
          if (outEp) {
            targetInterfaceNumber = iface.interfaceNumber;
            targetEndpointNumber = outEp.endpointNumber;
            break;
          }
        }
        if (targetEndpointNumber !== null) break;
      }
    }

    const ifaceToClaim = targetInterfaceNumber !== null ? targetInterfaceNumber : 0;
    const epToUse = targetEndpointNumber !== null ? targetEndpointNumber : 1;

    try {
      await device.claimInterface(ifaceToClaim);
    } catch (claimErr: any) {
      console.warn('Interface claim notice:', claimErr);
    }

    usbDeviceRef.current = device;
    usbInterfaceRef.current = ifaceToClaim;
    usbEndpointRef.current = epToUse;

    const devName = device.productName || device.manufacturerName || 'USB Thermal Receipt Printer';
    setIsConnected(true);
    setPrinterType('USB');
    setUsbSubtype('WebUSB');
    setPrinterName(devName);
    setStatusMessage(`Connected via WebUSB: ${devName}`);

    writeSavedPrinter({
      type: 'USB',
      usbSubtype: 'WebUSB',
      vendorId: device.vendorId,
      productId: device.productId,
      serialNumber: device.serialNumber || undefined,
      productName: devName,
    });

    if (showToast) {
      toast.success('Printer Connected', `Connected to ${devName}`);
    }
    return true;
  }, [releaseHardwareHandles]);

  // Shared setup for a granted Web Serial port
  const attachSerialPort = useCallback(async (port: any, showToast: boolean): Promise<boolean> => {
    await releaseHardwareHandles();

    if (!port.readable && !port.writable) {
      await port.open({ baudRate: 9600 });
    }

    serialPortRef.current = port;
    setIsConnected(true);
    setPrinterType('USB');
    setUsbSubtype('Serial');

    const info = port.getInfo ? port.getInfo() : {};
    const devTitle = info.usbVendorId
      ? `USB Serial Printer (VID:${info.usbVendorId.toString(16).toUpperCase()})`
      : 'USB Serial Thermal Printer';

    setPrinterName(devTitle);
    setStatusMessage(`Connected via Serial: ${devTitle}`);

    writeSavedPrinter({
      type: 'USB',
      usbSubtype: 'Serial',
      vendorId: info.usbVendorId,
      productId: info.usbProductId,
      productName: devTitle,
    });

    if (showToast) {
      toast.success('Serial Printer Connected', `Connected to ${devTitle}`);
    }
    return true;
  }, [releaseHardwareHandles]);

  // Shared setup for a granted Web Bluetooth device
  const attachBluetoothDevice = useCallback(async (device: any, showToast: boolean): Promise<boolean> => {
    await releaseHardwareHandles();

    setStatusMessage(`Pairing with ${device.name || 'Bluetooth Device'}...`);
    const server = await device.gatt.connect();

    device.addEventListener('gattserverdisconnected', () => {
      if (bleDeviceRef.current === device) {
        bleDeviceRef.current = null;
        bleCharacteristicRef.current = null;
        setIsConnected(false);
        setPrinterType('None');
        setUsbSubtype('None');
        setPrinterName('');
        setStatusMessage('Bluetooth printer disconnected');
      }
    });

    let writeChar: any = null;
    const services = await server.getPrimaryServices();

    for (const service of services) {
      try {
        const characteristics = await service.getCharacteristics();
        for (const char of characteristics) {
          if (char.properties.write || char.properties.writeWithoutResponse) {
            writeChar = char;
            break;
          }
        }
        if (writeChar) break;
      } catch {
        // continue checking other services
      }
    }

    bleDeviceRef.current = device;
    bleCharacteristicRef.current = writeChar;

    const devName = device.name || 'Bluetooth Thermal Printer';
    setIsConnected(true);
    setPrinterType('Bluetooth');
    setUsbSubtype('None');
    setPrinterName(devName);
    setStatusMessage(`Connected to ${devName}`);

    writeSavedPrinter({
      type: 'Bluetooth',
      bluetoothId: device.id,
      bluetoothName: devName,
    });

    if (showToast) {
      toast.success('Bluetooth Connected', `Connected to ${devName}`);
    }
    return true;
  }, [releaseHardwareHandles]);

  // 1. Primary USB Connection: Web USB Direct
  const connectWebUsbPrinter = useCallback(async (): Promise<boolean> => {
    setLastError(null);
    setStatusMessage('Connecting to Web USB Printer...');

    try {
      if (typeof navigator === 'undefined' || !('usb' in navigator)) {
        const msg = 'Web USB is not supported in this browser. Use Google Chrome or Microsoft Edge.';
        setLastError(msg);
        setStatusMessage(msg);
        toast.warning('Browser Not Supported', msg);
        return false;
      }

      const usb = (navigator as any).usb;
      const device = await usb.requestDevice({
        filters: [
          { classCode: 7 },   // Standard USB Printer Class
          { classCode: 255 }, // Vendor Specific POS chip Class
          { classCode: 0 },   // Composite USB device Class
        ],
      });

      return await attachWebUsbDevice(device, true);
    } catch (err: any) {
      if (err.name === 'NotFoundError' || err.message?.includes('No device selected') || err.message?.includes('cancelled')) {
        setStatusMessage('USB pairing cancelled.');
        return false;
      }
      console.error('WebUSB pairing error:', err);
      let msg = err.message || 'Failed to connect via WebUSB.';
      if (msg.includes('Access denied') || msg.includes('SecurityError')) {
        msg = 'Access denied. The Windows printer driver may be claiming this USB device. You can use Browser Print directly.';
      }
      setLastError(msg);
      setStatusMessage(`USB error: ${msg}`);
      toast.error('USB Pairing Failed', msg);
      return false;
    }
  }, [attachWebUsbDevice]);

  // 2. Secondary USB Connection: Web Serial (COM port)
  const connectUsbSerialPrinter = useCallback(async (): Promise<boolean> => {
    setLastError(null);
    setStatusMessage('Selecting USB Serial / COM Port...');

    try {
      if (typeof navigator === 'undefined' || !('serial' in navigator)) {
        const msg = 'Web Serial API is not supported in this browser. Please use Chrome or Edge.';
        setLastError(msg);
        setStatusMessage(msg);
        toast.warning('Browser Not Supported', msg);
        return false;
      }

      const serial = (navigator as any).serial;
      const port = await serial.requestPort();
      return await attachSerialPort(port, true);
    } catch (err: any) {
      if (err.name === 'NotFoundError' || err.message?.includes('No port selected') || err.message?.includes('cancelled')) {
        setStatusMessage('Serial port selection cancelled.');
        return false;
      }
      console.error('Serial port error:', err);
      const msg = err.message || 'Failed to open serial port. The port may be locked by Windows or in use.';
      setLastError(msg);
      setStatusMessage(`Serial error: ${msg}`);
      toast.error('Serial Open Failed', msg);
      return false;
    }
  }, [attachSerialPort]);

  // Default USB button action: tries WebUSB first (standard for direct USB thermal printers)
  const connectUsbPrinter = useCallback(async (): Promise<boolean> => {
    if (typeof navigator !== 'undefined' && 'usb' in navigator) {
      return await connectWebUsbPrinter();
    }
    if (typeof navigator !== 'undefined' && 'serial' in navigator) {
      return await connectUsbSerialPrinter();
    }
    return false;
  }, [connectWebUsbPrinter, connectUsbSerialPrinter]);

  // Connect Bluetooth Printer (Web Bluetooth API)
  const connectBluetoothPrinter = useCallback(async (): Promise<boolean> => {
    setLastError(null);
    setStatusMessage('Searching for Bluetooth Thermal Printers...');

    try {
      if (typeof navigator === 'undefined' || !(navigator as any).bluetooth) {
        const errMsg = 'Web Bluetooth API is not supported in this browser. Please use Chrome or Edge with Bluetooth enabled.';
        setLastError(errMsg);
        setStatusMessage(errMsg);
        toast.warning('Bluetooth Not Supported', errMsg);
        return false;
      }

      const bluetooth = (navigator as any).bluetooth;
      const device = await bluetooth.requestDevice({
        acceptAllDevices: true,
        optionalServices: BLE_SERVICES,
      });

      return await attachBluetoothDevice(device, true);
    } catch (err: any) {
      if (err.name === 'NotFoundError' || err.message?.includes('User cancelled')) {
        setStatusMessage('Bluetooth pairing cancelled.');
        return false;
      }
      console.error('Bluetooth connection error:', err);
      const msg = err.message || 'Failed to connect to Bluetooth printer.';
      setLastError(msg);
      setStatusMessage(`Bluetooth error: ${msg}`);
      return false;
    }
  }, [attachBluetoothDevice]);

  // Auto-reconnect previously connected printer on page reload + handle USB hot-unplug
  useEffect(() => {
    if (autoReconnectRanRef.current || typeof navigator === 'undefined') return;
    autoReconnectRanRef.current = true;

    const saved = readSavedPrinter();
    if (!saved) return;

    const tryAutoReconnect = async () => {
      try {
        if (saved.type === 'USB' && saved.usbSubtype === 'WebUSB' && 'usb' in navigator) {
          const usb = (navigator as any).usb;
          const devices: any[] = await usb.getDevices();
          const match =
            devices.find((d) => {
              if (saved.serialNumber && d.serialNumber) {
                return d.serialNumber === saved.serialNumber && d.vendorId === saved.vendorId && d.productId === saved.productId;
              }
              return d.vendorId === saved.vendorId && d.productId === saved.productId;
            }) || (devices.length === 1 ? devices[0] : null);

          if (match) {
            await attachWebUsbDevice(match, false);
          }
        } else if (saved.type === 'USB' && saved.usbSubtype === 'Serial' && 'serial' in navigator) {
          const serial = (navigator as any).serial;
          const ports: any[] = await serial.getPorts();
          const match =
            ports.find((p) => {
              const info = p.getInfo ? p.getInfo() : {};
              return saved.vendorId && info.usbVendorId === saved.vendorId && info.usbProductId === saved.productId;
            }) || (ports.length === 1 ? ports[0] : null);

          if (match) {
            await attachSerialPort(match, false);
          }
        } else if (saved.type === 'Bluetooth' && (navigator as any).bluetooth?.getDevices) {
          const bt = (navigator as any).bluetooth;
          const devices: any[] = await bt.getDevices();
          const match =
            devices.find(
              (d) =>
                (saved.bluetoothId && d.id === saved.bluetoothId) ||
                (saved.bluetoothName && d.name === saved.bluetoothName)
            ) || (devices.length === 1 ? devices[0] : null);

          if (match) {
            await attachBluetoothDevice(match, false);
          }
        }
      } catch (err) {
        // Silent auto-reconnect failure (device unplugged or permission unavailable) should not error-popup on reload
        console.warn('Printer auto-reconnect skipped:', err);
      }
    };

    tryAutoReconnect();

    if ('usb' in navigator && typeof (navigator as any).usb.addEventListener === 'function') {
      const usb = (navigator as any).usb;
      const onUsbDisconnect = (e: any) => {
        if (usbDeviceRef.current && e?.device === usbDeviceRef.current) {
          usbDeviceRef.current = null;
          usbInterfaceRef.current = null;
          usbEndpointRef.current = null;
          setIsConnected(false);
          setPrinterType('None');
          setUsbSubtype('None');
          setPrinterName('');
          setStatusMessage('USB printer unplugged');
        }
      };
      const onUsbConnect = (e: any) => {
        const currentSaved = readSavedPrinter();
        if (
          !usbDeviceRef.current &&
          currentSaved?.type === 'USB' &&
          currentSaved.usbSubtype === 'WebUSB' &&
          e?.device &&
          e.device.vendorId === currentSaved.vendorId &&
          e.device.productId === currentSaved.productId
        ) {
          attachWebUsbDevice(e.device, false).catch(() => {});
        }
      };
      usb.addEventListener('disconnect', onUsbDisconnect);
      usb.addEventListener('connect', onUsbConnect);
      return () => {
        usb.removeEventListener('disconnect', onUsbDisconnect);
        usb.removeEventListener('connect', onUsbConnect);
      };
    }
  }, [attachWebUsbDevice, attachSerialPort, attachBluetoothDevice]);

  // Stream raw bytes / ESC/POS commands to active hardware device
  const printRaw = useCallback((data: Uint8Array | string): Promise<boolean> => {
    const executePrint = async (): Promise<boolean> => {
      setIsPrinting(true);
      setStatusMessage('Sending print job...');
      setLastError(null);

      const bytes: Uint8Array =
        typeof data === 'string' ? new TextEncoder().encode(data) : data;

      try {
        // 1. USB Serial Port Stream
        if (printerType === 'USB' && serialPortRef.current) {
          const port = serialPortRef.current;
          if (!port.writable) {
            throw new Error('USB Serial port is not writable or was disconnected.');
          }

          // If locked, wait briefly for preceding task to release
          let attempts = 0;
          while (port.writable.locked && attempts < 10) {
            await new Promise((res) => setTimeout(res, 50));
            attempts++;
          }

          if (port.writable.locked) {
            throw new Error('USB Serial stream is busy. Please try again.');
          }

          const writer = port.writable.getWriter();
          try {
            await writer.write(bytes);
          } finally {
            try {
              writer.releaseLock();
            } catch (lockErr) {
              console.warn('Failed to release writer lock:', lockErr);
            }
          }

          setStatusMessage('Print completed successfully via Serial');
          return true;
        }

        // 2. Web USB Direct Transfer
        if (printerType === 'USB' && usbDeviceRef.current) {
          const device = usbDeviceRef.current;
          const ep = usbEndpointRef.current || 1;

          // Verify connection is open and interface claimed
          if (!device.opened) {
            await device.open();
            if (!device.configuration) {
              await device.selectConfiguration(1);
            }
            if (usbInterfaceRef.current !== null) {
              await device.claimInterface(usbInterfaceRef.current);
            }
          }

          // Clear any lingering endpoint halt / stall from previous print jobs
          try {
            await device.clearHalt('out', ep);
          } catch {
            // ignore if not halted
          }

          // Stream bytes in chunks (64 bytes per packet for USB Full-Speed printer buffer safety)
          const chunkSize = 64;
          for (let i = 0; i < bytes.length; i += chunkSize) {
            const chunk = bytes.slice(i, i + chunkSize);
            let chunkSent = false;
            let lastErr: any = null;

            for (let attempt = 0; attempt < 3; attempt++) {
              try {
                const res = await device.transferOut(ep, chunk);
                if (res.status === 'ok') {
                  chunkSent = true;
                  break;
                }
              } catch (e: any) {
                lastErr = e;
                // Attempt to clear endpoint halt
                try {
                  await device.clearHalt('out', ep);
                } catch {
                  // ignore
                }
                await new Promise((r) => setTimeout(r, 20));
              }
            }

            if (!chunkSent) {
              console.error('WebUSB chunk failure at offset', i, lastErr);
              throw lastErr || new Error(`USB transfer stalled at byte ${i}`);
            }

            // Pacing delay (5ms) to give the printer's microcontroller FIFO buffer time to drain
            if (i + chunkSize < bytes.length) {
              await new Promise((r) => setTimeout(r, 5));
            }
          }

          setStatusMessage('Print completed via WebUSB');
          return true;
        }

        // 3. Bluetooth BLE Stream in chunks (max 128 bytes / chunk)
        if (printerType === 'Bluetooth' && bleCharacteristicRef.current) {
          const char = bleCharacteristicRef.current;
          const chunkSize = 128; // safe BLE packet size for ESC/POS
          for (let i = 0; i < bytes.length; i += chunkSize) {
            const chunk = bytes.slice(i, i + chunkSize);
            if (char.writeValueWithoutResponse) {
              await char.writeValueWithoutResponse(chunk);
            } else {
              await char.writeValue(chunk);
            }
            // Micro delay to avoid BLE buffer saturation
            await new Promise((res) => setTimeout(res, 25));
          }
          setStatusMessage('Print completed via Bluetooth');
          return true;
        }

        // Fallback: If no hardware printer is connected, trigger browser print
        setStatusMessage('No direct thermal printer connected. Opening system print...');
        window.print();
        return true;
      } catch (err: any) {
        console.error('Print execution error:', err);
        const msg = err.message || 'Print job failed.';
        setLastError(msg);
        setStatusMessage(`Print failed: ${msg}`);
        return false;
      } finally {
        setIsPrinting(false);
      }
    };

    // Serialize print operations through queue
    const nextTask = printQueueRef.current
      .catch(() => false)
      .then(() => executePrint());

    printQueueRef.current = nextTask;
    return nextTask;
  }, [printerType]);

  // Quick Test Slip Print
  const printTestSlip = useCallback(async (): Promise<boolean> => {
    const rawBytes = generateTestReceipt(paperWidth);
    return await printRaw(rawBytes);
  }, [paperWidth, printRaw]);

  // Formatted Receipt Print (Auto-enriches with live business settings from Settings page)
  const printReceipt = useCallback(
    async (data: ReceiptData): Promise<boolean> => {
      const s = liveBusinessSettings || (await getBusinessSettings()) || getBusinessSettingsSync();
      const isInclusive = (data.taxType || s.gstType) !== 'exclusive';
      const baseForTax = isInclusive ? (data.grandTotal || data.subtotal) : (data.taxableAmount || data.subtotal);
      const taxCalc = calculateTax(baseForTax, s);
      const enrichedData: ReceiptData = {
        ...data,
        taxType: data.taxType || taxCalc.taxType,
        tax: data.tax !== undefined && data.tax > 0 ? data.tax : taxCalc.totalTax,
        cgstAmount: data.cgstAmount !== undefined ? data.cgstAmount : taxCalc.cgstAmount,
        sgstAmount: data.sgstAmount !== undefined ? data.sgstAmount : taxCalc.sgstAmount,
        cgstPercent: data.cgstPercent !== undefined ? data.cgstPercent : taxCalc.cgstPercent,
        sgstPercent: data.sgstPercent !== undefined ? data.sgstPercent : taxCalc.sgstPercent,
        taxableAmount: data.taxableAmount !== undefined ? data.taxableAmount : taxCalc.taxableAmount,
        subtotal: isInclusive ? (data.taxableAmount !== undefined ? data.taxableAmount : taxCalc.taxableAmount) : data.subtotal,
        storeName: (data.storeName && data.storeName.trim() && data.storeName !== 'PATTABIRAM SWEETS') ? data.storeName : (s.businessName || 'PATTABIRAM SWEETS'),
        storeTagline: (data.storeTagline && data.storeTagline.trim()) || s.tagline,
        storeAddress: (data.storeAddress && data.storeAddress.trim() && !data.storeAddress.includes('12, Main Road, Pattabiram')) ? data.storeAddress : formatStoreAddress(s),
        storePhone: (data.storePhone && data.storePhone.trim() && !data.storePhone.includes('98765 43210')) ? data.storePhone : formatStorePhone(s),
        storeEmail: (data.storeEmail && data.storeEmail.trim()) || s.email,
        storeGst: (data.storeGst && data.storeGst.trim()) || s.gstNumber,
        storeFssai: (data.storeFssai && data.storeFssai.trim()) || s.fssaiNumber,
        storeWebsite: (data.storeWebsite && data.storeWebsite.trim()) || s.website,
        footerNote: (data.footerNote && !data.footerNote.includes('Order verified')) ? data.footerNote : (s.footerNote || data.footerNote || 'Thank you for choosing Pattabiram Sweets! Visit again!'),
      };

      const rawBytes = generateReceiptEscPos(enrichedData, paperWidth);
      return await printRaw(rawBytes);
    },
    [liveBusinessSettings, paperWidth, printRaw]
  );

  // Standard window.print fallback
  const printWindow = useCallback(() => {
    window.print();
  }, []);

  return (
    <PrinterContext.Provider
      value={{
        isConnected,
        printerType,
        usbSubtype,
        printerName,
        paperWidth,
        isPrinting,
        statusMessage,
        lastError,
        connectUsbPrinter,
        connectWebUsbPrinter,
        connectUsbSerialPrinter,
        connectBluetoothPrinter,
        disconnectPrinter,
        printRaw,
        printTestSlip,
        printReceipt,
        printWindow,
        setPaperWidth,
        clearError,
      }}
    >
      {children}
    </PrinterContext.Provider>
  );
};

export const usePrinter = (): PrinterContextType => {
  const context = useContext(PrinterContext);
  if (!context) {
    throw new Error('usePrinter must be used within a PrinterProvider');
  }
  return context;
};
