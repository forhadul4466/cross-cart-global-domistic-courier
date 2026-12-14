export interface LockerDevice {
  key: string;
  lockerId: string;
  lockerCode: string;
  lockerName: string;
  pairedAt: string;
  /** Local lock-controller bridge for this site (optional). */
  bridgeUrl?: string;
}

const STORAGE_KEY = 'crosscart-locker-device-v1';

export function loadDevice(): LockerDevice | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed?.key || !parsed?.lockerId) return null;
    return parsed as LockerDevice;
  } catch {
    return null;
  }
}

export function saveDevice(device: LockerDevice): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(device));
}

export function clearDevice(): void {
  localStorage.removeItem(STORAGE_KEY);
}
