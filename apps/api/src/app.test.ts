import { canTransitionMaintenance } from "./operations.js";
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
  it("rejects unauthenticated facility access", async () => {
    const r = await request(app).get("/api/v1/facilities");
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe("UNAUTHENTICATED");
  });
  it("rejects unauthenticated alert access", async () => {
    const r = await request(app).get("/api/v1/alerts");
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe("UNAUTHENTICATED");
  });
  it("rejects unauthenticated environmental analytics and observation history", async () => {
    const overview = await request(app).get("/api/v1/analytics/overview");
    expect(overview.status).toBe(401);
    const history = await request(app).get("/api/v1/facilities/000000000000000000000001/observations");
    expect(history.status).toBe(401);
    const rules = await request(app).get("/api/v1/rules");
    expect(rules.status).toBe(401);
  });
  it("allows only valid maintenance work-order transitions", () => {
    expect(canTransitionMaintenance("scheduled","in_progress")).toBe(true);
    expect(canTransitionMaintenance("scheduled","cancelled")).toBe(true);
    expect(canTransitionMaintenance("in_progress","completed")).toBe(true);
    expect(canTransitionMaintenance("in_progress","cancelled")).toBe(true);
    expect(canTransitionMaintenance("completed","scheduled")).toBe(false);
    expect(canTransitionMaintenance("cancelled","in_progress")).toBe(false);
  });
  it("rejects unauthenticated maintenance work-order access", async () => {
    const list = await request(app).get("/api/v1/maintenance");
    expect(list.status).toBe(401);
    const create = await request(app).post("/api/v1/maintenance").send({});
    expect(create.status).toBe(401);
    const update = await request(app).patch("/api/v1/maintenance/000000000000000000000001/status").send({status:"completed"});
    expect(update.status).toBe(401);
  });
  it("rejects unauthenticated threshold rule creation", async () => {
    const r = await request(app).post("/api/v1/rules").send({ threshold: 20 });
    expect(r.status).toBe(401);
    expect(r.body.error.code).toBe("UNAUTHENTICATED");
  });
});
