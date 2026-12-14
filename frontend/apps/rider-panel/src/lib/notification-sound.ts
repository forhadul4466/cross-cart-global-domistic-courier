/**
 * Short, synthesised chime for new notifications.
 *
 * Uses the Web Audio API so the panel does not need to ship an audio asset.
 * Browsers suspend audio contexts until a user gesture; `unlockNotificationAudio`
 * is called from a click/keydown listener in NotificationCenter.
 */

let audioContext: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctor = window.AudioContext || (window as any).webkitAudioContext;
  if (!Ctor) return null;
  if (!audioContext) audioContext = new Ctor();
  return audioContext;
}

export function unlockNotificationAudio(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  if (ctx.state === 'suspended') void ctx.resume();
}

export function playNotificationSound(): void {
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    if (ctx.state === 'suspended') void ctx.resume();

    const now = ctx.currentTime;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, now);
    master.gain.exponentialRampToValueAtTime(0.18, now + 0.02);
    master.gain.exponentialRampToValueAtTime(0.0001, now + 0.55);
    master.connect(ctx.destination);

    const first = ctx.createOscillator();
    first.type = 'sine';
    first.frequency.setValueAtTime(880, now);
    first.frequency.exponentialRampToValueAtTime(1174.66, now + 0.14);

    const second = ctx.createOscillator();
    second.type = 'sine';
    second.frequency.setValueAtTime(1318.51, now + 0.16);
    second.frequency.exponentialRampToValueAtTime(1760, now + 0.32);

    first.connect(master);
    second.connect(master);
    first.start(now);
    first.stop(now + 0.18);
    second.start(now + 0.16);
    second.stop(now + 0.5);
  } catch {
    // Audio is best-effort; never break the notification flow.
  }
}
