# Address suggestions (API + web + mobile)

Cross Cart now has one canonical autocomplete endpoint used by every mobile
booking/profile screen and the shared web address inputs.

## Endpoint

```http
GET /api/v1/address/suggest
```

Public (no JWT). Rate limit: 120 requests/minute.

### Query parameters

| Param | Type | Notes |
|---|---|---|
| `q` | string, 2–300 | Typed area, thana, district, postcode or full address |
| `limit` | 1–25, default 8 | Result cap |
| `divisionId` | UUID | Keep suggestions inside a division |
| `districtId` | UUID | Keep suggestions inside a district |
| `upazilaId` | UUID | Keep suggestions inside an upazila |
| `thanaId` | UUID | Keep suggestions inside a thana |
| `areaId` | UUID | Pin to one area |
| `postalCode` | 4 digits | Match a postal code |
| `deliveryAvailable` | `true` / `false` | Filter by active delivery coverage |
| `geocoding` | `true` / `false` | Allow the resolver's provider fallback when local search is empty |

### Response

```json
{
  "success": true,
  "data": {
    "query": "Banani",
    "normalizedQuery": "banani",
    "source": "local",
    "count": 1,
    "suggestions": [
      {
        "label": "Banani TSO, Gulshan, Dhaka, Dhaka",
        "breadcrumb": "Dhaka > Gulshan > Banani TSO",
        "areaId": "…",
        "areaName": "Banani TSO",
        "thanaName": "Gulshan",
        "upazilaName": "Gulshan",
        "districtName": "Dhaka",
        "divisionName": "Dhaka",
        "postalCode": "1213",
        "deliveryAvailable": true,
        "zoneId": "…",
        "zoneCode": "DHAKA-CITY",
        "zoneType": "URBAN",
        "latitude": 23.7936,
        "longitude": 90.4043
      }
    ]
  }
}
```

Suggestions preserve the hierarchy search order (area → postal → thana →
upazila → district → division); out-of-network areas are sorted last.

## Related endpoints

- `GET /api/v1/address/search` — legacy hierarchy search (kept for older clients).
- `POST /api/v1/address/resolve` — full address → confident/ambiguous match.
- `POST /api/v1/address/resolve-bulk` — up to 50 CSV/import rows.
- `GET /api/v1/address/areas` — manual area picker.
- `GET /api/v1/maps/reverse` / `GET /api/v1/maps/geocode` — map pin.
- `GET /api/v1/public/pricing/quote?areaId=` — area-aware price preview.

`/address/resolve` is now available to customers, riders, support, finance and
all admin/hub roles, not only merchant/hub staff. This fixes the silent 403 in
the customer portal, rider profile and support locker editor.

## Mobile

`packages/mobile-core/src/components/AddressField.tsx` uses:

```ts
locationsApi.suggest({ q: term, limit: 6 })
```

and exposes:

```ts
type PickedAddress = {
  address?: string;
  city?: string;
  district?: string;
  division?: string;
  postalCode?: string;
  areaId?: string;
  areaName?: string;
  breadcrumb?: string;
  thanaName?: string;
  upazilaName?: string;
  latitude?: number;
  longitude?: number;
  deliveryAvailable?: boolean;
};
```

Where it is used:

- Customer: parcel booking, saved address editor, profile editor.
- Merchant: parcel booking, store editor, business profile editor, merchant
  registration.
- Rider: service area in profile editor.
- Admin: hub create/edit, locker create/edit, merchant create/edit, rider
  create/edit (service area).
- Bulk merchant import: addresses are resolved with `/resolve-bulk` before
  `parcels/bulk` so verified area/postal/coordinates are stored.

Address selectors persist the `deliveryArea` snapshot where the resource
supports it (customer address, merchant profile/store, hub, locker, rider),
and the parcel forms persist `recipientAreaId`, postal code and coordinates.

## Web

`frontend/packages/api-client` exposes:

```ts
locationsApi.suggestAddress({ q, limit, districtId, thanaId, areaId, postalCode, ... })
```

Shared components:

- `RecipientAddressInput` — full address, automatic area detection, manual
  area picker, delivery-availability badge.
- `SmartAddressInput` — compact area-only autocomplete for rate calculators,
  filters and admin forms.

They are used across customer, merchant, rider, operations, admin, support and
tracking forms. The tracking pricing page, marketing rate calculator and
service-point directory now use area suggestions instead of free-text district
names.

## Examples

```bash
curl "https://api.crosscart.com.bd/api/v1/address/suggest?q=banani&limit=5"
curl "https://api.crosscart.com.bd/api/v1/address/suggest?q=1213&deliveryAvailable=true"
curl "https://api.crosscart.com.bd/api/v1/address/suggest?q=mirpur&districtId=<dhaka-id>&limit=10"
```

## Deployment

`dist/` must be rebuilt (`npm run build`) before the new `/address/suggest`
route and the broader `/address/resolve` role list are available on a
`node dist/index.js` deployment.
