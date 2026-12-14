# Maps & GPS Integration

## Overview

Cross Cart uses OpenStreetMap, Leaflet, OSRM, and Nominatim for all map-related functionality. No Google Maps dependency.

## Components

### 1. Base Maps (Leaflet + OpenStreetMap)

Frontend uses Leaflet.js for interactive maps with OpenStreetMap tile layers.

```javascript
import L from 'leaflet';

const map = L.map('map').setView([23.8103, 90.4125], 13);
L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
  attribution: '© OpenStreetMap contributors',
  maxZoom: 19,
}).addTo(map);
```

### 2. Geocoding (Nominatim)

Convert addresses to coordinates for delivery zones, service point locations, and rider assignments.

**API:**
```
GET /api/v1/maps/geocode?query=Dhaka+Bangladesh
```

**Implementation:**
```typescript
async function geocode(query: string): Promise<GeoResult[]> {
  const response = await fetch(
    `https://nominatim.openstreetmap.org/search?q=${encodeURIComponent(query)}&format=json&limit=5`
  );
  return response.json();
}
```

**Reverse Geocoding:**
```typescript
async function reverseGeocode(lat: number, lng: number): Promise<AddressInfo> {
  const response = await fetch(
    `https://nominatim.openstreetmap.org/reverse?lat=${lat}&lon=${lng}&format=json`
  );
  const data = await response.json();
  return {
    address: data.display_name,
    division: data.address?.state,
    district: data.address?.county,
    upazila: data.address?.suburb,
  };
}
```

### 3. Routing (OSRM)

Calculate optimal delivery routes between pickup and delivery locations.

**API:**
```
GET /api/v1/maps/route?origin=23.8103,90.4125&destination=23.7808,90.4167&overview=full
```

**Implementation:**
```typescript
async function getRoute(origin: string, destination: string): Promise<RouteInfo> {
  const response = await fetch(
    `https://router.project-osrm.org/route/v1/driving/${origin};${destination}?overview=full`
  );
  const data = await response.json();
  return {
    distance: data.routes[0].distance, // meters
    duration: data.routes[0].duration, // seconds
    geometry: data.routes[0].geometry, // GeoJSON
  };
}
```

### 4. Live GPS Tracking

Riders share their location via WebSocket during active deliveries.

**WebSocket Event:**
```javascript
// Rider sends location
socket.emit('rider:location', { riderId, latitude, longitude });

// Server broadcasts to subscribed clients
io.to(`parcel:${awb}`).emit('parcel:location-update', { awb, lat, lng });
```

**Frontend Integration:**
```javascript
socket.on('parcel:location-update', (data) => {
  if (marker) marker.setLatLng([data.lat, data.lng]);
  else {
    marker = L.marker([data.lat, data.lng]).addTo(map);
    marker.bindPopup('Current delivery location');
  }
  map.panTo([data.lat, data.lng]);
});
```

### 5. Service Points on Map

All hubs, lockers, and service centers displayed on the map.

```typescript
const servicePoints = await fetch('/api/v1/address/service-points/nearby?lat=23.8103&lng=90.4125&radiusKm=10');
const points = await servicePoints.json();

points.data.forEach(sp => {
  const icon = L.icon({
    iconUrl: getServicePointIcon(sp.type),
    iconSize: [25, 41],
    iconAnchor: [12, 41],
  });
  const marker = L.marker([sp.lat, sp.lng], { icon }).addTo(map);
  marker.bindPopup(`<b>${sp.name}</b><br>${sp.type}<br>${sp.status}`);
});
```

## Zone-Based Coverage

Bangladesh is divided into pricing zones:

| Zone | Type | Base Rate | Per kg |
|------|------|-----------|--------|
| Dhaka Inside | Urban | ৳60 | ৳20 |
| Dhaka Suburban | Suburban | ৳80 | ৳25 |
| Chattogram Metro | Urban | ৳80 | ৳25 |
| Regional | Regional | ৳100 | ৳30 |
| Nationwide | Rural | ৳120 | ৳35 |

Zones are determined by:
1. Postal code lookup
2. District lookup
3. Division lookup
4. Default: Nationwide

## Map Tiles

OpenStreetMap tile servers:
```
https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png
https://a.basemaps.cartocdn.com/light_all/{z}/{x}/{y}.png
https://{s}.tile.openstreetmap.de/hot/{z}/{x}/{y}.png
```

For offline/embedded use, tiles can be cached locally.

## Performance Considerations

- **Geocoding caching**: Redis cache for geocoding results (1 hour TTL)
- **Route caching**: Cache OSRM results for common routes
- **Marker clustering**: Use Leaflet.markercluster for many service points
- **Lazy loading**: Load map tiles only when visible in viewport
- **Debounced location updates**: Throttle GPS updates to 5-second intervals

## Offline Maps (PWA)

The rider PWA supports offline map tiles:
- Service worker caches tile images
- Last-known route displayed when offline
- GPS coordinates stored locally in IndexedDB
- Background sync when connection restored

## Error Handling

- Map tile loading failures show placeholder
- Geocoding failures fall back to manual coordinates
- OSRM unavailability shows estimated distance/time
- GPS permission denied shows manual location entry

## Configuration

```env
MAP_PROVIDER=osm
NOMINATIM_URL=https://nominatim.openstreetmap.org
OSRM_URL=http://router.project-osrm.org
MAP_CACHE_TTL=3600
MAP_MAX_RESULTS=5
```
