# Security Documentation

## Authentication Security

### JWT Tokens
- Access tokens: 15-minute expiry, stored in memory
- Refresh tokens: 7-day expiry, stored in HttpOnly cookies
- Tokens signed with HMAC-SHA256
- Token rotation on refresh
- Automatic revocation on password change

### Password Security
- Bcrypt hashing with salt rounds 12
- Minimum 8 characters
- Common password rejection
- Password reset with token expiry (1 hour)
- Maximum 5 reset attempts per hour

### Session Management
- Refresh token rotation: new refresh token issued on each refresh
- Refresh token invalidated on logout
- Device-based session tracking
- Concurrent session limit configurable

## Input Validation

### Zod Validation
All request bodies and query parameters validated with Zod schemas:
- Type checking
- Range validation (min/max values)
- Format validation (email, phone, date)
- Array bounds checking
- Custom validation functions

### Sanitization
- HTML stripping in text fields
- SQL injection prevention via Mongoose parameterized queries
- NoSQL injection prevention via Mongoose casting
- File upload validation (type, size)

## CORS Configuration

CORS is configured with an explicit allowlist via the `CORS_ORIGINS`
environment variable — comma-separated **full origins**:

```env
# Example: allow the customer app and admin panel
CORS_ORIGINS=https://app.example.com,https://admin.example.com
```

- The origin of `PUBLIC_BASE_URL` is always allowed (so backend-generated
  links and same-origin clients work out of the box).
- In **development**, when `CORS_ORIGINS` is unset the server falls back to
  reflecting any origin.
- In **production**, set both `CORS_ORIGINS` (the frontend origins) and
  `PUBLIC_BASE_URL` (the backend's own public origin). Do not rely on the
  dev fallback in production.

Credentials are required for cookie-based auth.

## Rate Limiting

- Global: 100 requests per minute per IP (`RATE_LIMIT_MAX`/`RATE_LIMIT_WINDOW_MS`)
- Auth endpoints: 10/min for login, register, and setup; 5/min for OTP
  send/verify, password forgot/reset, and email verify/resend
- API endpoints: 60 requests per minute (`API_RATE_LIMIT_MAX`)
- `/health`, `/ready`, `/live` are exempt from the global limiter

## API Security

### Authentication Methods
1. **JWT Bearer Token** — Standard API access
2. **API Key** — For merchant integrations
3. **OAuth2** — Planned for third-party integrations

### Permission Matrix
Each endpoint requires specific permissions:
- `parcels.create` — Merchants only
- `parcels.track` — Authenticated users
- `parcels.assign` — Hub operations
- `deliveries.confirm` — Riders only
- `cod.collect` — Riders only
- `settlement.approve` — Admin only
- `webhooks.manage` — Merchant (own) / Admin (all)

## Data Protection

### Encryption
- TLS 1.3 for all network traffic
- MongoDB encryption at rest (Atlas)
- Sensitive fields encrypted in database (NID, phone)
- Environment variables encrypted in CI/CD

### GDPR Compliance
- Data subject access requests (DSAR)
- Right to erasure
- Data portability (JSON/CSV export)
- Consent tracking
- 90-day audit log retention

### PII Handling
- Phone numbers masked in logs
- Email addresses hashed for search
- Addresses encrypted at rest
- Location data retained only during active delivery

## Webhook Security

- HMAC-SHA256 signature verification
- Idempotent processing prevents duplicate deliveries
- Signature timestamp validation (5-minute window)
- URL allowlist (no open redirects)
- Retry with exponential backoff
- Dead letter queue for failed deliveries

## Audit Logging

All sensitive operations are logged:
- User login/logout
- Password changes
- Role/permission changes
- Shipment status changes
- COD approvals/deposits
- Settlement approvals/payments
- Webhook configuration changes

Audit log entries include:
- User ID
- Action performed
- Entity affected
- IP address
- User agent
- Timestamp
- Additional details

## Infrastructure Security

### Server Hardening
- Fail2ban for SSH protection
- UFW firewall with minimal open ports
- Automatic security updates
- Non-root user for Node.js process
- Resource limits (memory, CPU)

### Network Security
- VPC for database tier
- Security groups restrict access
- VPN for administrative access
- DDoS protection (CloudFlare optional)
- WAF rules for API endpoints

## Vulnerability Management

- Dependabot for dependency updates
- npm audit weekly
- Snyk + Trivy scans in CI (`.github/workflows/ci.yml`) — Snyk gated on the `SNYK_TOKEN` secret, Trivy report-only
- Penetration testing quarterly
- Bug bounty program planned

## Incident Response

1. **Detection**: Monitoring alerts, anomaly detection
2. **Containment**: Disable affected endpoints, revoke tokens
3. **Investigation**: Review audit logs, identify scope
4. **Recovery**: Restore from backups, patch vulnerabilities
5. **Communication**: Notify affected users, regulatory bodies
6. **Post-mortem**: Document lessons learned, update procedures

## Security Checklist

- [ ] All secrets in environment variables (never in code)
- [ ] HTTPS enforced for all endpoints
- [ ] CORS properly configured
- [ ] Rate limiting enabled
- [ ] Input validation on all endpoints
- [ ] JWT tokens with short expiry
- [ ] HttpOnly cookies for refresh tokens
- [ ] Password hashing with Bcrypt
- [ ] Audit logging enabled
- [ ] Database encryption at rest
- [ ] Regular dependency updates
- [ ] Backup and recovery tested
- [ ] SSL certificates valid and auto-renewing
- [ ] Firewall configured
- [ ] Health monitoring active
