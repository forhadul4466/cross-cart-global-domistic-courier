'use client';
import React from 'react';
import { cn, hasCoordinates } from '@crosscart/utils';
import { ExternalLink, MapPin } from 'lucide-react';

interface LocationMapProps {
  latitude?: number | null;
  longitude?: number | null;
  /** Caption shown above the map, e.g. "Delivery location" */
  label?: string;
  /** Extra context, e.g. accuracy or store name */
  description?: string;
  height?: number;
  className?: string;
  /** Hide the external map link */
  showLink?: boolean;
}

/**
 * Zero-dependency OpenStreetMap preview of a captured geolocation.
 * Renders a friendly placeholder when no coordinates are available yet.
 */
export const LocationMap = ({
  latitude,
  longitude,
  label,
  description,
  height = 220,
  className,
  showLink = true,
}: LocationMapProps) => {
  const hasPoint = hasCoordinates(latitude, longitude);
  const lat = Number(latitude);
  const lng = Number(longitude);
  const delta = 0.008;
  const bbox = [lng - delta, lat - delta, lng + delta, lat + delta].join(',');
  const src = `https://www.openstreetmap.org/export/embed.html?bbox=${encodeURIComponent(bbox)}&layer=mapnik&marker=${lat},${lng}`;

  return (
    <div className={cn('overflow-hidden rounded-xl border border-border bg-muted', className)}>
      {label && (
        <div className="flex items-center gap-1.5 px-3.5 py-2.5 text-xs font-medium text-foreground">
          <MapPin className="h-3.5 w-3.5 text-primary" />
          {label}
          {description && <span className="ml-auto font-normal text-muted-foreground">{description}</span>}
        </div>
      )}

      {hasPoint ? (
        <>
          <iframe
            title={label || 'Saved location'}
            src={src}
            width="100%"
            height={height}
            style={{ border: 0 }}
            loading="lazy"
            referrerPolicy="no-referrer-when-downgrade"
          />
          {showLink && (
            <div className="flex items-center justify-between gap-2 px-3.5 py-2 text-[11px] text-muted-foreground">
              <span className="font-mono">{lat.toFixed(5)}, {lng.toFixed(5)}</span>
              <a
                href={`https://www.google.com/maps?q=${lat},${lng}`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
              >
                Open in maps <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}
        </>
      ) : (
        <div
          className="flex flex-col items-center justify-center gap-2 px-4 text-center text-xs text-muted-foreground"
          style={{ height }}
        >
          <MapPin className="h-6 w-6 text-muted-foreground/50" />
          No location captured yet. Use “Use my current location” to pin it on the map.
        </div>
      )}
    </div>
  );
};
