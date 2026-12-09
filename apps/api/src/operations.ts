import { Router, type Request, type Response, type NextFunction } from "express";
import mongoose, { Schema } from "mongoose";
import { randomBytes, scrypt as scryptCallback, timingSafeEqual, createHmac } from "node:crypto";
import { promisify } from "node:util";

declare global {
  namespace Express {
    interface Request {
      auth?: { userId: string; organizationId: string; role: string };
    }
  }
}
import { z } from "zod";

const scrypt = promisify(scryptCallback);
const router = Router();
const fallbackSecret = "development-only-change-this-secret-32";
const secret = process.env.AUTH_SECRET ?? fallbackSecret;
if (process.env.NODE_ENV === "production" && secret === fallbackSecret) {
  throw new Error("AUTH_SECRET must be configured with a unique secret in production");
}
const sign = (payload: object) => {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const signature = createHmac("sha256", secret).update(body).digest("base64url");
  return body + "." + signature;
};
export const verifyAccessToken = (token: string) => {
  try {
    const parts = token.split(".");
    if (parts.length !== 2) return null;
    const [body, signature] = parts;
    if (!body || !signature || !/^[A-Za-z0-9_-]+$/.test(body) || !/^[A-Za-z0-9_-]+$/.test(signature)) return null;
    const bodyBytes = Buffer.from(body, "base64url");
    const actual = Buffer.from(signature, "base64url");
    if (bodyBytes.toString("base64url") !== body || actual.toString("base64url") !== signature) return null;
    const expected = createHmac("sha256", secret).update(body).digest();
    if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;
    const value = JSON.parse(bodyBytes.toString()) as { sub?: unknown; org?: unknown; exp?: unknown };
    if (typeof value.sub !== "string" || !value.sub || typeof value.org !== "string" || !value.org) return null;
    if (typeof value.exp !== "number" || !Number.isFinite(value.exp) || value.exp <= Date.now()) return null;
    return value;
  } catch { return null; }
};

const Organization: any = mongoose.models.Organization ?? mongoose.model("Organization", new Schema({
  name: { type: String, required: true, trim: true }, slug: { type: String, required: true, unique: true },
}, { timestamps: true }));
const User: any = mongoose.models.AQUser ?? mongoose.model("AQUser", new Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  passwordHash: { type: String, required: true }, refreshHash: { type: String, select: false }, refreshOrganizationId: { type: Schema.Types.ObjectId }, refreshExpiresAt: { type: Date }, name: { type: String, required: true },
}, { timestamps: true }));
const Membership: any = mongoose.models.AQMembership ?? mongoose.model("AQMembership", new Schema({
  organizationId: { type: Schema.Types.ObjectId, required: true, index: true },
  userId: { type: Schema.Types.ObjectId, required: true, index: true },
  role: { type: String, enum: ["owner", "admin", "operator", "viewer"], default: "operator" },
}, { timestamps: true }).index({ organizationId: 1, userId: 1 }, { unique: true }));
const Facility: any = mongoose.models.AQFacility ?? mongoose.model("AQFacility", new Schema({
  organizationId: { type: Schema.Types.ObjectId, required: true, index: true },
  code: { type: String, required: true }, name: { type: String, required: true },
  address: String, timezone: String, status: { type: String, enum: ["active", "inactive"], default: "active" },
}, { timestamps: true }).index({ organizationId: 1, code: 1 }, { unique: true }));
const Sensor: any = mongoose.models.AQSensor ?? mongoose.model("AQSensor", new Schema({
  organizationId: { type: Schema.Types.ObjectId, required: true, index: true },
  facilityId: { type: Schema.Types.ObjectId, required: true, index: true },
  deviceId: { type: String, required: true }, name: { type: String, required: true },
  parameter: { type: String, enum: ["pm25", "pm10", "co2", "tvoc", "temperature", "humidity"], required: true },
  manufacturer: String, model: String, serialNumber: String, installedAt: Date, calibrationDueAt: Date,
  connectionStatus: { type: String, enum: ["unknown", "connected", "disconnected"], default: "unknown" },
}, { timestamps: true }).index({ organizationId: 1, deviceId: 1 }, { unique: true }));
const Observation: any = mongoose.models.AQObservation ?? mongoose.model("AQObservation", new Schema({
  organizationId: { type: Schema.Types.ObjectId, required: true, index: true },
  facilityId: { type: Schema.Types.ObjectId, required: true, index: true },
  sensorId: { type: Schema.Types.ObjectId, required: true, index: true },
  parameter: { type: String, required: true }, value: { type: Number, required: true },
  unit: { type: String, required: true }, observedAt: { type: Date, required: true },
  source: { type: String, required: true }, quality: { type: String, enum: ["validated", "unverified"], default: "unverified" },
}, { timestamps: true }).index({ organizationId: 1, sensorId: 1, observedAt: -1 }));
const Rule: any = mongoose.models.AQRule ?? mongoose.model("AQRule", new Schema({
  organizationId: { type: Schema.Types.ObjectId, required: true, index: true },
  facilityId: { type: Schema.Types.ObjectId, required: true, index: true },
  parameter: { type: String, required: true }, operator: { type: String, enum: ["gt", "gte", "lt", "lte"], required: true },
  threshold: { type: Number, required: true }, unit: { type: String, required: true },
  severity: { type: String, enum: ["low", "medium", "high", "critical"], default: "medium" },
  version: { type: Number, default: 1 }, enabled: { type: Boolean, default: true },
}, { timestamps: true }));
const Alert: any = mongoose.models.AQAlert ?? mongoose.model("AQAlert", new Schema({
  organizationId: { type: Schema.Types.ObjectId, required: true, index: true },
  facilityId: { type: Schema.Types.ObjectId, required: true }, ruleId: { type: Schema.Types.ObjectId, required: true },
  observationId: { type: Schema.Types.ObjectId, required: true }, message: { type: String, required: true },
  severity: String, status: { type: String, enum: ["open", "acknowledged", "resolved"], default: "open" },
  acknowledgedBy: Schema.Types.ObjectId, resolvedAt: Date,
}, { timestamps: true }).index({ organizationId: 1, observationId: 1, ruleId: 1 }, { unique: true }));
const Audit: any = mongoose.models.AQAudit ?? mongoose.model("AQAudit", new Schema({
  organizationId: Schema.Types.ObjectId, actorId: Schema.Types.ObjectId,
  action: String, resourceType: String, resourceId: Schema.Types.ObjectId, details: Schema.Types.Mixed,
}, { timestamps: true }));


const MaintenanceWorkOrder: any = mongoose.models.AQMaintenanceWorkOrder ?? mongoose.model("AQMaintenanceWorkOrder", new Schema({
  organizationId:{type:Schema.Types.ObjectId,required:true,index:true},
  facilityId:{type:Schema.Types.ObjectId,required:true,index:true,ref:"AQFacility"},
  sensorId:{type:Schema.Types.ObjectId,required:true,index:true,ref:"AQSensor"},
  ticketCode:{type:String,required:true,uppercase:true,trim:true,maxlength:48},
  workType:{type:String,enum:["CALIBRATION","INSPECTION","REPAIR","REPLACEMENT","CLEANING"],required:true},
  priority:{type:String,enum:["low","medium","high","critical"],default:"medium"},
  status:{type:String,enum:["scheduled","in_progress","completed","cancelled"],default:"scheduled"},
  summary:{type:String,required:true,maxlength:2000},
  assignedTo:{type:String,required:true,maxlength:160},
  dueAt:{type:Date,required:true},
  startedAt:Date,
  completedAt:Date,
  completionNotes:{type:String,maxlength:2000},
  calibrationResult:{type:String,enum:["passed","failed","adjusted","not_applicable"]},
  nextCalibrationDueAt:Date,
  evidenceReferences:{type:[{url:{type:String,required:true,maxlength:2048},description:{type:String,required:true,maxlength:300}}],default:[]},
  createdBy:{type:Schema.Types.ObjectId,required:true},
  updatedBy:{type:Schema.Types.ObjectId,required:true},
},{timestamps:true,versionKey:false}));
MaintenanceWorkOrder.schema.index({organizationId:1,ticketCode:1},{unique:true});
MaintenanceWorkOrder.schema.index({organizationId:1,status:1,dueAt:1});
MaintenanceWorkOrder.schema.index({organizationId:1,sensorId:1,createdAt:-1});

declare global { namespace Express { interface Request { auth?: { userId: string; organizationId: string; role: string } } } }
type AuthRequest = Request;
const asyncRoute = (fn: (req: AuthRequest, res: Response) => Promise<unknown>) =>
  (req: Request, res: Response, next: NextFunction) => Promise.resolve(fn(req as AuthRequest, res)).catch(next);
const authenticate = (req: AuthRequest, res: Response, next: NextFunction) => {
  void (async () => {
    const header = req.header("authorization") ?? "";
    const claims = header.startsWith("Bearer ") ? verifyAccessToken(header.slice(7)) : null;
    if (!claims?.sub || !claims?.org) {
      res.status(401).json({ error: { code: "UNAUTHENTICATED", message: "Valid access token required" } });
      return;
    }
    const membership = await Membership.findOne({ userId: claims.sub, organizationId: claims.org }).lean();
    if (!membership) {
      res.status(403).json({ error: { code: "FORBIDDEN", message: "Organization membership required" } });
      return;
    }
    Object.assign(req, { auth: { userId: String(claims.sub), organizationId: String(claims.org), role: String(membership.role) } });
    next();
  })().catch(next);
};
const requireRole = (...roles: string[]) => (req: Request, res: Response, next: NextFunction) => {
  const auth = (req as AuthRequest).auth;
  if (!auth || !roles.includes(auth.role)) return res.status(403).json({ error: { code: "FORBIDDEN", message: "Insufficient role" } });
  next();
};
export const escapeSearchTerm = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const parse = <T,>(schema: z.ZodType<T>, input: unknown): T => schema.parse(input);
const id = (value: unknown): value is string => typeof value === "string" && mongoose.isValidObjectId(value);
const audit = (auth: NonNullable<AuthRequest["auth"]>, action: string, resourceType: string, resourceId: mongoose.Types.ObjectId, details: object = {}) =>
  Audit.create({ organizationId: auth.organizationId, actorId: auth.userId, action, resourceType, resourceId, details });

router.post("/auth/register", asyncRoute(async (req, res) => {
  const input = parse(z.object({ organization: z.string().min(2).max(100), name: z.string().min(2).max(100), email: z.string().email(), password: z.string().min(12).max(128) }), req.body);
  const email = input.email.toLowerCase();
  if (await User.exists({ email })) return res.status(409).json({ error: { code: "EMAIL_EXISTS", message: "Email already registered" } });
  const salt = randomBytes(16).toString("hex");
  const hash = (await scrypt(input.password, salt, 64)) as Buffer;
  const user = await User.create({ email, name: input.name, passwordHash: salt + ":" + hash.toString("hex") });
  const slug = input.organization.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-" + randomBytes(3).toString("hex");
  const org = await Organization.create({ name: input.organization, slug });
  await Membership.create({ organizationId: org._id, userId: user._id, role: "owner" });
  const accessToken = sign({ sub: String(user._id), org: String(org._id), exp: Date.now() + 15 * 60_000 });
  const refreshToken = randomBytes(48).toString("base64url");
  await User.updateOne({ _id: user._id }, { $set: { refreshHash: createHmac("sha256", secret).update(refreshToken).digest("hex"), refreshOrganizationId: org._id, refreshExpiresAt: new Date(Date.now() + 30 * 86400_000) } });
  return res.status(201).json({ accessToken, refreshToken, expiresIn: 900, user: { id: user.id, name: user.name, email }, organization: { id: org.id, name: org.name, role: "owner" } });
}));
router.post("/auth/login", asyncRoute(async (req, res) => {
  const input = parse(z.object({ email: z.string().email(), password: z.string().min(1), organizationId: z.string().optional() }), req.body);
  const user = await User.findOne({ email: input.email.toLowerCase() });
  if (!user) return res.status(401).json({ error: { code: "INVALID_CREDENTIALS", message: "Invalid email or password" } });
  const [salt, stored] = user.passwordHash.split(":");
  const candidate = (await scrypt(input.password, salt, 64)) as Buffer;
  const expected = Buffer.from(stored, "hex");
  if (candidate.length !== expected.length || !timingSafeEqual(candidate, expected)) return res.status(401).json({ error: { code: "INVALID_CREDENTIALS", message: "Invalid email or password" } });
  const membership = await Membership.findOne({ userId: user._id, ...(input.organizationId ? { organizationId: input.organizationId } : {}) });
  if (!membership) return res.status(403).json({ error: { code: "NO_MEMBERSHIP", message: "No matching organization membership" } });
  const org = await Organization.findById(membership.organizationId);
  const accessToken = sign({ sub: String(user._id), org: String(org!._id), exp: Date.now() + 15 * 60_000 });
  const refreshToken = randomBytes(48).toString("base64url");
  user.set("refreshHash", createHmac("sha256", secret).update(refreshToken).digest("hex"));
  user.set("refreshOrganizationId", membership.organizationId);
  user.set("refreshExpiresAt", new Date(Date.now() + 30 * 86400_000));
  await user.save();
  return res.json({ accessToken, refreshToken, expiresIn: 900, user: { id: user.id, name: user.name, email: user.email }, organization: { id: org!.id, name: org!.name, role: membership.role } });
}));
router.post("/auth/refresh", asyncRoute(async (req, res) => {
  const input = parse(z.object({ refreshToken: z.string().min(32) }), req.body);
  const hash = createHmac("sha256", secret).update(input.refreshToken).digest("hex");
  const nextRefresh = randomBytes(48).toString("base64url");
  const nextHash = createHmac("sha256", secret).update(nextRefresh).digest("hex");
  // A single conditional update makes rotation one-time even under concurrent refresh requests.
  const user = await User.findOneAndUpdate(
    { refreshHash: hash, refreshOrganizationId: { $exists: true }, refreshExpiresAt: { $gt: new Date() } },
    { $set: { refreshHash: nextHash, refreshExpiresAt: new Date(Date.now() + 30 * 86400_000) } },
    { new: true },
  ).select("+refreshHash");
  if (!user) return res.status(401).json({ error: { code: "INVALID_REFRESH_TOKEN", message: "Refresh token is invalid or already rotated" } });
  const organizationId = String(user.get("refreshOrganizationId"));
  const membership = await Membership.findOne({ userId: user._id, organizationId });
  if (!membership) {
    await User.updateOne({ _id: user._id, refreshHash: nextHash }, { $unset: { refreshHash: 1, refreshOrganizationId: 1, refreshExpiresAt: 1 } });
    return res.status(403).json({ error: { code: "NO_MEMBERSHIP", message: "Membership required" } });
  }
  const accessToken = sign({ sub: String(user._id), org: organizationId, exp: Date.now() + 15 * 60_000 });
  return res.json({ accessToken, refreshToken: nextRefresh, expiresIn: 900 });
}));
router.post("/auth/logout", authenticate, asyncRoute(async (req, res) => {
  await User.updateOne({ _id: (req as AuthRequest).auth!.userId }, { $unset: { refreshHash: 1, refreshOrganizationId: 1, refreshExpiresAt: 1 } });
  return res.status(204).end();
}));

router.use(authenticate);
router.get("/me", asyncRoute(async (req, res) => {
  const user = await User.findById((req as AuthRequest).auth!.userId).select("name email").lean();
  return res.json({ user, organizationId: (req as AuthRequest).auth!.organizationId, role: (req as AuthRequest).auth!.role });
}));
router.get("/facilities", asyncRoute(async (req, res) => {
  const page = Math.max(1, Number(req.query.page) || 1), limit = Math.min(100, Math.max(1, Number(req.query.limit) || 20));
  const filter: Record<string, unknown> = { organizationId: (req as AuthRequest).auth!.organizationId };
  if (req.query.search) filter.name = { $regex: escapeSearchTerm(String(req.query.search).slice(0, 80)), $options: "i" };
  const [items, total] = await Promise.all([Facility.find(filter).sort({ name: 1 }).skip((page - 1) * limit).limit(limit).lean(), Facility.countDocuments(filter)]);
  return res.json({ items, page, limit, total });
}));
router.post("/facilities", requireRole("owner", "admin", "operator"), asyncRoute(async (req, res) => {
  const input = parse(z.object({ code: z.string().min(2).max(32).regex(/^[A-Za-z0-9_-]+$/), name: z.string().min(2).max(120), address: z.string().max(300).optional(), timezone: z.string().max(80).optional() }), req.body);
  const facility = await Facility.create({ ...input, organizationId: (req as AuthRequest).auth!.organizationId });
  await audit((req as AuthRequest).auth!, "facility.created", "facility", facility._id);
  return res.status(201).json({ facility });
}));
router.get("/facilities/:facilityId/sensors", asyncRoute(async (req, res) => {
  if (!id(req.params.facilityId)) return res.status(400).json({ error: { code: "INVALID_ID", message: "Invalid facility id" } });
  const facility = await Facility.exists({ _id: req.params.facilityId, organizationId: (req as AuthRequest).auth!.organizationId });
  if (!facility) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Facility not found" } });
  return res.json({ items: await Sensor.find({ facilityId: req.params.facilityId, organizationId: (req as AuthRequest).auth!.organizationId }).lean() });
}));
router.post("/facilities/:facilityId/sensors", requireRole("owner", "admin", "operator"), asyncRoute(async (req, res) => {
  if (!id(req.params.facilityId)) return res.status(400).json({ error: { code: "INVALID_ID", message: "Invalid facility id" } });
  const facility = await Facility.exists({ _id: req.params.facilityId, organizationId: (req as AuthRequest).auth!.organizationId });
  if (!facility) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Facility not found" } });
  const input = parse(z.object({ deviceId: z.string().min(2).max(64), name: z.string().min(2).max(120), parameter: z.enum(["pm25", "pm10", "co2", "tvoc", "temperature", "humidity"]), manufacturer: z.string().max(100).optional(), model: z.string().max(100).optional(), serialNumber: z.string().max(100).optional(), installedAt: z.coerce.date().optional(), calibrationDueAt: z.coerce.date().optional() }), req.body);
  const sensor = await Sensor.create({ ...input, organizationId: (req as AuthRequest).auth!.organizationId, facilityId: req.params.facilityId });
  await audit((req as AuthRequest).auth!, "sensor.created", "sensor", sensor._id);
  return res.status(201).json({ sensor });
}));
router.post("/observations", requireRole("owner", "admin", "operator"), asyncRoute(async (req, res) => {
  const input = parse(z.object({ sensorId: z.string().refine(id), value: z.number().finite(), unit: z.string().min(1).max(16), observedAt: z.coerce.date(), source: z.string().min(2).max(120), quality: z.enum(["validated", "unverified"]).default("unverified") }), req.body);
  const sensor = await Sensor.findOne({ _id: input.sensorId, organizationId: (req as AuthRequest).auth!.organizationId }).lean();
  if (!sensor) return res.status(404).json({ error: { code: "SENSOR_NOT_FOUND", message: "Sensor not found in this organization" } });
  const observation = await Observation.create({ ...input, parameter: sensor.parameter, facilityId: sensor.facilityId, organizationId: (req as AuthRequest).auth!.organizationId });
  const rules = await Rule.find({ organizationId: (req as AuthRequest).auth!.organizationId, facilityId: sensor.facilityId, parameter: sensor.parameter, enabled: true }).lean();
  for (const rule of rules) {
    const triggered = rule.operator === "gt" ? input.value > rule.threshold : rule.operator === "gte" ? input.value >= rule.threshold : rule.operator === "lt" ? input.value < rule.threshold : input.value <= rule.threshold;
    if (triggered && input.quality === "validated") {
      await Alert.updateOne({ organizationId: (req as AuthRequest).auth!.organizationId, observationId: observation._id, ruleId: rule._id }, { $setOnInsert: { organizationId: (req as AuthRequest).auth!.organizationId, facilityId: sensor.facilityId, ruleId: rule._id, observationId: observation._id, severity: rule.severity, message: `${sensor.parameter} ${rule.operator} ${rule.threshold} ${rule.unit}; observed ${input.value} ${input.unit}`, status: "open" } }, { upsert: true });
    }
  }
  await audit((req as AuthRequest).auth!, "observation.recorded", "observation", observation._id, { quality: input.quality });
  return res.status(201).json({ observation, evaluatedRules: rules.length });
}));
router.post("/rules", requireRole("owner", "admin"), asyncRoute(async (req, res) => {
  const input = parse(z.object({ facilityId: z.string().refine(id), parameter: z.enum(["pm25", "pm10", "co2", "tvoc", "temperature", "humidity"]), operator: z.enum(["gt", "gte", "lt", "lte"]), threshold: z.number().finite(), unit: z.string().min(1).max(16), severity: z.enum(["low", "medium", "high", "critical"]).default("medium") }), req.body);
  const facility = await Facility.exists({ _id: input.facilityId, organizationId: (req as AuthRequest).auth!.organizationId });
  if (!facility) return res.status(404).json({ error: { code: "FACILITY_NOT_FOUND", message: "Facility not found" } });
  const previous = await Rule.findOne({ organizationId: (req as AuthRequest).auth!.organizationId, facilityId: input.facilityId, parameter: input.parameter }).sort({ version: -1 });
  const rule = await Rule.create({ ...input, organizationId: (req as AuthRequest).auth!.organizationId, version: (previous?.version ?? 0) + 1 });
  await audit((req as AuthRequest).auth!, "threshold_rule.created", "rule", rule._id, { version: rule.version });
  return res.status(201).json({ rule });
}));
router.get("/alerts", asyncRoute(async (req, res) => {
  const filter: Record<string, unknown> = { organizationId: (req as AuthRequest).auth!.organizationId };
  if (["open", "acknowledged", "resolved"].includes(String(req.query.status))) filter.status = req.query.status;
  return res.json({ items: await Alert.find(filter).sort({ createdAt: -1 }).limit(100).lean() });
}));
router.patch("/alerts/:alertId/status", requireRole("owner", "admin", "operator"), asyncRoute(async (req, res) => {
  if (!id(req.params.alertId)) return res.status(400).json({ error: { code: "INVALID_ID", message: "Invalid alert id" } });
  const status = parse(z.enum(["acknowledged", "resolved"]), (req.body as { status?: unknown })?.status);
  const alert = await Alert.findOneAndUpdate({ _id: req.params.alertId, organizationId: (req as AuthRequest).auth!.organizationId }, { $set: { status, ...(status === "acknowledged" ? { acknowledgedBy: (req as AuthRequest).auth!.userId } : { resolvedAt: new Date() }) } }, { new: true });
  if (!alert) return res.status(404).json({ error: { code: "NOT_FOUND", message: "Alert not found" } });
  await audit((req as AuthRequest).auth!, `alert.${status}`, "alert", alert._id);
  return res.json({ alert });
}));

const analyticsWindow=(fromValue:unknown,toValue:unknown)=>{const to=toValue?new Date(String(toValue)):new Date(),from=fromValue?new Date(String(fromValue)):new Date(to.getTime()-30*86400000);if(Number.isNaN(from.getTime())||Number.isNaN(to.getTime())||from>=to||to.getTime()-from.getTime()>90*86400000)return null;return{from,to};};
router.get("/analytics/overview",asyncRoute(async(req,res)=>{const auth=(req as AuthRequest).auth!,window=analyticsWindow(req.query.from,req.query.to);if(!window)return res.status(400).json({error:{code:"INVALID_DATE_RANGE",message:"Provide a valid date range of at most 90 days"}});const{from,to}=window,match:Record<string,unknown>={organizationId:new mongoose.Types.ObjectId(auth.organizationId),observedAt:{$gte:from,$lte:to}};if(req.query.facilityId){if(!id(req.query.facilityId))return res.status(400).json({error:{code:"INVALID_ID",message:"Invalid facility id"}});const facility=await Facility.exists({_id:req.query.facilityId,organizationId:auth.organizationId});if(!facility)return res.status(404).json({error:{code:"FACILITY_NOT_FOUND",message:"Facility not found"}});match.facilityId=new mongoose.Types.ObjectId(String(req.query.facilityId));}const[quality,parameters,daily,alertSummary,sensorCount]=await Promise.all([Observation.aggregate([{$match:match},{$group:{_id:"$quality",count:{$sum:1}}}]),Observation.aggregate([{$match:match},{$group:{_id:{parameter:"$parameter",unit:"$unit"},count:{$sum:1},average:{$avg:"$value"},minimum:{$min:"$value"},maximum:{$max:"$value"},latest:{$max:"$observedAt"}}},{$sort:{count:-1}}]),Observation.aggregate([{$match:match},{$group:{_id:{$dateToString:{format:"%Y-%m-%d",date:"$observedAt"}},count:{$sum:1},validated:{$sum:{$cond:[{$eq:["$quality","validated"]},1,0]}}}},{$sort:{"_id":1}}]),Alert.aggregate([{$match:{organizationId:new mongoose.Types.ObjectId(auth.organizationId),...(match.facilityId?{facilityId:match.facilityId}:{})}},{$group:{_id:{status:"$status",severity:"$severity"},count:{$sum:1}}}]),Sensor.countDocuments({organizationId:auth.organizationId,...(match.facilityId?{facilityId:match.facilityId}:{})})]);const qualityCounts={validated:0,unverified:0};for(const q of quality)if(q._id in qualityCounts)(qualityCounts as any)[q._id]=q.count;const alerts={open:0,acknowledged:0,resolved:0,bySeverity:{low:0,medium:0,high:0,critical:0}};for(const a of alertSummary){(alerts as any)[a._id.status]=(alerts as any)[a._id.status]+a.count;if(a._id.severity in alerts.bySeverity)(alerts.bySeverity as any)[a._id.severity]+=a.count;}return res.json({from,to,summary:{totalObservations:quality.reduce((n:number,x:any)=>n+x.count,0),validatedObservations:qualityCounts.validated,unverifiedObservations:qualityCounts.unverified,validationRate:qualityCounts.validated+qualityCounts.unverified?Math.round(qualityCounts.validated/(qualityCounts.validated+qualityCounts.unverified)*10000)/100: null,sensorsInScope:sensorCount,openAlerts:alerts.open},quality:qualityCounts,alerts,parameters:parameters.map((p:any)=>({parameter:p._id.parameter,unit:p._id.unit,count:p.count,average:Math.round(p.average*100)/100,minimum:p.minimum,maximum:p.maximum,latestAt:p.latest})),daily:daily.map((d:any)=>({date:d._id,count:d.count,validated:d.validated}))});}));
router.get("/facilities/:facilityId/observations",asyncRoute(async(req,res)=>{const auth=(req as AuthRequest).auth!;if(!id(req.params.facilityId))return res.status(400).json({error:{code:"INVALID_ID",message:"Invalid facility id"}});const facility=await Facility.exists({_id:req.params.facilityId,organizationId:auth.organizationId});if(!facility)return res.status(404).json({error:{code:"FACILITY_NOT_FOUND",message:"Facility not found"}});const window=analyticsWindow(req.query.from,req.query.to);if(!window)return res.status(400).json({error:{code:"INVALID_DATE_RANGE",message:"Provide a valid date range of at most 90 days"}});const{from,to}=window,page=Math.max(1,Number(req.query.page)||1),limit=Math.min(100,Math.max(1,Number(req.query.limit)||50)),filter:Record<string,unknown>={organizationId:auth.organizationId,facilityId:req.params.facilityId,observedAt:{$gte:from,$lte:to}};if(req.query.parameter){const p=parse(z.enum(["pm25","pm10","co2","tvoc","temperature","humidity"]),req.query.parameter);filter.parameter=p;}if(req.query.quality)filter.quality=parse(z.enum(["validated","unverified"]),req.query.quality);const[items,total]=await Promise.all([Observation.find(filter).sort({observedAt:-1}).skip((page-1)*limit).limit(limit).lean(),Observation.countDocuments(filter)]);return res.json({items,page,limit,total,pages:Math.ceil(total/limit),from,to});}));
router.get("/rules",asyncRoute(async(req,res)=>{const auth=(req as AuthRequest).auth!,filter:Record<string,unknown>={organizationId:auth.organizationId};if(req.query.facilityId){if(!id(req.query.facilityId))return res.status(400).json({error:{code:"INVALID_ID",message:"Invalid facility id"}});filter.facilityId=req.query.facilityId;}return res.json({items:await Rule.find(filter).sort({facilityId:1,parameter:1,version:-1}).limit(200).lean()});}));


const maintenanceEvidence=z.array(z.object({url:z.string().url().max(2048).refine(v=>v.startsWith("https://"),"Evidence references must use HTTPS"),description:z.string().trim().min(3).max(300)}).strict()).max(20).default([]);
const maintenanceCreate=z.object({facilityId:z.string().refine(id),sensorId:z.string().refine(id),ticketCode:z.string().trim().min(3).max(48).regex(/^[A-Za-z0-9_-]+$/),workType:z.enum(["CALIBRATION","INSPECTION","REPAIR","REPLACEMENT","CLEANING"]),priority:z.enum(["low","medium","high","critical"]).default("medium"),summary:z.string().trim().min(10).max(2000),assignedTo:z.string().trim().min(2).max(160),dueAt:z.coerce.date(),evidenceReferences:maintenanceEvidence}).strict();
const maintenanceUpdate=z.object({status:z.enum(["in_progress","completed","cancelled"]),completionNotes:z.string().trim().min(5).max(2000).optional(),calibrationResult:z.enum(["passed","failed","adjusted","not_applicable"]).optional(),nextCalibrationDueAt:z.coerce.date().optional(),evidenceReferences:maintenanceEvidence.optional()}).strict();
export function canTransitionMaintenance(from:string,to:string){return(from==="scheduled"&&(to==="in_progress"||to==="cancelled"))||(from==="in_progress"&&(to==="completed"||to==="cancelled"));}
router.get("/maintenance",asyncRoute(async(req,res)=>{const auth=(req as AuthRequest).auth!,page=Math.max(1,Number(req.query.page)||1),limit=Math.min(100,Math.max(1,Number(req.query.limit)||50)),filter:Record<string,unknown>={organizationId:auth.organizationId};for(const field of ["facilityId","sensorId"] as const)if(req.query[field]){if(!id(req.query[field]))return res.status(400).json({error:{code:"INVALID_ID",message:"Invalid "+field}});filter[field]=req.query[field];}if(["scheduled","in_progress","completed","cancelled"].includes(String(req.query.status)))filter.status=req.query.status;const now=new Date(),soon=new Date(now.getTime()+7*86400000),[items,total,scheduled,inProgress,completed,overdue,dueSoon]=await Promise.all([MaintenanceWorkOrder.find(filter).sort({dueAt:1,createdAt:-1}).skip((page-1)*limit).limit(limit).populate("facilityId","code name").populate("sensorId","deviceId name parameter calibrationDueAt").lean(),MaintenanceWorkOrder.countDocuments(filter),MaintenanceWorkOrder.countDocuments({...filter,status:"scheduled"}),MaintenanceWorkOrder.countDocuments({...filter,status:"in_progress"}),MaintenanceWorkOrder.countDocuments({...filter,status:"completed"}),MaintenanceWorkOrder.countDocuments({...filter,status:{$in:["scheduled","in_progress"]},dueAt:{$lt:now}}),MaintenanceWorkOrder.countDocuments({...filter,status:{$in:["scheduled","in_progress"]},dueAt:{$gte:now,$lte:soon}})]);return res.json({items,page,limit,total,pages:Math.ceil(total/limit),summary:{scheduled,inProgress,completed,overdue,dueWithinSevenDays:dueSoon}});}));
router.post("/maintenance",requireRole("owner","admin","operator"),asyncRoute(async(req,res)=>{const auth=(req as AuthRequest).auth!,v=maintenanceCreate.parse(req.body),facility=await Facility.findOne({_id:v.facilityId,organizationId:auth.organizationId});if(!facility)return res.status(404).json({error:{code:"FACILITY_NOT_FOUND",message:"Facility not found"}});const sensor=await Sensor.findOne({_id:v.sensorId,facilityId:facility._id,organizationId:auth.organizationId});if(!sensor)return res.status(404).json({error:{code:"SENSOR_NOT_FOUND",message:"Sensor not found in this facility"}});const item=await MaintenanceWorkOrder.create({...v,organizationId:auth.organizationId,createdBy:auth.userId,updatedBy:auth.userId});await audit(auth,"maintenance.work_order_created","maintenance_work_order",item._id,{ticketCode:v.ticketCode,workType:v.workType,sensorId:v.sensorId});return res.status(201).json({item});}));
router.patch("/maintenance/:id/status",requireRole("owner","admin","operator"),asyncRoute(async(req,res)=>{const auth=(req as AuthRequest).auth!;if(!id(req.params.id))return res.status(400).json({error:{code:"INVALID_ID",message:"Invalid work order id"}});const v=maintenanceUpdate.parse(req.body),item=await MaintenanceWorkOrder.findOne({_id:req.params.id,organizationId:auth.organizationId});if(!item)return res.status(404).json({error:{code:"WORK_ORDER_NOT_FOUND",message:"Maintenance work order not found"}});if(!canTransitionMaintenance(item.status,v.status))return res.status(409).json({error:{code:"INVALID_WORK_ORDER_TRANSITION",message:"Work order status transition is not allowed"}});if(v.status!=="in_progress"&&!v.completionNotes)return res.status(422).json({error:{code:"COMPLETION_NOTES_REQUIRED",message:"Completion or cancellation notes are required"}});if(v.status==="completed"&&item.workType==="CALIBRATION"&&!v.calibrationResult)return res.status(422).json({error:{code:"CALIBRATION_RESULT_REQUIRED",message:"A calibration result is required to complete calibration work"}});if(v.calibrationResult==="failed"&&v.nextCalibrationDueAt)return res.status(422).json({error:{code:"INVALID_CALIBRATION_DUE_DATE",message:"A failed calibration cannot update the next calibration due date"}});const set:Record<string,unknown>={status:v.status,updatedBy:auth.userId,...(v.evidenceReferences?{evidenceReferences:v.evidenceReferences}:{})};if(v.status==="in_progress")set.startedAt=new Date();else{if(v.status==="completed")set.completedAt=new Date();else set.cancelledAt=new Date();set.completionNotes=v.completionNotes;if(v.calibrationResult)set.calibrationResult=v.calibrationResult;if(v.nextCalibrationDueAt)set.nextCalibrationDueAt=v.nextCalibrationDueAt;}const updated=await MaintenanceWorkOrder.findOneAndUpdate({_id:item._id,organizationId:auth.organizationId,status:item.status},{$set:set},{new:true,runValidators:true});if(!updated)return res.status(409).json({error:{code:"WORK_ORDER_STATE_CHANGED",message:"Work order changed concurrently; reload and retry"}});if(v.status==="completed"&&item.workType==="CALIBRATION"&&["passed","adjusted"].includes(v.calibrationResult||"")&&v.nextCalibrationDueAt){await Sensor.updateOne({_id:item.sensorId,organizationId:auth.organizationId,facilityId:item.facilityId},{$set:{calibrationDueAt:v.nextCalibrationDueAt}});}await audit(auth,"maintenance.work_order_"+v.status,"maintenance_work_order",item._id,{ticketCode:item.ticketCode,workType:item.workType,calibrationResult:v.calibrationResult??null});return res.json({item:updated});}));

router.get("/audit", requireRole("owner", "admin"), asyncRoute(async (req, res) => {
  const items = await Audit.find({ organizationId: (req as AuthRequest).auth!.organizationId }).sort({ createdAt: -1 }).limit(100).lean();
  return res.json({ items });
}));
export default router;
