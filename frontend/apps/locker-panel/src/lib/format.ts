export function errorMessage(err: any, fallback = 'Something went wrong. Please try again.'): string {
  const message = err?.response?.data?.message || err?.message;
  if (!message || typeof message !== 'string') return fallback;
  if (message === 'Network Error') return 'Network unavailable. Check the display connection.';
  return message;
}

export function formatClock(date: Date): string {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

export function formatDate(date: Date): string {
  return date.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

export function timeAgo(value: string | Date): string {
  const at = new Date(value).getTime();
  if (!Number.isFinite(at)) return '—';
  const seconds = Math.max(0, Math.round((Date.now() - at) / 1000));
  if (seconds < 60) return `${seconds}s ago`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  return new Date(value).toLocaleString();
}

export function maskTracking(value?: string): string {
  if (!value) return '—';
  if (value.length <= 8) return value;
  return `${value.slice(0, 4)}…${value.slice(-4)}`;
}
