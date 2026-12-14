# GPS Tracking Documentation

## Overview

Real-time GPS tracking enables live visibility of rider locations during active deliveries.

## Architecture

```
Rider App → WebSocket → Socket.IO Server → Broadcast to Subscribers
                                          ↓
                                    Map View (Customer/Merchant)
                                    Dashboard (Hub Operations)
                                    Mobile App (Rider Panel)
```

## Real-time Location Updates

### Rider Sends Location
```javascript
// In rider app (PWA)
navigator.geolocation.watchPosition((position) => {
  socket.emit('rider:location', {
    riderId: rider._id,
    latitude: position.coords.latitude,
    longitude: position.coords.longitude,
    accuracy: position.coords.accuracy,
    parcelId: currentParcel?.id,
    timestamp: new Date().toISOString(),
  });
}, {
  enableHighAccuracy: true,
  timeout: 5000,
  maximumAge: 1000,
});
```

### Server Handles Location
```typescript
// Socket.IO handler
io.on('connection', (socket) => {
  socket.on('rider:location', async (data) => {
    // Validate rider exists and is active
    // Store in Redis for fast retrieval
    await redis.setex(`rider:loc:${data.riderId}`, 300, JSON.stringify(data));

    // Broadcast to parcel room
    if (data.parcelId) {
      io.to(`parcel:${data.parcelId}`).emit('rider:location', {
        riderId: data.riderId,
        lat: data.latitude,
        lng: data.longitude,
      });
    }
  });
});
```

### Client Receives Location
```javascript
socket.on('rider:location', (data) => {
  updateMarkerOnMap(data.riderId, data.lat, data.lng);
  updateRouteProgress(data.riderId, data.lat, data.lng);
});
```

## Location Data Flow

### GPS Tracking Settings
- **Update interval**: 5 seconds minimum
- **Accuracy threshold**: 50 meters
- **Battery optimization**: Reduce frequency when idle
- **Offline handling**: Cache coordinates locally in IndexedDB

### Location Storage
```typescript
// Redis cache (hot data)
SETEX rider:loc:{riderId} 300 { lat, lng, timestamp }

// MongoDB (persistent history)
riderLocations collection:
{ riderId, lat, lng, timestamp, parcelId, accuracy }
```

## Delivery Tracking Timeline

```
PICKUP_REQUESTED → Rider accepts → RIDER_ARRIVED → PICKED_UP → 
IN_TRANSIT → OUT_FOR_DELIVERY → DELIVERED
```

Each status change broadcasts:
- `parcel:status-update` — New status and timestamp
- `parcel:location-update` — Current GPS coordinates
- `notification` — SMS/Email/Push to customer

## Rider Dashboard (Live Map)

### Features
- Real-time position on Leaflet map
- Route optimization via OSRM
- Multiple parcel indicators
- Delivery queue with priority
- ETA calculation
- Click-to-navigate to next delivery

### API
```typescript
// Get active deliveries for rider
GET /api/v1/rider/my-deliveries

// Update rider status
POST /api/v1/rider/status { status: 'AVAILABLE' | 'ON_DUTY' | 'DELIVERING' }

// Get nearby parcels
GET /api/v1/rider/parcels/nearby?lat=23.81&lng=90.41&radiusKm=5
```

## Customer Tracking

### Live Map View
- Real-time parcel position
- Delivery ETA
- Rider name and photo
- Status timeline
- SMS notifications at each milestone

### Web Tracking
```javascript
// On tracking page
const ws = new WebSocket(`wss://${location.host}/ws/track/${awb}`);
ws.onmessage = (event) => {
  const data = JSON.parse(event.data);
  if (data.type === 'location-update') {
    updateMap(data.lat, data.lng);
  }
  if (data.type === 'status-update') {
    updateTimeline(data.status);
  }
};
```

## Hub Operations Tracking

### Hub Manager View
- All assigned riders on map
- Rider status (AVAILABLE, ON_DELIVERY, AT_HUB)
- Active parcels in/out
- Delivery queue management
- Zone-based filtering

### API
```typescript
// Get all active riders in hub
GET /api/v1/hub/:hubId/riders/active

// Get hub zone coverage
GET /api/v1/hub/:hubId/coverage
```

## Geofencing

Pickup and delivery locations can be validated with geofencing:

```typescript
// Check if rider is within pickup zone
function isWithinRadius(lat1, lng1, lat2, lng2, radiusMeters) {
  const R = 6371000; // Earth's radius
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLng = (lng2 - lng1) * Math.PI / 180;
  const a = Math.sin(dLat/2)**2 + 
            Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) * 
            Math.sin(dLng/2)**2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a)) <= radiusMeters;
}
```

## Battery Optimization

Rider app implements intelligent GPS management:
- **Active delivery**: 5-second updates, high accuracy
- **Transit**: 30-second updates, medium accuracy
- **Idle/Available**: 2-minute updates, low accuracy
- **Offline**: Cache coordinates, sync when online

## Data Privacy

- GPS location only collected during active deliveries
- Location data not shared publicly
- Rider can disable location sharing
- Location data deleted 7 days after delivery completion
- All location access logged in audit trail

## Technical Specifications

| Metric | Value |
|--------|-------|
| Update frequency | 5s (active), 30s (transit), 120s (idle) |
| Accuracy | 10-50m (GPS), 100m (network) |
| Cache TTL | 300 seconds |
| WebSocket reconnection | Exponential backoff |
| Battery impact | ~5% per hour (active delivery) |
| Offline buffer | 1000 locations in IndexedDB |
