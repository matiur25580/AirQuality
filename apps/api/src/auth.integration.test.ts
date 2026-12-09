import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import request from "supertest";
import { app } from "./app.js";

const mongoUri = process.env.MONGODB_URI;
const integration = mongoUri ? describe : describe.skip;
const password = "AirQuality-Integration-Password-42!";

integration("AirQuality tenant and refresh-session integration", () => {
  beforeAll(async () => {
    await mongoose.connect(mongoUri!);
  });

  beforeEach(async () => {
    await mongoose.connection.dropDatabase();
    await Promise.all(mongoose.modelNames().map((name) => mongoose.model(name).createIndexes()));
  });

  afterAll(async () => {
    await mongoose.disconnect();
  });

  async function register(label: string) {
    const response = await request(app).post("/api/v1/auth/register").send({
      organization: `Air Quality ${label}`,
      name: `Test ${label}`,
      email: `${label.toLowerCase()}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.test`,
      password,
    });
    expect(response.status).toBe(201);
    return response.body as {
      user: { id: string; email: string };
      organization: { id: string };
      accessToken: string;
      refreshToken: string;
    };
  }

  async function createFacility(token: string, code: string) {
    const response = await request(app)
      .post("/api/v1/facilities")
      .set("Authorization", `Bearer ${token}`)
      .send({ code, name: `Facility ${code}`, timezone: "Asia/Kolkata" });
    expect(response.status).toBe(201);
    return response.body.facility as { _id: string; code: string };
  }

  it("isolates facilities and sensors, including foreign sensor observation attempts", async () => {
    const tenantA = await register("TenantA");
    const tenantB = await register("TenantB");
    const facilityA = await createFacility(tenantA.accessToken, "SHARED-01");
    const facilityB = await createFacility(tenantB.accessToken, "SHARED-01");

    const sensorA = await request(app)
      .post(`/api/v1/facilities/${facilityA._id}/sensors`)
      .set("Authorization", `Bearer ${tenantA.accessToken}`)
      .send({
        deviceId: "SENSOR-SHARED-01",
        name: "Indoor PM2.5 sensor",
        parameter: "pm25",
        manufacturer: "Integration Fixture",
      });
    expect(sensorA.status).toBe(201);

    const facilitiesForB = await request(app)
      .get("/api/v1/facilities")
      .set("Authorization", `Bearer ${tenantB.accessToken}`);
    expect(facilitiesForB.status).toBe(200);
    expect(facilitiesForB.body.items.map((item: { _id: string }) => item._id)).toEqual([facilityB._id]);

    const foreignSensors = await request(app)
      .get(`/api/v1/facilities/${facilityA._id}/sensors`)
      .set("Authorization", `Bearer ${tenantB.accessToken}`);
    expect(foreignSensors.status).toBe(404);

    const foreignObservation = await request(app)
      .post("/api/v1/observations")
      .set("Authorization", `Bearer ${tenantB.accessToken}`)
      .send({
        sensorId: sensorA.body.sensor._id,
        value: 180,
        unit: "µg/m³",
        observedAt: "2026-12-01T00:00:00.000Z",
        source: "synthetic integration fixture",
        quality: "validated",
      });
    expect(foreignObservation.status).toBe(404);
    expect(foreignObservation.body.error.code).toBe("SENSOR_NOT_FOUND");
  });

  it("rejects expired refresh credentials and enforces one-time rotation and logout revocation", async () => {
    const tenant = await register("Session");
    const users = mongoose.model("AQUser");
    await users.updateOne(
      { _id: new mongoose.Types.ObjectId(tenant.user.id) },
      { $set: { refreshExpiresAt: new Date(Date.now() - 1000) } },
    );

    const expired = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: tenant.refreshToken });
    expect(expired.status).toBe(401);
    expect(expired.body.error.code).toBe("INVALID_REFRESH_TOKEN");

    const fresh = await register("Rotation");
    const attempts = await Promise.all([
      request(app).post("/api/v1/auth/refresh").send({ refreshToken: fresh.refreshToken }),
      request(app).post("/api/v1/auth/refresh").send({ refreshToken: fresh.refreshToken }),
    ]);
    expect(attempts.map((response) => response.status).sort()).toEqual([200, 401]);
    const rotated = attempts.find((response) => response.status === 200)!;

    const logout = await request(app)
      .post("/api/v1/auth/logout")
      .set("Authorization", `Bearer ${fresh.accessToken}`)
      .send({ refreshToken: rotated.body.refreshToken });
    expect(logout.status).toBe(204);

    const revoked = await request(app)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: rotated.body.refreshToken });
    expect(revoked.status).toBe(401);
    expect(revoked.body.error.code).toBe("INVALID_REFRESH_TOKEN");
  });

  it("uses current membership roles and invalidates access after membership removal", async () => {
    const tenant = await register("Membership");
    const memberships = mongoose.model("AQMembership");
    const filter = {
      userId: new mongoose.Types.ObjectId(tenant.user.id),
      organizationId: new mongoose.Types.ObjectId(tenant.organization.id),
    };
    await memberships.updateOne(filter, { $set: { role: "viewer" } });

    const write = await request(app)
      .post("/api/v1/facilities")
      .set("Authorization", `Bearer ${tenant.accessToken}`)
      .send({ code: "VIEWER-01", name: "Viewer write attempt" });
    expect(write.status).toBe(403);

    await memberships.deleteOne(filter);
    const revoked = await request(app)
      .get("/api/v1/facilities")
      .set("Authorization", `Bearer ${tenant.accessToken}`);
    expect(revoked.status).toBe(403);
  });
});
