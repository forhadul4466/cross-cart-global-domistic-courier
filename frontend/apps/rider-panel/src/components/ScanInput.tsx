// Shared scanner (manual / camera barcode / camera QR) with built-in
// processing feedback while the backend request is in flight. Camera scans
// carry the parcel photo that was captured automatically at decode time.
export { CodeScanner as default, extractTrackingNumber } from '@crosscart/ui';
export type { ScanCapture } from '@crosscart/ui';
