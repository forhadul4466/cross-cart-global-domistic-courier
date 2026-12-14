# Roles & Permissions

## Overview

Cross Cart implements Role-Based Access Control (RBAC) combined with permission-based authorization for fine-grained access management.

## Roles

### System Roles

| Role | Description | Can Do |
|------|-------------|--------|
| **SUPER_ADMIN** | System administrator | All operations, user management, configuration |
| **ADMIN** | Operations administrator | All operations except system configuration |
| **MERCHANT** | Business customer | Create shipments, track, manage COD |
| **RIDER** | Delivery agent | Accept pickups, deliver, deposit COD |
| **HUB_OPERATIONS** | Hub staff | Scan parcels, assign riders, manage hub |
| **SUPPORT** | Customer support | View tracking, manage complaints |

### Role Hierarchy
```
SUPER_ADMIN > ADMIN > HUB_OPERATIONS > SUPPORT
MERCHANT and RIDER are customer-facing roles
```

## Permissions

### Permission Groups

**Parcel Management:**
- `parcels.create` — Create new shipment
- `parcels.view` — View shipment details
- `parcels.track` — Track parcel status
- `parcels.update` — Update shipment status
- `parcels.assign` — Assign rider to parcel
- `parcels.cancel` — Cancel shipment
- `parcels.delete` — Delete shipment

**Delivery Management:**
- `deliveries.confirm_pickup` — Confirm pickup with OTP
- `deliveries.confirm_delivery` — Confirm delivery with POD
- `deliveries.scan` — Hub scanning
- `deliveries.manifest` — Generate/manage manifests

**COD Management:**
- `cod.collect` — Collect COD payment
- `cod.deposit` — Submit COD deposit
- `cod.verify` — Verify COD deposit
- `cod.approve` — Approve COD deposit
- `cod.settle` — Process COD settlement

**Settlement Management:**
- `settlement.calculate` — Calculate settlement
- `settlement.view` — View settlement details
- `settlement.approve` — Approve settlement
- `settlement.process` — Process payment
- `settlement.view_all` — View all merchant settlements

**Rider Management:**
- `riders.view` — View rider profile
- `riders.assign` — Assign parcel to rider
- `riders.ratings` — Manage rider ratings
- `riders.earnings` — View rider earnings
- `riders.withdraw` — Process rider withdrawal

**Hub Management:**
- `hubs.view` — View hub details
- `hubs.manage` — Manage hub operations
- `hubs.inventory` — Manage hub inventory
- `hubs.zones` — Manage hub coverage zones

**Merchant Management:**
- `merchants.view` — View merchant profile
- `merchants.approve` — Approve new merchants
- `merchants.kyc` — Manage KYC verification
- `merchants.pricing` — Configure merchant pricing

**Reporting:**
- `reports.view` — View reports
- `reports.export` — Export reports (CSV/PDF)
- `reports.financial` — View financial reports
- `reports.analytics` — View analytics dashboard

**System Management (SUPER_ADMIN):**
- `system.config` — Configure system settings
- `system.users` — Manage all users
- `system.roles` — Manage roles and permissions
- `system.webhooks` — Manage all webhooks
- `system.notifications` — Send notifications
- `system.audit` — View audit logs
- `system.backup` — Manage database backups

## Access Control Matrix

### Parcel Operations

| Action | SUPER_ADMIN | ADMIN | MERCHANT | RIDER | HUB | SUPPORT |
|--------|:-----------:|:-----:|:--------:|:-----:|:---:|:-------:|
| Create | ✓ | ✓ | ✓ | | | |
| View (own) | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| View (all) | ✓ | ✓ | | | | ✓ |
| Update status | ✓ | ✓ | | | ✓ | |
| Assign rider | ✓ | ✓ | | | ✓ | |
| Cancel (own) | ✓ | ✓ | ✓ | | | |
| Cancel (any) | ✓ | ✓ | | | | |

### Delivery Operations

| Action | SUPER_ADMIN | ADMIN | MERCHANT | RIDER | HUB | SUPPORT |
|--------|:-----------:|:-----:|:--------:|:-----:|:---:|:-------:|
| Confirm pickup | ✓ | ✓ | | ✓ | | |
| Confirm delivery | ✓ | ✓ | | ✓ | | |
| Hub scan | ✓ | ✓ | | | ✓ | |
| View manifest | ✓ | ✓ | | | ✓ | |

### COD Operations

| Action | SUPER_ADMIN | ADMIN | MERCHANT | RIDER | HUB | SUPPORT |
|--------|:-----------:|:-----:|:--------:|:-----:|:---:|:-------:|
| Collect | ✓ | ✓ | | ✓ | | |
| Deposit | ✓ | ✓ | | ✓ | | |
| Verify | ✓ | ✓ | | | ✓ | |
| Approve | ✓ | ✓ | | | | |
| Settle | ✓ | ✓ | ✓ | | | |

### Settlement Operations

| Action | SUPER_ADMIN | ADMIN | MERCHANT | RIDER | HUB | SUPPORT |
|--------|:-----------:|:-----:|:--------:|:-----:|:---:|:-------:|
| Calculate | ✓ | ✓ | ✓ | | | |
| View (own) | ✓ | ✓ | ✓ | | | |
| View (all) | ✓ | ✓ | | | | |
| Approve | ✓ | ✓ | | | | |
| Process | ✓ | ✓ | | | | |

### Notification Operations

| Action | SUPER_ADMIN | ADMIN | MERCHANT | RIDER | HUB | SUPPORT |
|--------|:-----------:|:-----:|:--------:|:-----:|:---:|:-------:|
| Send (own) | ✓ | ✓ | ✓ | ✓ | | ✓ |
| Send (all) | ✓ | ✓ | | | | |
| Templates | ✓ | ✓ | | | | |

### Webhook Operations

| Action | SUPER_ADMIN | ADMIN | MERCHANT | RIDER | HUB | SUPPORT |
|--------|:-----------:|:-----:|:--------:|:-----:|:---:|:-------:|
| Register (own) | ✓ | ✓ | ✓ | | | |
| Register (any) | ✓ | ✓ | | | | |
| Manage (own) | ✓ | ✓ | ✓ | | | |
| Manage (all) | ✓ | ✓ | | | | |
| Verify signature | ✓ | ✓ | ✓ | | | |

## Authorization Middleware

### authenticate
Verifies JWT token from `Authorization: Bearer <token>` header or cookie.

```typescript
app.addHook('preHandler', authenticate);
```

### authorize
Restricts endpoint access to specific roles.

```typescript
const adminOnly = authorize(UserRole.SUPER_ADMIN, UserRole.ADMIN);
app.post('/webhooks', { preHandler: [adminOnly] }, handler);
```

### Permission Check
Fine-grained permission verification within controllers.

```typescript
const { hasPermission } = require('@core/middleware/auth');
if (!hasPermission(req.user, 'parcels.create')) {
  throw new ForbiddenError('Insufficient permissions');
}
```

## API Key Authentication

For merchant integrations, API keys provide programmatic access:

- Generated per merchant in portal
- Scoped to specific permissions
- Rate-limited per key
- Rotated every 90 days
- Stored hashed in database

```
Header: X-API-Key: <api_key>
```

## Rate Limiting by Role

| Role | Requests/Minute | Requests/Day |
|------|:--------------:|:------------:|
| SUPER_ADMIN | 500 | 100,000 |
| ADMIN | 200 | 50,000 |
| MERCHANT | 100 | 5,000 |
| RIDER | 50 | 2,000 |
| HUB_OPERATIONS | 100 | 5,000 |
| SUPPORT | 100 | 5,000 |

## Session Management

- All sessions tracked in database
- Device information stored
- Active session limit per user (configurable)
- Automatic session expiry
- Forced logout on security events

## Audit Logging

Every action is logged with:
```json
{
  "userId": "user_123",
  "action": "parcel.status_update",
  "entity": "Parcel",
  "entityId": "AWB123",
  "details": { "from": "BOOKED", "to": "PICKED_UP" },
  "ip": "103.25.45.67",
  "userAgent": "Mozilla/5.0...",
  "timestamp": "2026-09-22T12:00:00Z"
}
```

Audit logs are retained for 90 days and are immutable.

## Permission Management

### Adding New Permissions
1. Define permission string in `UserPermission` model
2. Assign to relevant roles
3. Update role-permission mapping
4. Document in API documentation

### Custom Roles
1. Create role in database
2. Assign permissions from available pool
3. Assign users to role
4. Test access control matrix

## Security Best Practices

1. **Principle of Least Privilege**: Grant minimum required permissions
2. **Regular Review**: Monthly permission audits
3. **Separation of Duties**: No single role has full control
4. **Temporary Elevation**: Just-in-time privilege escalation
5. **MFA**: Optional two-factor authentication for admin roles
6. **Session Monitoring**: Alert on unusual activity patterns
7. **IP Whitelisting**: For administrative access
8. **Password Policies**: Strong password requirements for all roles

## Testing Permissions

```bash
# Test as merchant
curl -H "Authorization: Bearer <merchant_token>" \
  http://localhost:4000/api/v1/parcels

# Test as rider (should fail)
curl -H "Authorization: Bearer <rider_token>" \
  http://localhost:4000/api/v1/settlement

# Expected: 403 Forbidden
```
