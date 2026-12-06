# AirQuality — Milestone 2: Facility & environmental operations

## Capabilities
- Organization registration, email/password login, 15-minute HMAC-SHA256 bearer access tokens, opaque refresh-token rotation and logout revocation. Passwords use Node.js scrypt with per-user random salts; refresh tokens are stored as keyed hashes only.
- Organization membership and role checks (owner/admin/operator/viewer). Every protected query scopes resources to the authenticated membership's organization; clients cannot select a tenant by submitting an organization ID.
- Tenant-scoped facility registry with organization-unique facility codes, paginated/searchable listing and facility-bound sensor inventory.
- Sensor metadata includes parameter, manufacturer/model/serial, installation and calibration dates, and connection state. No live sensor transport is implemented.
- Provenance-bearing observations capture parameter, numeric value, unit, observation timestamp, source and validation state.
- Versioned threshold rules evaluate persisted validated observations deterministically. Triggered alerts retain the rule and observation references and support open, acknowledged and resolved states.
- Append-oriented audit records for facility, sensor, observation, rule and alert actions.

## API
All routes are under `/api/v1`.
- `POST /auth/register`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`
- `GET /me`
- `GET|POST /facilities`
- `GET|POST /facilities/:facilityId/sensors`
- `POST /observations`
- `POST /rules`
- `GET /alerts`, `PATCH /alerts/:alertId/status`
- `GET /audit`

Protected endpoints require `Authorization: Bearer <accessToken>`. Registration accepts organization, name, email and a password of at least 12 characters. Set `AUTH_SECRET` to a cryptographically random value of at least 32 characters in every deployed environment; the checked-in fallback is for local development only and must never be used in production.

## Data and security boundaries
MongoDB indexes enforce organization-scoped facility codes and sensor device identifiers. Observations are accepted only for a sensor owned by the current organization. Rule creation verifies facility ownership. Alerts are created only from validated observations and matching enabled rules; unverified observations are stored but do not generate alerts. The threshold engine is deterministic and does not infer health risk or regulatory compliance.

## Not included
No live BMS/IoT ingestion, vendor integrations, calibration certification, medical/health recommendations, external alert delivery, regulatory certification, or production deployment claim is made. Sensor connectivity is inventory metadata only.

## Operator dashboard
The React workspace supports organization registration/login, facility creation and listing, sensor inventory registration, alert listing and acknowledgement/resolution, plus a tenant-scoped overview. API requests use the short-lived access token held in browser local storage; sign-out calls the revocation endpoint and clears the local tokens. Configure `VITE_API_URL` when the API is hosted on a different origin. The UI deliberately labels connectivity as inventory metadata and does not fabricate live readings.

## Validation coverage
The API foundation test suite verifies public liveness/platform metadata, stable 404 behavior, and unauthenticated rejection for facilities, alerts and threshold-rule creation. Tenant isolation and role behavior are enforced in request handlers by resolving the bearer-token subject against the membership collection and including the authenticated organization ID in resource queries; production deployment should add database-backed integration tests with isolated test tenants.


# Milestone 3 — Environmental intelligence & trend analytics

## Capabilities
- Tenant-wide environmental observation overview over a bounded date window (maximum 90 days), optionally scoped to one facility.
- Observation volume, validated/unverified counts and validation rate, sensor coverage, open alert count, and alert status/severity breakdown.
- Parameter summaries grouped by both parameter and recorded unit, including count, average, minimum, maximum and latest observation time. Units are never combined.
- Daily observation volume and validated counts for operational trend review.
- Paginated facility observation history with date, parameter and quality filters.
- Tenant-scoped threshold rule listing, including version, enabled state and severity.
- React Environmental Intelligence dashboard with coverage, parameter and daily-volume summaries.

## API
- `GET /api/v1/analytics/overview?facilityId=&from=&to=` — tenant-wide or facility-specific summary. Defaults to the previous 30 days; date windows are limited to 90 days.
- `GET /api/v1/facilities/:facilityId/observations?from=&to=&parameter=&quality=&page=&limit=` — facility-scoped observation history.
- `GET /api/v1/rules?facilityId=` — list tenant-scoped threshold rule versions.

## Interpretation boundaries
All aggregates are descriptive statistics of stored sensor observations, grouped by parameter and unit. They do not infer exposure risk, health outcomes, ventilation recommendations or regulatory compliance. Alert status counts reflect current alert lifecycle state, not only alerts created within the selected observation window. No live sensor feed or external integration is introduced.


# Milestone 4 — Calibration & maintenance assurance

## Capabilities
- Tenant-scoped maintenance work orders tied to a facility and sensor, with organization-unique ticket codes, work type, priority, technician/team assignment, summary and due date.
- Work types: calibration, inspection, repair, replacement and cleaning.
- Lifecycle: scheduled → in progress → completed, with cancellation allowed from scheduled or in-progress states. Conditional updates prevent stale concurrent status changes.
- Mandatory completion/cancellation notes; calibration work orders require a human-entered result (passed, failed or adjusted) before completion.
- Optional next calibration due date updates the sensor inventory only after a passed or adjusted calibration result. Failed calibration cannot advance the due date.
- HTTPS-only evidence references, append-only audit events, due/overdue and due-within-seven-days work-order summaries.
- React maintenance workspace for work-order creation, assignment, starting, completion and cancellation.

## API
- `GET /api/v1/maintenance?facilityId=&sensorId=&status=&page=&limit=` — tenant-scoped work orders and due-date summary.
- `POST /api/v1/maintenance` — create a work order after validating that the facility and sensor belong to the authenticated organization.
- `PATCH /api/v1/maintenance/:id/status` — advance or cancel a work order with completion notes and, for calibration, an explicit result.

## Governance and boundaries
Mutations require owner/admin/operator roles. Organization scope is derived from the authenticated principal; client-supplied organization IDs are not accepted. Calibration results are technician-entered records and do not certify sensor accuracy, calibration traceability or regulatory compliance. The workflow does not connect to sensors or automatically alter readings. Evidence is stored as HTTPS references only; no file upload, external technician dispatch or vendor integration is implemented.
