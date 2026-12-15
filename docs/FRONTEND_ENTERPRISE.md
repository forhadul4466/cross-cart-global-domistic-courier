# Enterprise Frontend Integration

All new backend modules now have UI surfaces built from shared React components
in `frontend/packages/ui/src/enterprise/`. The same page components are mounted
in the appropriate panel apps so each role sees its own workflow.

## Shared pages (`@crosscart/ui`)

| Component | Backend APIs | What it does |
|---|---|---|
| `NetworkPage` / `TransfersPage` | organizations, franchises, branches, transfers | Org hierarchy + financial summary; franchise approve/reject, branch assign, commission rule, settlements, ledger, documents, performance; branch create/edit/archive, staff assignment, riders, COD summary, working hours, ledger; transfer draft → verify → dispatch → receive with manifest and timeline |
| `AccessPage` | permissions, roles, users roles | System/custom role list, create/edit custom roles, grouped permission picker, role enable/disable/delete, user role assignments with org/franchise/branch/hub scope, effective permissions |
| `CodReconPage` | COD collections/deposits/daily-summary, rider handover, branch reconciliation, merchant settlements | Daily COD KPIs, rider cash handover form, branch confirm/dispute, branch daily reconciliation verify/close, merchant payable calculation with COD-readiness gate, settlement create/approve/pay |
| `WorkforcePage` | employees, payroll | Employee directory/create/edit/archive, document uploads, branch assignments; payroll batch/single generation, summary KPIs, approve and pay |
| `RiskPage` | SLA rules/violations/reports, fraud rules/alerts/check/investigate | SLA rule CRUD, live violations refresh, compliance report per rule, fraud rule CRUD, booking fraud check, alert investigation/dismissal |
| `InventoryPage` | inventory, adjustments, reconciliation | Stock items with low-stock alerts, adjust in/out/damage/return/set, physical count reconciliation with optional auto-adjustment, history |
| `DeveloperPage` | developer api-keys/webhooks/logs | Merchant-scoped API key create (shown once) / revoke, webhook CRUD with one-time secret, delivery logs |
| `PricingExtPage` | pricing zones/surcharges/history | Zone CRUD/rate config, surcharge CRUD/status with conditions JSON, full pricing change history |
| `LogisticsToolsPage` | parcel operational actions, delivery proof/attempts, hub capacity/reconciliation, vehicle trips/fuel/expenses, claim attachments/history | Parcel hold/release/reassign + action log; POD + attempts; hub capacity update + physical stock count; vehicle trip/fuel/expense logs + expense approval; claim evidence upload + chronological history |
| `SystemOpsPage` | queues, errors, security events/login attempts/session revoke, backups, jobs retry, audit detail/export | Queue monitor, unresolved error list/resolve, security audit views, session revoke, backup request, failed job retry, audit detail + CSV export |

## Panel mounts

### Admin panel (`apps/admin-panel`)
Sidebar section **Enterprise**:

```text
/organizations          NetworkPage (organizations tab)
/franchises             NetworkPage (franchises tab)
/branches               NetworkPage (branches tab)
/transfers              NetworkPage (transfers tab)
/access                 AccessPage
/cod-reconciliation     CodReconPage
/workforce              WorkforcePage
/risk                   RiskPage
/inventory              InventoryPage
/pricing-ext            PricingExtPage
/logistics-tools        LogisticsToolsPage
/developer              DeveloperPage
/system-ops             SystemOpsPage
```

New backend roles (`ORGANIZATION_ADMIN`, `FRANCHISE_ADMIN`, `BRANCH_MANAGER`,
`OPERATIONS_MANAGER`) are supported in `@crosscart/types`,
`@crosscart/permissions` and the admin route guards. They land on `/dashboard`
and can open only the enterprise routes relevant to their scope.

### Operations panel (`apps/operations-panel`)
Added under **Enterprise**:

```text
/transfers            Transfer desk (NetworkPage)
/logistics-tools      Parcel ops, delivery proof, hub capacity, fleet, claims
/inventory            Inventory & reconciliation
/risk                 SLA & fraud (hub manager / admin / super admin)
```

### Finance panel (`apps/finance-panel`)
Added **Enterprise Finance**:

```text
/cod-reconciliation   COD daily settlement + merchant payout gate
/franchises           Franchise commission, settlements, ledger
/payroll              Payroll approval/payment
/zones-surcharges     Pricing zones, surcharges, history
/sla-risk             SLA & fraud (finance manager / admin / super admin)
```

### Hub panel (`apps/hub-panel`)
Added:

```text
/transfers            Transfer desk (create/verify/dispatch/receive/manifest)
/hub-ops              Hub capacity, physical stock count, latest reconciliation
```

### Support panel (`apps/support-panel`)
Added **Risk & Evidence**:

```text
/risk                 SLA & fraud read/investigation views
/claim-tools          Claim attachments & history workspace
```

### Merchant portal (`apps/merchant-portal`)
Added `/developer` (sidebar: **API Keys & Webhooks**) rendering
`DeveloperPage` scoped to the logged-in merchant; API client uses the
authenticated merchant context automatically.

## API client additions

`frontend/packages/api-client/src/index.ts` now exports:

```text
organizationsApi, franchisesApi, branchesApi, transfersApi, accessApi,
pricingExtApi, parcelOpsApi, deliveryExtApi, codExtApi, hubExtApi,
vehicleExtApi, employeesApi, payrollApi, claimsExtApi, slaApi, fraudApi,
inventoryApi, developerApi, securityApi, backupApi, jobsApi, systemOpsApi,
auditExtApi
```

## Verification

- `@crosscart/api-client`, `@crosscart/ui`, types/permissions/constants: type-check pass
- `@crosscart/admin-panel`, `@crosscart/operations-panel`, `@crosscart/finance-panel`,
  `@crosscart/hub-panel`, `@crosscart/support-panel`: type-check + Vite production build pass
- `@crosscart/merchant-portal`: type-check + Next.js production build pass (includes `/developer`)
- Backend `src/modules/delivery/routes/extension.routes.ts` now also permits
  `HUB_OPERATOR` to read delivery proof/attempt history from the hub panel.
