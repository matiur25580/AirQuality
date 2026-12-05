# AirQuality architecture — Milestone 1

## Structure
- `apps/api`: Express + TypeScript API, MongoDB/Mongoose connection, Zod environment validation, Pino redacted logging, health endpoints and API error boundary.
- `apps/web`: React + TypeScript + Vite responsive environmental operations workspace.
- npm workspaces coordinate typecheck, tests, dependency audit and production builds.

## Security and operations
Helmet security headers, explicit web-origin CORS, bounded JSON body parsing, disabled framework fingerprint, request completion logs and stable error envelopes are configured. Readiness reports MongoDB connection state; liveness does not depend on MongoDB. CI runs typecheck, tests, production dependency audit and builds.

## Honest scope boundary
This foundation does not yet ingest sensor readings, manage tenants/facilities, configure threshold rules, create alerts, generate health recommendations or connect to BMS/IoT vendors. Dashboard values and location labels are intentionally placeholders. No indoor-air-quality compliance certification is claimed.
