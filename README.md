# AirQuality

Smart building environmental monitoring platform for indoor sensor readings, threshold rules, facility alerts, equipment locations, maintenance tasks and site comparisons.

This repository is being built incrementally. The initial enterprise foundation deliberately contains no fabricated sensor telemetry, health guidance, live integrations or production-readiness claims.

- **M3 — Environmental intelligence:** tenant-scoped observation trends, parameter/unit summaries, validation coverage, alert status breakdown and facility observation history.

- **M4 — Calibration & maintenance assurance:** tenant-scoped sensor work orders, calibration outcomes, due-date management, technician assignment and auditable service history.


---

## Enterprise project guide

### Product positioning
Building operations teams review indoor sensor observations, thresholds, facility alerts, sensor maintenance and site-level environmental trends.

### Capability map
- Indoor environment command center
- Facility and zone inventory
- Sensor asset registry
- Observation trends
- Parameter and unit summaries
- Threshold rule management
- Facility alert triage
- Sensor calibration planner
- Maintenance work orders
- Service history review
- Site comparison analytics
- Environmental audit history

### Architecture and engineering approach
Build on the repository's existing React, TypeScript, Express and MongoDB/Mongoose foundation. Keep domain rules and authorization in the API, validate untrusted input at boundaries, and preserve tenant scope and auditable workflow decisions where implemented.

### Security and operational guidance
- Keep production secrets outside source control; use managed secret injection and HTTPS.
- Apply least privilege, bounded pagination, validated lifecycle transitions and server-side authorization.
- Treat the frontend as a user-experience layer, not a security boundary.
- The feature and integration boundaries documented in the milestone notes remain authoritative.

### Quality gates
Run the repository's documented typecheck, test, lint/format and build commands before release. Verify CI against the exact commit being reviewed.

### Industry-aligned roadmap candidates
Potential future investments include SSO/MFA, lifecycle-based provisioning, event-driven integrations with retry/idempotency contracts, richer observability and service objectives, accessibility verification, retention controls, recovery exercises and threat-model review. These are candidates, not claims of delivered functionality.

## API and security documentation

- [Implemented API reference](docs/API.md)
- [Security test matrix and prioritized assurance gaps](docs/security-test-matrix.md)

## Illustrative dashboard gallery
The 12 dashboard concepts below are arranged in a **single vertical column**. All records, counts and chart values are fictional sample data. These are illustrative mockups, not captured product screenshots, live metrics or proof that every pictured workflow is implemented.

![AirQuality — 12 illustrative dashboard concepts](docs/assets/dashboard-gallery.svg)

1. **Indoor environment command center** — A concept view showing the workflow context, operational signals and review priorities for indoor environment command center.
2. **Facility and zone inventory** — A concept view showing the workflow context, operational signals and review priorities for facility and zone inventory.
3. **Sensor asset registry** — A concept view showing the workflow context, operational signals and review priorities for sensor asset registry.
4. **Observation trends** — A concept view showing the workflow context, operational signals and review priorities for observation trends.
5. **Parameter and unit summaries** — A concept view showing the workflow context, operational signals and review priorities for parameter and unit summaries.
6. **Threshold rule management** — A concept view showing the workflow context, operational signals and review priorities for threshold rule management.
7. **Facility alert triage** — A concept view showing the workflow context, operational signals and review priorities for facility alert triage.
8. **Sensor calibration planner** — A concept view showing the workflow context, operational signals and review priorities for sensor calibration planner.
9. **Maintenance work orders** — A concept view showing the workflow context, operational signals and review priorities for maintenance work orders.
10. **Service history review** — A concept view showing the workflow context, operational signals and review priorities for service history review.
11. **Site comparison analytics** — A concept view showing the workflow context, operational signals and review priorities for site comparison analytics.
12. **Environmental audit history** — A concept view showing the workflow context, operational signals and review priorities for environmental audit history.
