# Security test matrix

This matrix distinguishes automated evidence currently present in the repository from security properties that still need dedicated regression coverage. A missing test is not proof of a vulnerability; it is an assurance gap.

## Existing automated evidence

| Area | Current evidence | Limitation |
|---|---|---|
| Liveness and routing | HTTP test covers `/health/live` and stable 404 envelope | Readiness behavior is not exercised against controlled MongoDB states |
| Authentication boundary | HTTP smoke tests verify unauthenticated requests are rejected for selected protected routes | No full authenticated session or membership matrix |
| Maintenance lifecycle | Unit tests cover allowed and disallowed state transitions | Does not exercise concurrent updates or persistence side effects |
| Public platform metadata | Test verifies declared integrations are empty | Does not validate all public metadata semantics |

## Prioritized gaps

### P0 — required before production exposure
- Cross-tenant isolation tests for facilities, sensors, observations, rules, alerts, work orders and audit records using two organizations.
- RBAC matrix for owner/admin/operator/viewer across every mutation and audit endpoint.
- Authentication tests for malformed, tampered, expired and wrong-organization access tokens; membership revocation after token issuance.
- Refresh-token rotation replay, logout revocation and concurrent refresh race tests.
- Registration/login abuse controls, rate limiting, password policy and account enumeration review.

### P1 — high value
- Facility/sensor parent-child ownership checks and attempts to reference foreign-tenant IDs.
- Alert status transition and role enforcement tests.
- Work-order validation tests: required completion notes, calibration result, failed calibration due-date constraints, HTTPS-only evidence, maximum evidence count and concurrent state changes.
- Audit append-only behavior, actor/tenant attribution and sensitive-field exclusion.
- Query bounds, regex search abuse, pagination edge cases and date-window limits for analytics.
- Error-path tests proving validation/database errors do not disclose secrets or internal details.

### P2 — operational hardening
- Readiness tests for connected/disconnected MongoDB and startup/shutdown behavior.
- Security-header and CORS policy regression tests.
- Structured log redaction and request correlation tests.
- Dependency and container image scanning, backup/restore exercises and retention policy verification.
- Threat-model review for sensor spoofing, stale telemetry, alert fatigue and evidence-reference trust.

## Test execution

Run `npm test`, `npm run typecheck`, `npm run audit` and `npm run build` from the repository root. CI results apply only to the exact commit and workflow run shown on the pull request. No production deployment or live integration validation is implied.
