import React, { useCallback, useState } from 'react';
import SetupScreen from './components/SetupScreen';
import KioskScreen from './components/KioskScreen';
import { clearDevice, loadDevice, saveDevice, type LockerDevice } from './lib/device';

export default function App() {
  const [device, setDevice] = useState<LockerDevice | null>(() => loadDevice());
  const [notice, setNotice] = useState('');

  const handlePaired = useCallback((next: LockerDevice) => {
    saveDevice(next);
    setNotice('');
    setDevice(next);
  }, []);

  const handleUnpaired = useCallback(() => {
    clearDevice();
    setDevice(null);
    setNotice('This display was unpaired. Generate a new pairing code in Admin → Lockers to use it again.');
  }, []);

  const handleDeviceUpdate = useCallback((next: LockerDevice) => {
    saveDevice(next);
    setDevice(next);
  }, []);

  if (!device) {
    return <SetupScreen key={notice} onPaired={handlePaired} initialError={notice} />;
  }

  return <KioskScreen device={device} onUnpaired={handleUnpaired} onDeviceUpdate={handleDeviceUpdate} />;
}
