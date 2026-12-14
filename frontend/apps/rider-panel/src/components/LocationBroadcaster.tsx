import { useEffect, useRef } from 'react';
import { useAuth } from '@crosscart/auth';
import { ridersApi } from '@crosscart/api-client';
import { UserRole } from '@crosscart/types';
import { dbService } from '../db/indexed-db.service';

/** Minimum gap between location writes, even while the rider is stationary. */
const MIN_INTERVAL_MS = 30_000;
/** …or whenever the rider has moved this far, whichever comes first. */
const MIN_DISTANCE_M = 25;

interface Point {
  latitude: number;
  longitude: number;
}

function distanceMeters(a: Point, b: Point): number {
  const R = 6_371_000;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const lat1 = toRad(a.latitude);
  const lat2 = toRad(b.latitude);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

/**
 * Streams the rider's GPS position to the API while the panel is open.
 *
 * Without this the dispatch heatmap, live operations map and customer tracking
 * only ever see a rider's location if an admin set it manually. Updates are
 * throttled to one write per 30 s (or per 25 m of movement) and failed writes
 * are queued in IndexedDB for the service worker to replay when the connection
 * returns.
 */
export function LocationBroadcaster(): null {
  const user = useAuth((s) => s.user);
  const accessToken = useAuth((s) => s.accessToken);
  const lastSent = useRef<(Point & { at: number }) | null>(null);

  const isRider = user?.role === UserRole.RIDER;

  useEffect(() => {
    if (!isRider || !accessToken) return;
    if (typeof navigator === 'undefined' || !('geolocation' in navigator)) return;

    let cancelled = false;

    const push = async ({ latitude, longitude }: Point) => {
      if (cancelled) return;

      const now = Date.now();
      const previous = lastSent.current;
      if (previous) {
        const elapsed = now - previous.at;
        if (elapsed < MIN_INTERVAL_MS && distanceMeters(previous, { latitude, longitude }) < MIN_DISTANCE_M) {
          return;
        }
      }
      lastSent.current = { latitude, longitude, at: now };

      try {
        await ridersApi.updateMyLocation({ latitude, longitude });
      } catch {
        // Offline (or the API is down): keep the ping for the background sync.
        try {
          await dbService.queueLocation(latitude, longitude, accessToken);
        } catch {
          /* IndexedDB unavailable — drop this sample. */
        }
      }
    };

    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        void push({ latitude: position.coords.latitude, longitude: position.coords.longitude });
      },
      () => {
        /* Permission denied or position unavailable — nothing to broadcast. */
      },
      { enableHighAccuracy: true, maximumAge: 15_000, timeout: 20_000 },
    );

    return () => {
      cancelled = true;
      navigator.geolocation.clearWatch(watchId);
    };
  }, [isRider, accessToken]);

  return null;
}
