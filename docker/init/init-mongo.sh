#!/bin/bash
# MongoDB initialization script for Cross Cart Bangladesh
# Runs automatically when the MongoDB container starts for the first time

# Create the crosscart database and initial collections
mongosh --username "$MONGO_INITDB_ROOT_USERNAME" --password "$MONGO_INITDB_ROOT_PASSWORD" --authenticationDatabase "admin" <<EOF

// Create crosscart database
use crosscart

// Create indexes for performance
db.addresses.createIndex({ postalCode: 1 }, { unique: true });
db.divisions.createIndex({ name: 1 }, { unique: true });
db.districts.createIndex({ divisionId: 1, name: 1 });
db.upazilas.createIndex({ districtId: 1, name: 1 });
db.areas.createIndex({ upazilaId: 1, name: 1 });
db.postalCodes.createIndex({ code: 1 }, { unique: true });
db.zones.createIndex({ name: 1 }, { unique: true });
db.servicePoints.createIndex({ zoneId: 1, name: 1 });
db.servicePoints.createIndex({ location: "2dsphere" });

// Create parcel indexes
db.parcels.createIndex({ awb: 1 }, { unique: true });
db.parcels.createIndex({ merchantId: 1, createdAt: -1 });
db.parcels.createIndex({ status: 1, createdAt: -1 });
db.parcels.createIndex({ recipientPhone: 1 });
db.parcels.createIndex({ hubId: 1, status: 1 });
db.parcels.createIndex({ riderId: 1, status: 1 });

// Create user indexes
db.users.createIndex({ email: 1 }, { unique: true });
db.users.createIndex({ phone: 1 });
db.users.createIndex({ role: 1 });

// Create merchant indexes
db.merchants.createIndex({ email: 1 }, { unique: true });
db.merchants.createIndex({ businessName: 1 });

// Create rider indexes
db.riders.createIndex({ userId: 1 }, { unique: true });
db.riders.createIndex({ hubId: 1, status: 1 });
db.riders.createIndex({ currentLatitude: 1, currentLongitude: 1 });

// Create hub indexes
db.hubs.createIndex({ name: 1 });
db.hubs.createIndex({ zoneId: 1 });
db.hubs.createIndex({ location: "2dsphere" });

// Create tracking indexes
db.tracking_events.createIndex({ parcelId: 1, createdAt: -1 });
db.tracking_events.createIndex({ awb: 1, createdAt: -1 });

// Create notification indexes
db.notifications.createIndex({ userId: 1, createdAt: -1 });
db.notifications.createIndex({ userId: 1, status: 1 });

// Create webhook indexes
db.webhooks.createIndex({ merchantId: 1, url: 1 });
db.webhook_events.createIndex({ webhookId: 1, createdAt: -1 });

// Create settlement indexes
db.settlements.createIndex({ merchantId: 1, status: 1, createdAt: -1 });
db.settlements.createIndex({ riderId: 1, status: 1, createdAt: -1 });
db.commissions.createIndex({ riderId: 1, createdAt: -1 });

print("✅ Cross Cart Bangladesh database initialized successfully!");

// Enable a single-node replica set: multi-document transactions (wallet,
// COD, settlement, delivery) are rejected by a standalone mongod.
try {
  rs.initiate({ _id: "rs0", members: [{ _id: 0, host: "mongo:27017" }] });
  print("✅ MongoDB replica set rs0 initiated");
} catch (error) {
  print("ℹ️ Replica set already initiated or failed: " + error.message);
}
EOF
