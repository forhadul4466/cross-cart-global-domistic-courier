/**
 * Optional hardware bridge for a smart-locker display.
 *
 * The web app can only release the compartment in the courier database. A
 * real lock controller (ESP32 / industrial PLC / vendor board) listens on the
 * local network and exposes:
 *
 *   POST {bridgeUrl}/open
 *   Body: { lockerCode, compartment, requestId }
 *   Response: { opened: true }
 *
 * The bridge URL can be set at pairing time or later in Staff mode → Settings,
 * so one build works at every location. When no bridge is configured the
 * display runs in "software release" mode.
 */
export interface HardwareOpenResult {
  opened: boolean;
  mode: 'hardware' | 'software';
  error?: string;
}

const defaultBridgeUrl = String((import.meta as any).env?.VITE_LOCKER_BRIDGE_URL || '').trim();

export function hasHardwareBridge(bridgeUrlOverride?: string): boolean {
  return Boolean(String(bridgeUrlOverride || '').trim() || defaultBridgeUrl);
}

export async function openCompartment(
  lockerCode: string,
  compartment: string,
  bridgeUrlOverride?: string,
): Promise<HardwareOpenResult> {
  const bridgeUrl = String(bridgeUrlOverride || '').trim() || defaultBridgeUrl;
  if (!bridgeUrl) return { opened: false, mode: 'software' };

  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), 3000);
  try {
    const response = await fetch(`${bridgeUrl.replace(/\/$/, '')}/open`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        lockerCode,
        compartment,
        requestId: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
      }),
    });
    if (!response.ok) {
      return { opened: false, mode: 'hardware', error: `Bridge responded ${response.status}` };
    }
    const data = await response.json().catch(() => ({}));
    return { opened: data?.opened !== false, mode: 'hardware' };
  } catch (err: any) {
    const message = err?.name === 'AbortError' ? 'Lock controller did not respond in time' : err?.message;
    return { opened: false, mode: 'hardware', error: message || 'Lock controller unreachable' };
  } finally {
    window.clearTimeout(timer);
  }
}
