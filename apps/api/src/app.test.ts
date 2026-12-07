import { canTransitionMaintenance, escapeSearchTerm, verifyAccessToken } from "./operations.js";
import { describe, it, expect } from "vitest";
import request from "supertest";
import { app } from "./app.js";

describe("AirQuality API foundation", () => {
  it("exposes liveness without database dependency", async () => {
    const r = await request(app).get("/health/live");
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ status: "ok" });
  });

  it("returns stable not found response", async () => {
    const r = await request(app).get("/missing");
    expect(r.status).toBe(404);
    expect(r.body.error.code).toBe("NOT_FOUND");
  });

  it("describes only implemented platform capabilities publicly", async () => {
    const r = await request(app).get("/api/v1/platform");
    expect(r.status).toBe(200);
    expect(r.body.integrations).toEqual([]);
  });

  it.each([
    ["GET", "/api/v1/me"],
    ["POST", "/api/v1/auth/logout"],
    ["GET", "/api/v1/facilities"],
    ["POST", "/api/v1/facilities"],
    ["GET", "/api/v1/facilities/000000000000000000000001/sensors"],
    ["POST", "/api/v1/facilities/000000000000000000000001/sensors"],
    ["POST", "/api/v1/observations"],
    ["GET", "/api/v1/analytics/overview"],
    ["GET", "/api/v1/facilities/000000000000000000000001/observations"],
    ["GET", "/api/v1/rules"],
    ["POST", "/api/v1/rules"],
    ["GET", "/api/v1/alerts"],
    ["PATCH", "/api/v1/alerts/000000000000000000000001/status"],
    ["GET", "/api/v1/maintenance"],
    ["POST", "/api/v1/maintenance"],
    ["PATCH", "/api/v1/maintenance/000000000000000000000001/status"],
    ["GET", "/api/v1/audit"],
  ])("rejects unauthenticated %s %s", async (method, path) => {
    const r = await request(app)[method.toLowerCase() as "get" | "post" | "patch"](path).send({});
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("rejects malformed bearer tokens before protected handlers run", async () => {
    const r = await request(app).get("/api/v1/facilities").set("Authorization", "Bearer not-a-valid-token");
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe("UNAUTHENTICATED");
  });

  it("allows only valid maintenance work-order transitions", () => {
    expect(canTransitionMaintenance("scheduled", "in_progress")).toBe(true);
    expect(canTransitionMaintenance("scheduled", "cancelled")).toBe(true);
    expect(canTransitionMaintenance("in_progress", "completed")).toBe(true);
    expect(canTransitionMaintenance("in_progress", "cancelled")).toBe(true);
    expect(canTransitionMaintenance("completed", "scheduled")).toBe(false);
    expect(canTransitionMaintenance("cancelled", "in_progress")).toBe(false);
  });
});

describe("AirQuality access token verification", () => {
  it.each(["", "a.b.c", "a=.b", "eyJzdWIiOiJ1Iiwib3JnIjoibyIsImV4cCI6OTk5OTk5OTk5OTk5OX0=.invalid"])("rejects malformed or non-canonical tokens", (token) => {
    expect(verifyAccessToken(token)).toBeNull();
  });
});


describe("facility search query escaping", () => {
  it("treats user search text literally instead of as a regular expression", () => {
    expect(escapeSearchTerm("office.*(north)+[A-Z]")).toBe("office\\.\\*\\(north\\)\\+\\[A-Z\\]");
    expect(escapeSearchTerm("Building 12 - East")).toBe("Building 12 - East");
  });
});
