export type LockerStatus = 'AVAILABLE' | 'OCCUPIED' | 'RESERVED' | 'MAINTENANCE' | 'OFFLINE';

export interface LockerCompartment {
  id: string;
  code: string;
  size: 'SMALL' | 'MEDIUM' | 'LARGE' | 'XLARGE' | string;
  status: LockerStatus;
  isActive: boolean;
}

export interface LockerInfo {
  id: string;
  code: string;
  name: string;
  address: string;
  city: string;
  district: string;
  division: string;
  postalCode?: string;
  status: LockerStatus;
  totalSlots: number;
  availableSlots: number;
  occupiedSlots: number;
  temperature?: string;
  isActive: boolean;
  lastPingAt?: string;
}

export interface KioskInfo {
  locker: LockerInfo;
  compartments: LockerCompartment[];
  stats: { total: number; occupied: number; available: number };
  serverTime: string;
}

export interface AccessLog {
  id: string;
  compartmentCode: string | null;
  accessType: string;
  status: string;
  trackingNumber: string | null;
  source: string | null;
  createdAt: string;
}

export interface UnlockResult {
  unlocked: boolean;
  compartment: string;
  trackingNumber?: string;
  parcelId?: string;
  hardwareOpened?: boolean;
  hardwareMode?: 'hardware' | 'software';
  hardwareError?: string;
}

export interface DropoffResult {
  compartment: string;
  locker: string;
  lockerId: string;
  code: string;
  parcelId: string;
  trackingNumber: string;
}
