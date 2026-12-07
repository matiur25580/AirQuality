# AirQuality API reference

This reference describes the HTTP routes currently implemented by the Express API. Base path: `/api/v1`. JSON request and response bodies are used unless noted. It is a source-level contract, not a promise of deployed availability.

## Platform and health

| Method | Path | Authentication | Behavior |
|---|---|---|---|
| GET | `/health/live` | Public | Process liveness; independent of MongoDB |
| GET | `/health/ready` | Public | Readiness based on MongoDB connection; returns 503 when disconnected |
| GET | `/api/v1/platform` | Public | Product name, currently declared capabilities and integration list |
| GET | `/api/v1/me` | Bearer | Current user profile, organization ID and membership role |

## Identity and sessions

| Method | Path | Authentication | Behavior |
|---|---|---|---|
| POST | `/api/v1/auth/register` | Public | Creates a user, organization and owner membership; password length 12–128 |
| POST | `/api/v1/auth/login` | Public | Verifies credentials and organization membership; optional `organizationId` selects membership |
| POST | `/api/v1/auth/refresh` | Public refresh token | Rotates a one-time refresh token and issues a new access token |
| POST | `/api/v1/auth/logout` | Bearer | Revokes the user's stored refresh token |

Access tokens are HMAC-signed and expire after 15 minutes. Refresh tokens are stored as keyed hashes and rotated using a conditional update. Production startup requires a unique `AUTH_SECRET`. Authentication verifies the token and then rechecks organization membership.

## Facilities and sensors

| Method | Path | Role | Behavior |
|---|---|---|---|
| GET | `/api/v1/facilities` | Any member | Tenant-scoped facility list; supports bounded page/limit and name search |
| POST | `/api/v1/facilities` | owner/admin/operator | Creates a facility using server-derived organization scope |
| GET | `/api/v1/facilities/:facilityId/sensors` | Any member | Lists sensors after verifying the facility belongs to the organization |
| POST | `/api/v1/facilities/:facilityId/sensors` | owner/admin/operator | Registers a sensor under a tenant-owned facility |

Sensor parameters: `pm25`, `pm10`, `co2`, `tvoc`, `temperature`, `humidity`. Connection status is currently modeled as unknown/connected/disconnected.

## Observations, thresholds and alerts

| Method | Path | Role | Behavior |
|---|---|---|---|
| POST | `/api/v1/observations` | owner/admin/operator | Records an observation for a sensor in the current organization and evaluates enabled rules |
| GET | `/api/v1/analytics/overview` | Any member | Aggregates observation quality, parameter summaries, daily trends, alerts and sensor count; maximum date window 90 days |
| GET | `/api/v1/facilities/:facilityId/observations` | Any member | Tenant-scoped facility observation history with date, parameter, quality and pagination filters |
| GET | `/api/v1/rules` | Any member | Lists tenant rules, optionally filtered by facility |
| POST | `/api/v1/rules` | owner/admin | Creates a versioned threshold rule for a tenant-owned facility |
| GET | `/api/v1/alerts` | Any member | Lists tenant alerts; optional status filter |
| PATCH | `/api/v1/alerts/:alertId/status` | owner/admin/operator | Acknowledges or resolves a tenant-owned alert |

Rules support `gt`, `gte`, `lt`, and `lte` operators and low/medium/high/critical severity. Alert generation currently occurs when a validated observation crosses an enabled rule.

## Calibration and maintenance

| Method | Path | Role | Behavior |
|---|---|---|---|
| GET | `/api/v1/maintenance` | Any member | Lists tenant work orders with facility/sensor/status filters, pagination and due-date summary |
| POST | `/api/v1/maintenance` | owner/admin/operator | Creates a work order only when facility and sensor both belong to the tenant and facility |
| PATCH | `/api/v1/maintenance/:id/status` | owner/admin/operator | Applies a validated lifecycle transition and records audit history |

Work types: CALIBRATION, INSPECTION, REPAIR, REPLACEMENT, CLEANING. Statuses: scheduled, in_progress, completed, cancelled. Completion/cancellation requires notes; completing a calibration requires a result. Evidence is represented by HTTPS references and descriptions only; this API does not implement file upload or storage.

## Audit

| Method | Path | Role | Behavior |
|---|---|---|---|
| GET | `/api/v1/audit` | owner/admin | Lists the latest 100 audit records for the current organization |

## Cross-cutting contract

- All routes after the router's authentication middleware require `Authorization: Bearer <accessToken>`.
- Organization scope is taken from verified token claims plus a live membership lookup, not from a client-supplied organization ID.
- Role restrictions are enforced server-side for mutations and audit access.
- Common errors include `UNAUTHENTICATED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), validation errors from Zod, and `INTERNAL_ERROR` (500).
- MongoDB readiness is separate from liveness. Most domain routes require a working database.
- No live sensor/BMS/IoT ingestion, external alert delivery, health advice, compliance certification or evidence-file upload is claimed by this API reference.
