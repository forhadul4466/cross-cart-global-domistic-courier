/**
 * Build a Google Maps URL from coordinates or a free-text address.
 *
 * The rider panel runs in a browser, where `geo:` / `maps:` links often do
 * nothing. Always use the HTTPS maps URL so "Open map" works on desktop,
 * mobile browsers and inside the installed PWA.
 */
export function buildMapsUrl(
  latitude?: number | string | null,
  longitude?: number | string | null,
  address?: string | null,
): string | null {
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (Number.isFinite(lat) && Number.isFinite(lng) && lat !== 0 && lng !== 0) {
    return `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`;
  }
  const query = String(address ?? '').trim();
  if (query && query !== 'No address on file' && query !== 'No address' && query !== '—') {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
  }
  return null;
}

/** Open a map route in a new tab (or the current tab when a popup is blocked). */
export function openMapsUrl(url: string | null): void {
  if (!url) return;
  const opened = window.open(url, '_blank', 'noopener,noreferrer');
  if (!opened) window.location.href = url;
}

/** Copy text to the clipboard with a graceful fallback for older browsers. */
export async function copyToClipboard(text: string): Promise<boolean> {
  const value = String(text ?? '').trim();
  if (!value) return false;
  try {
    await navigator.clipboard.writeText(value);
    return true;
  } catch {
    try {
      const area = document.createElement('textarea');
      area.value = value;
      area.style.position = 'fixed';
      area.style.opacity = '0';
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand('copy');
      area.remove();
      return ok;
    } catch {
      return false;
    }
  }
}
