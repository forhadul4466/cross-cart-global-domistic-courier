# Courier Workflow Documentation

## Complete Shipment Lifecycle

### Phase 1: Booking

```
Customer/Merchant → Create Shipment → System Validates → BOOKED
```

**Steps:**
1. Merchant/Customer provides sender and receiver details
2. System validates address using Bangladesh hierarchy
3. Rate engine calculates delivery charge
4. Parcel is created with unique tracking number (AWB)
5. AWB format: `CC{YYMMDD}{6-digit-sequence}` (e.g., `CC260922000001`)
6. Barcode and QR code generated for the parcel
7. Status set to `BOOKED`
8. Notification sent to merchant

**API:** `POST /api/v1/parcels`

### Phase 2: Pickup Request

```
BOOKED → PICKUP_REQUESTED → PICKUP_ASSIGNED
```

**Steps:**
1. Hub operations assigns a rider
2. Rider receives notification (Socket.IO + Push)
3. Rider accepts pickup → Status `PICKUP_ASSIGNED`
4. Rider declines → System reassigns to next available rider
5. Customer receives SMS with pickup ETA

**API:** `POST /api/v1/parcels/:awb/assign-rider`

### Phase 3: Pickup

```
PICKUP_ASSIGNED → PICKED_UP → IN_TRANSIT
```

**Steps:**
1. Rider arrives at pickup location
2. OTP verification (4-digit code sent to sender phone)
3. Rider confirms OTP + captures photo + digital signature
4. System updates status to `PICKED_UP`
5. Parcel scanned at hub (Scan History recorded)
6. Status transitions to `IN_TRANSIT`
7. Notification sent to recipient

**API:** `POST /api/v1/deliveries/:id/pickup`

### Phase 4: Transit

```
IN_TRANSIT → OUT_FOR_DELIVERY
```

**Steps:**
1. Parcel transported between hubs
2. Each hub scan updates location in tracking history
3. Manifest updated at each hub
4. GPS location tracked during transit
5. Status updated to `OUT_FOR_DELIVERY` when reaching destination hub
6. Rider assigned to final-mile delivery

### Phase 5: Out for Delivery

```
OUT_FOR_DELIVERY → DELIVERED
```

**Steps:**
1. Rider receives delivery assignment
2. Route optimized via OSRM
3. Rider navigates to delivery location
4. Recipient verification (phone OTP or signature)
5. Photo captured at delivery point
6. Digital signature captured
7. GPS proof recorded
8. Status updated to `DELIVERED`
9. COD collected (if applicable) → COD workflow initiated
10. Notification sent to both sender and recipient

**API:** `POST /api/v1/deliveries/:id/deliver`

### Phase 6: COD Collection & Settlement

```
DELIVERED → COD_COLLECTED → COD_DEPOSITED → COD_VERIFIED → COD_APPROVED → SETTLEMENT
```

**COD Collection:**
1. Rider collects cash from recipient
2. Rider creates COD deposit record
3. Amount added to rider wallet
4. Status `COLLECTED`

**COD Deposit:**
1. Rider deposits cash at hub (via bank/bKash/Nagad)
2. Deposit record created → Status `SUBMITTED`
3. Hub manager verifies → Status `VERIFIED`
4. Admin approves → Status `APPROVED`

**Settlement:**
1. System calculates merchant settlement
2. Gross COD - Delivery charges - COD fees - VAT = Net payable
3. Settlement record created → Status `PENDING`
4. Admin approves → Status `APPROVED`
5. Payment processed → Status `PAID`
6. Notification sent to merchant

### Phase 7: Returns

```
DELIVERED → RETURN_REQUESTED → RETURN_IN_TRANSIT → RETURNED
```

**Steps:**
1. Customer requests return within 7 days
2. Return request created → Status `RETURN_REQUESTED`
3. Manager approves → Status `RETURN_IN_TRANSIT`
4. Rider picks up return parcel
5. Parcel scanned at hub
6. Return processed → Status `RETURNED`
7. Refund initiated to customer
8. Settlement adjusted

### Phase 8: Failed Delivery

```
OUT_FOR_DELIVERY → FAILED_DELIVERY → RETURNED
```

**Reasons for failure:**
- Recipient not available
- Wrong address
- Damaged parcel
- Refusal by recipient

**Steps:**
1. Rider marks delivery as failed with reason
2. System creates return request
3. Customer notified
4. Return process initiated

## Special Statuses

### On Hold
```
Any status → ON_HOLD → (resumes to previous status)
```
- Used for customer disputes
- Manual intervention required
- Maximum hold period: 30 days

### Return in Transit
```
RETURNED or FAILED_DELIVERY → RETURN_IN_TRANSIT → RETURNED
```
- Reverse logistics tracking
- Same GPS tracking as forward delivery

## Notification Milestones

The following SMS/Email/Push notifications are automatically sent:

| Event | To | Channel | Message |
|-------|----|---------|---------|
| Shipment Created | Merchant | Email/SMS | New shipment {AWB} created |
| Pickup Assigned | Rider | Push | New pickup assigned |
| Picked Up | Customer | SMS | Parcel picked up! Track {AWB} |
| In Transit | Customer | SMS | Parcel in transit |
| Out for Delivery | Customer | SMS | Out for delivery! |
| Delivered | Customer | SMS | Delivered! Thank you |
| COD Collected | Merchant | SMS | COD {amount} collected |
| Settlement Paid | Merchant | Email | Settlement {number} paid |
| Return Requested | Customer | SMS | Return initiated |
| Returned | Customer | Email | Return complete, refund processed |

## QR Code & Barcode

Each parcel gets:
- **AWB (Tracking Number)**: `CC{YYMMDD}{6-digit}`
- **Barcode**: Code 128 format
- **QR Code**: Contains AWB + link to tracking page

**Usage:**
- Rider scanning for pickup/delivery confirmation
- Hub scanning for transit tracking
- Customer scanning for tracking
- Customer can show QR code for self-pickup

## Hub Operations

### Hub Scan Events
```
RECEIVE → SORT → DISPATCH → DELIVER
```

Each scan records:
- Timestamp
- Hub ID
- Operator ID
- Parcel status change
- Notes
- GPS coordinates

### Manifest Generation
- Auto-generated at each hub
- Includes all parcels for the route
- QR/barcode listing
- Weight summary
- COD summary
- Can be printed or viewed digitally

## Rider Workflow

### Daily Routine
1. **Login**: Check in, view assigned deliveries
2. **Pickup**: Accept pickup, verify OTP, scan parcel
3. **Transit**: Navigate to next hub, track route
4. **Delivery**: Navigate to recipient, verify, capture POD
5. **COD**: Deposit collected cash, get receipt
6. **Logout**: Review earnings, submit daily report

### PWA Features (Offline Support)
- Service worker caches critical data
- IndexedDB stores pending actions
- Background sync when online
- Offline pickup/delivery confirmation
- Local GPS tracking with sync

## Error Handling

### Common Scenarios

**Rider no-show:**
- 15-minute grace period
- Automatic reassignment after timeout
- Customer notification with new ETA

**Wrong address:**
- Rider marks as failed with "wrong address"
- Customer contacted for correction
- Re-schedule pickup

**Parcel damage:**
- Photo evidence captured
- Status set to `FAILED_DELIVERY`
- Claim process initiated
- Customer refunded if verified

**COD discrepancy:**
- Mismatch between expected and collected amount
- Rider provides photo proof of receipt
- Admin reviews and approves/rejects

## Performance Metrics

- **Pickup SLA**: Within 4 hours of booking
- **Delivery SLA**: Same day (Dhaka) / Next day (outside Dhaka)
- **COD Settlement**: 7 days from collection
- **Return Processing**: 5 business days
- **Tracking Accuracy**: Real-time (<30 seconds)
- **Delivery Success Rate**: >98% target
