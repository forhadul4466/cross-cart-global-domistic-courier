import React, { useCallback, useEffect, useRef } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { useSocketEvent } from '@crosscart/socket';
import { useRiderMe, useUnreadCount } from '@crosscart/hooks';
import { toast } from '@crosscart/ui';
import { playNotificationSound, unlockNotificationAudio } from '../lib/notification-sound';

/**
 * Plays the notification chime and refreshes the rider's task lists when a
 * new notification arrives. Mounted once inside the authenticated layout.
 *
 * - Unread count is polled by the shared `useUnreadCount` hook; an increase
 *   means a notification was created since the last poll.
 * - The socket `notification` event covers messages sent from the admin
 *   panel in real time.
 * - Sound follows the rider's saved "Sound Alerts" preference.
 */
export function NotificationCenter(): null {
  const queryClient = useQueryClient();
  const { data: me } = useRiderMe();
  const { data: unread } = useUnreadCount();
  const soundEnabled = me?.settings?.sound !== false;
  const soundRef = useRef(soundEnabled);
  soundRef.current = soundEnabled;
  const lastUnread = useRef<number | null>(null);
  const lastSoundAt = useRef(0);

  const chime = useCallback(() => {
    // The socket event and the unread-count poll can both notice the same
    // notification; keep a single audible alert.
    const now = Date.now();
    if (now - lastSoundAt.current < 1500) return;
    lastSoundAt.current = now;
    playNotificationSound();
  }, []);

  useEffect(() => {
    // Browsers only allow audio after a user gesture. Unlock once, as soon as
    // the rider clicks or presses a key anywhere in the panel.
    const unlock = () => unlockNotificationAudio();
    window.addEventListener('pointerdown', unlock, { once: true });
    window.addEventListener('keydown', unlock, { once: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, []);

  useEffect(() => {
    const count = unread?.count;
    if (typeof count !== 'number') return;
    if (lastUnread.current !== null && count > lastUnread.current && soundRef.current) {
      chime();
    }
    lastUnread.current = count;
  }, [unread?.count, chime]);

  const handleNotification = useCallback(
    (data: any) => {
      toast.info(data?.title || 'New notification', data?.body || 'You have a new update.');
      if (soundRef.current) chime();
      void queryClient.invalidateQueries({ queryKey: ['notifications'] });
      void queryClient.invalidateQueries({ queryKey: ['pickups'] });
      void queryClient.invalidateQueries({ queryKey: ['deliveries'] });
    },
    [queryClient, chime],
  );

  useSocketEvent('notification', handleNotification);

  return null;
}
