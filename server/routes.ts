import type { Express, Request, Response, NextFunction } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { generateQuoteFromPrompt, getSmartSuggestions, processChatMessage, processSalesNote, generateMeetingBrief, draftFollowUpMessage, extractCustomerFromImage } from "./ai";
import { randomBytes } from "crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { insertProductSchema, insertBankAccountSchema, insertCustomerSchema, insertCompanyProfileSchema, insertAppSettingsSchema } from "@shared/schema";
import { sendQuoteByEmail, testSmtpConnection, sendVerificationEmail } from "./email";
import { findSimilarCustomers } from "./lib/customerSimilarity";
import { generateQuotePdf } from "./pdf";
import {
  bootstrapRbacForExistingCompanies,
  seedRolesForCompany,
} from "./lib/permissions/seed";
import {
  applyFls,
  flattenedPolicyForUser,
  requirePermission,
  invalidatePolicyCache,
  isRecordInScope,
  stripFlsForWrite,
  getScope,
  resolveAccessibleUserIds,
  type ModuleKey,
  type ActionKey,
} from "./lib/permissions";

/**
 * The /api/quotes endpoint group serves both proforma (deals) and invoice
 * documents distinguished only by the row's `type` column. Permissions are
 * split across two RBAC modules ("deals", "invoices") and roles can have
 * different grants on each (e.g. Finance is read-only on deals but full
 * mutation on invoices). This middleware factory branches on the actual
 * document type — taken from `req.body.type` for create requests, or from
 * the persisted row for `:id` mutations — so the right module's grant is
 * checked per request.
 */
function moduleForType(t: string | null | undefined): ModuleKey {
  return t === "invoice" ? "invoices" : "deals";
}

function requireDealOrInvoice(action: ActionKey) {
  return async (req: any, res: any, next: any) => {
    const user = req.currentUser;
    if (!user) return res.status(401).json({ error: "Not authenticated" });

    let docType: string | undefined;
    // For :id routes, the authorization module MUST come from the persisted
    // row — never from req.body.type — otherwise a caller could spoof
    // {"type":"invoice"} on a proforma row to be authorized against the
    // wrong module (e.g. Finance bypassing the deals module).
    if (req.params?.id !== undefined) {
      const id = parseInt(req.params.id, 10);
      if (Number.isNaN(id)) {
        return res.status(400).json({ error: "Invalid id" });
      }
      const cid: number = user.companyId ?? 1;
      const existing = await storage.getQuote(id, cid);
      if (!existing) {
        // Default to the most-restrictive ("deals") module when the row is
        // absent so a missing row still triggers a permission check; the
        // handler will then return 404 if the caller passes the gate.
        docType = "proforma";
      } else {
        docType = existing.type ?? undefined;
      }
    } else {
      // For create endpoints (no :id), trust the body.type — there is no
      // persisted row yet.
      docType = req.body?.type;
    }
    const module = moduleForType(docType);

    const scope = await getScope(user, module, action);
    if (!scope) {
      return res.status(403).json({ error: "Insufficient permissions", module, action });
    }
    const accessibleUserIds = await resolveAccessibleUserIds(user, module, action);
    req.scope = { module, action, scope, accessibleUserIds };
    (req as any).docType = module;
    next();
  };
}

/**
 * Resolve per-type view scopes for a user so list/aggregate endpoints that
 * return a mixed bag of deal+invoice rows can filter each row against the
 * correct module's grant. Returns "deny" when the caller has no view grant
 * on that module (those rows must be filtered out entirely).
 */
async function viewAccessByType(user: any): Promise<{
  deals: number[] | null | "deny";
  invoices: number[] | null | "deny";
}> {
  const [dealsScope, invScope] = await Promise.all([
    getScope(user, "deals", "view"),
    getScope(user, "invoices", "view"),
  ]);
  const deals = dealsScope
    ? await resolveAccessibleUserIds(user, "deals", "view")
    : "deny";
  const invoices = invScope
    ? await resolveAccessibleUserIds(user, "invoices", "view")
    : "deny";
  return { deals, invoices };
}

function quoteRowAllowed(
  q: { type: string | null | undefined; createdBy: number | null | undefined },
  access: { deals: number[] | null | "deny"; invoices: number[] | null | "deny" },
): boolean {
  const a = q.type === "invoice" ? access.invoices : access.deals;
  if (a === "deny") return false;
  if (a === null) return true;
  if (!a.length) return false;
  return q.createdBy != null && a.includes(q.createdBy);
}

const quoteItemSchema = z.object({
  description: z.string().min(1),
  quantity: z.number().min(0.001),
  unitPrice: z.number().min(0),
  unit: z.string().optional(),
  optional: z.boolean().optional(),
  selected: z.boolean().optional(),
  productId: z.number().optional(),
  hsCode: z.string().optional(),
  width: z.number().optional(),
  height: z.number().optional(),
  depth: z.number().optional(),
  dimensionUnit: z.string().optional(),
  netWeight: z.number().optional(),
  grossWeight: z.number().optional(),
  weightUnit: z.string().optional(),
  originCountry: z.string().optional(),
  discount: z.number().optional(),
  discountType: z.string().optional(),
  taxRate: z.number().optional(),
  taxLabel: z.string().optional(),
});

const addressSchema = z.object({
  name: z.string().optional(),
  contactPerson: z.string().optional(),
  address: z.string().optional(),
  city: z.string().optional(),
  country: z.string().optional(),
  postalCode: z.string().optional(),
  phone: z.string().optional(),
  email: z.string().optional(),
}).optional().nullable();

const createQuoteBody = z.object({
  clientName: z.string().min(1),
  clientEmail: z.string().email().nullable().optional(),
  clientPhone: z.string().nullable().optional(),
  customerId: z.number().nullable().optional(),
  billTo: addressSchema,
  shipTo: addressSchema,
  items: z.array(quoteItemSchema).min(1),
  discount: z.number().min(0).optional().default(0),
  discountType: z.enum(["percent", "fixed"]).optional().default("percent"),
  currency: z.enum(["TRY", "USD", "EUR", "GBP"]).optional().default("TRY"),
  type: z.enum(["proforma", "invoice"]).optional().default("proforma"),
  notes: z.string().nullable().optional(),
  status: z.enum(["draft", "sent"]).optional().default("draft"),
  bankAccountId: z.number().nullable().optional(),
  deliveryTerms: z.string().nullable().optional(),
  paymentTerms: z.string().nullable().optional(),
  deliveryDate: z.string().nullable().optional(),
  docNumber: z.string().max(16).nullable().optional(),
  subtotal: z.number().optional(),
  taxTotal: z.number().optional(),
  total: z.number().optional(),
});

function generatePublicId(): string {
  return randomBytes(6).toString("hex");
}

async function generateDocNumber(type: string, companyId: number): Promise<string> {
  const today = new Date();
  const dateStr = today.toISOString().slice(0, 10).replace(/-/g, "");
  const shortType = type === "invoice" ? "INV" : "PRF";
  const prefix = type === "invoice" ? "I" : "PI";
  const seq = await storage.getNextDocumentSequence(`${companyId}:${shortType}`, dateStr);
  return `${prefix}${dateStr}${String(seq).padStart(3, "0")}`;
}

function calculateQuoteTotals(items: any[], globalDiscount = 0, globalDiscountType = "percent") {
  let subtotal = 0;
  let taxTotal = 0;

  for (const item of items) {
    if (item.optional && !item.selected) continue;
    const lineGross = item.quantity * item.unitPrice;
    let itemDiscount = 0;
    if (item.discount) {
      itemDiscount = item.discountType === "fixed" ? item.discount : lineGross * (item.discount / 100);
    }
    const lineNet = lineGross - itemDiscount;
    subtotal += lineNet;
    if (item.taxRate) {
      taxTotal += lineNet * (item.taxRate / 100);
    }
  }

  let globalDiscountAmount = 0;
  if (globalDiscount > 0) {
    globalDiscountAmount = globalDiscountType === "percent" ? subtotal * (globalDiscount / 100) : globalDiscount;
  }

  const total = subtotal - globalDiscountAmount + taxTotal;
  return { subtotal, taxTotal, total, globalDiscountAmount };
}

type CreateQuoteInput = z.infer<typeof createQuoteBody>;

async function checkQuoteCustomerDuplicates(
  input: CreateQuoteInput,
  companyId: number,
  force: boolean
): Promise<{ error: string; duplicateCandidates: any[] } | null> {
  if (force) return null;
  if (input.customerId) return null;
  const name = (input.clientName || "").trim();
  if (!name) return null;
  const existing = await storage.getAllCustomers(companyId);
  const matches = findSimilarCustomers(name, existing, { limit: 5 });
  if (matches.length === 0) return null;
  return {
    error: "Possible duplicate customer for this document",
    duplicateCandidates: matches.map(m => ({
      id: m.customer.id,
      name: m.customer.name,
      email: m.customer.email,
      phone: m.customer.phone,
      city: m.customer.city,
      type: m.customer.type,
      matchScore: Number(m.score.toFixed(3)),
      matchReason: m.reason,
    })),
  };
}

async function createQuoteFromInput(
  input: CreateQuoteInput,
  actor: { id: number; name: string | null; companyId: number },
  opts: { auditLabelSuffix?: string } = {}
) {
  const cid = actor.companyId;
  const {
    clientName, clientEmail, clientPhone, customerId, billTo, shipTo, items,
    discount, discountType, currency, type, notes, status, bankAccountId,
    deliveryTerms, paymentTerms, deliveryDate, docNumber: reqDocNumber,
  } = input;

  const { subtotal, taxTotal, total } = calculateQuoteTotals(items, discount, discountType);

  let resolvedBankId = bankAccountId;
  if (bankAccountId === undefined) {
    const defaultBank = await storage.getDefaultBankAccount(cid);
    if (defaultBank) resolvedBankId = defaultBank.id;
  }

  const resolvedType = type || "proforma";
  const autoDocNumber = reqDocNumber || await generateDocNumber(resolvedType, cid);

  const quote = await storage.createQuote({
    publicId: generatePublicId(),
    type: resolvedType,
    docNumber: autoDocNumber,
    clientName,
    clientEmail: clientEmail || null,
    clientPhone: clientPhone || null,
    customerId: customerId || null,
    billTo: billTo || null,
    shipTo: shipTo || null,
    items,
    subtotal: subtotal.toFixed(2),
    taxTotal: taxTotal.toFixed(2),
    discount: (discount || 0).toString(),
    discountType: discountType || "percent",
    total: total.toFixed(2),
    currency: currency || "TRY",
    status: status || "draft",
    notes: notes || null,
    bankAccountId: resolvedBankId || null,
    deliveryTerms: deliveryTerms || null,
    paymentTerms: paymentTerms || null,
    deliveryDate: deliveryDate || null,
    companyId: cid,
    createdBy: actor.id,
  });

  const labelSuffix = opts.auditLabelSuffix ? ` ${opts.auditLabelSuffix}` : "";
  await storage.createAuditLog(
    actor.id ?? null,
    actor.name ?? null,
    "created",
    resolvedType,
    quote.id,
    `${autoDocNumber} — ${clientName}${labelSuffix}`
  );

  if (resolvedType === "invoice" && quote.customerId) {
    await storage.createTransactionIdempotent({
      companyId: cid,
      customerId: quote.customerId,
      date: new Date(),
      type: "INVOICE_ISSUED",
      amount: String(quote.total),
      currency: quote.currency ?? "TRY",
      documentId: quote.id,
      bankAccountId: quote.bankAccountId ?? null,
      notes: `Invoice ${autoDocNumber} issued`,
    });
  }

  try {
    const allStages = await storage.getAllPipelineStages(cid);
    const proposalStage = allStages.find(s => s.name.toLowerCase().includes("proposal prepared"));
    if (proposalStage) {
      await storage.createPipelineDeal({
        title: `${autoDocNumber} — ${clientName}`,
        stageId: proposalStage.id,
        customerId: customerId || null,
        contactName: clientName,
        value: total.toString(),
        currency: currency || "TRY",
        status: "open",
        sortOrder: 0,
        companyId: cid,
      });
    }
  } catch (_pipelineErr) {
    // Non-critical: don't fail quote creation if pipeline deal creation fails
  }

  return quote;
}

function parseTemplateVars(text: string, vars: Record<string, string>): string {
  let result = text;
  for (const [key, value] of Object.entries(vars)) {
    result = result.replaceAll(`[${key}]`, value);
  }
  return result;
}

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {

  // Seed default email templates for company 1 on startup
  await storage.seedEmailTemplates(1);

  // Seed RBAC catalog + per-company roles, then migrate any legacy role values.
  try {
    await bootstrapRbacForExistingCompanies();
  } catch (e) {
    console.error("[rbac] bootstrap failed", e);
  }

  // ── Auth helpers ──────────────────────────────────────────────────────────

  const VALID_ROLES = ["super_admin", "sales_manager", "sales_representative", "finance"];

  async function requireAuth(req: any, res: any, next: any) {
    if (!req.session.userId) return res.status(401).json({ error: "Not authenticated" });
    if (!req.currentUser) {
      const user = await storage.getUserById(req.session.userId);
      if (!user) return res.status(401).json({ error: "User not found" });
      req.currentUser = user;
    }
    next();
  }

  async function requireRole(roles: string[], req: any, res: any, next: any) {
    await requireAuth(req, res, async () => {
      const userRole = req.currentUser.role ?? "viewer";
      if (!roles.includes(userRole)) return res.status(403).json({ error: "Insufficient permissions" });
      next();
    });
  }

  // ── Auth routes ───────────────────────────────────────────────────────────

  app.post("/api/auth/register", async (req, res) => {
    try {
      const { email, password, name, inviteToken } = req.body;
      if (!email || !password || !name) {
        return res.status(400).json({ error: "Email, password, and name are required" });
      }
      const existing = await storage.getUserByEmail(email.toLowerCase());
      if (existing) {
        return res.status(409).json({ error: "An account with this email already exists" });
      }

      const userCount = await storage.countUsers();
      let role = "super_admin";
      let companyId: number;
      let autoVerify = false;
      let isNewCompany = false;

      if (userCount === 0) {
        // Very first user — create default company, auto-verify
        const company = await storage.createCompany({ name: "My Company" });
        companyId = company.id;
        autoVerify = true;
        isNewCompany = true;
      } else if (inviteToken) {
        // Invited user — join existing company (no new company created)
        const invite = await storage.getInviteToken(inviteToken);
        if (!invite || invite.used || invite.expiresAt < new Date() || invite.email !== email.toLowerCase()) {
          return res.status(400).json({ error: "Invalid or expired invite link" });
        }
        role = invite.role;
        companyId = invite.companyId!;
        await storage.markInviteTokenUsed(inviteToken);
        autoVerify = true;
        isNewCompany = false;
      } else {
        // Self-registered — create new company, require email verification
        const company = await storage.createCompany({ name: "My Company" });
        companyId = company.id;
        autoVerify = false;
        isNewCompany = true;
      }

      const hashedPassword = await bcrypt.hash(password, 10);

      let verificationToken: string | null = null;
      let verifiedAt: Date | null = null;

      if (autoVerify) {
        verifiedAt = new Date();
      } else {
        verificationToken = randomBytes(32).toString("hex");
      }

      const user = await storage.createUser({
        email: email.toLowerCase(),
        password: hashedPassword,
        name,
        role,
        companyId,
        verificationToken,
        verifiedAt,
      });

      // Seed defaults only for newly created companies
      if (isNewCompany) {
        await storage.seedEmailTemplates(companyId);
        await storage.seedCompanyDefaults(companyId);
        await seedRolesForCompany(companyId);
      }

      if (autoVerify) {
        req.session.userId = user.id;
        return res.status(201).json({ id: user.id, email: user.email, name: user.name, role: user.role });
      }

      // Try to send verification email via system SMTP
      const baseUrl = `${req.protocol}://${req.get("host")}`;
      const verifyUrl = `${baseUrl}/verify-email/${verificationToken}`;

      const hasSystemSmtp = !!(process.env.SYSTEM_SMTP_HOST && process.env.SYSTEM_SMTP_USER && process.env.SYSTEM_SMTP_PASS);

      if (!hasSystemSmtp) {
        // No system SMTP configured — auto-verify
        await storage.setUserVerified(user.id);
        req.session.userId = user.id;
        return res.status(201).json({ id: user.id, email: user.email, name: user.name, role: user.role });
      }

      try {
        await sendVerificationEmail(email.toLowerCase(), verifyUrl);
      } catch (emailErr) {
        console.error("[register] Failed to send verification email:", emailErr);
        // Auto-verify on email failure so registration isn't stuck
        await storage.setUserVerified(user.id);
        req.session.userId = user.id;
        return res.status(201).json({ id: user.id, email: user.email, name: user.name, role: user.role });
      }

      res.status(201).json({ requiresVerification: true, email: user.email });
    } catch (error) {
      console.error("Register error:", error);
      res.status(500).json({ error: "Registration failed" });
    }
  });

  app.post("/api/auth/login", async (req, res) => {
    try {
      const { email, password } = req.body;
      if (!email || !password) {
        return res.status(400).json({ error: "Email and password are required" });
      }
      const user = await storage.getUserByEmail(email.toLowerCase());
      if (!user) {
        return res.status(401).json({ error: "Invalid email or password" });
      }
      const valid = await bcrypt.compare(password, user.password);
      if (!valid) {
        return res.status(401).json({ error: "Invalid email or password" });
      }
      if (!user.verifiedAt) {
        return res.status(403).json({ error: "Please verify your email before logging in.", requiresVerification: true });
      }
      req.session.userId = user.id;
      res.json({ id: user.id, email: user.email, name: user.name, role: user.role });
    } catch (error) {
      console.error("Login error:", error);
      res.status(500).json({ error: "Login failed" });
    }
  });

  app.get("/api/auth/verify-email/:token", async (req, res) => {
    try {
      const { token } = req.params;
      const user = await storage.getUserByVerificationToken(token);
      if (!user) {
        return res.status(400).json({ error: "Invalid or expired verification link" });
      }
      await storage.setUserVerified(user.id);
      res.json({ ok: true, email: user.email });
    } catch (err) {
      console.error("Verify email error:", err);
      res.status(500).json({ error: "Verification failed" });
    }
  });

  app.post("/api/auth/logout", (req, res) => {
    req.session.destroy(() => {
      res.json({ ok: true });
    });
  });

  app.get("/api/auth/me", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: "Not authenticated" });
    }
    const user = await storage.getUserById(req.session.userId);
    if (!user) {
      return res.status(401).json({ error: "User not found" });
    }
    res.json({ id: user.id, email: user.email, name: user.name, role: user.role ?? "sales_representative" });
  });

  // RBAC: flattened permission matrix for the current user (drives the FE useCan hook).
  app.get("/api/auth/permissions", async (req, res) => {
    if (!req.session.userId) return res.status(401).json({ error: "Not authenticated" });
    const user = await storage.getUserById(req.session.userId);
    if (!user) return res.status(401).json({ error: "User not found" });
    const policy = await flattenedPolicyForUser(user);
    if (!policy) return res.status(403).json({ error: "No role assigned" });
    res.json(policy);
  });

  // Demo-only: previews the flattened policy for any role within the caller's
  // company so the /demo/rbac page can render side-by-side comparisons.
  // Restricted to super_admin to prevent any role-impersonation surface for
  // regular users — even though the endpoint is read-only/synthetic.
  app.get("/api/demo/role-policy", (req, res, next) => requireRole(["super_admin"], req, res, next), async (req, res) => {
    const me = (req as any).currentUser;
    if (!me?.companyId) return res.status(401).json({ error: "User not found" });
    const roleKey = String(req.query.role ?? "");
    const fakeUser = { ...me, role: roleKey } as typeof me;
    const policy = await flattenedPolicyForUser(fakeUser);
    if (!policy) return res.status(404).json({ error: "Role not found in this company" });
    res.json(policy);
  });

  // Demo-only: returns a synthetic deal payload with cost fields, then runs the
  // FLS pipeline as if the requested role had asked for it. Useful to inspect
  // the wire format from each role's perspective. Super_admin only.
  app.get("/api/demo/sample-deal", (req, res, next) => requireRole(["super_admin"], req, res, next), async (req, res) => {
    const me = (req as any).currentUser;
    if (!me?.companyId) return res.status(401).json({ error: "User not found" });
    const roleKey = String(req.query.role ?? me.role);
    const fakeUser = { ...me, role: roleKey } as typeof me;
    const sample = {
      id: 9999,
      docNumber: "DEMO-0001",
      clientName: "Acme Industries",
      total: "12500.00",
      unitCost: 6200,
      landingCost: 7400,
      grossMargin: 5100,
      profit: 3900,
      items: [
        { description: "Widget A", quantity: 10, unitPrice: 800, unitCost: 420 },
        { description: "Widget B", quantity: 5, unitPrice: 900, unitCost: 510 },
      ],
    };
    await applyFls(fakeUser, "deals", sample);
    res.json(sample);
  });

  app.get("/api/auth/invite/:token", async (req, res) => {
    const invite = await storage.getInviteToken(req.params.token);
    if (!invite || invite.used || invite.expiresAt < new Date()) {
      return res.status(404).json({ error: "Invite link is invalid or has expired" });
    }
    res.json({ email: invite.email, role: invite.role });
  });

  // ── Admin routes (owner only) ─────────────────────────────────────────────

  app.get("/api/admin/users", (req, res, next) => requireRole(["super_admin"], req, res, next), async (req, res) => {
    const cid: number = (req as any).currentUser.companyId ?? 1;
    const allUsers = await storage.getAllUsers(cid);
    res.json(allUsers.map(u => ({ id: u.id, email: u.email, name: u.name, role: u.role ?? "viewer", createdAt: u.createdAt })));
  });

  app.patch("/api/admin/users/:id/role", (req, res, next) => requireRole(["super_admin"], req, res, next), async (req, res) => {
    const id = parseInt(req.params.id);
    const { role } = req.body;
    if (!VALID_ROLES.includes(role)) return res.status(400).json({ error: "Invalid role" });
    const currentUser = (req as any).currentUser;
    if (id === currentUser.id) return res.status(400).json({ error: "Cannot change your own role" });
    const updated = await storage.updateUserRole(id, role);
    if (!updated) return res.status(404).json({ error: "User not found" });
    invalidatePolicyCache();
    await storage.createAuditLog(currentUser.id, currentUser.name, "role_changed", "user", id, updated.email);
    res.json({ id: updated.id, email: updated.email, name: updated.name, role: updated.role });
  });

  app.delete("/api/admin/users/:id", (req, res, next) => requireRole(["super_admin"], req, res, next), async (req, res) => {
    const id = parseInt(req.params.id);
    const currentUser = (req as any).currentUser;
    if (id === currentUser.id) return res.status(400).json({ error: "Cannot remove yourself" });
    const target = await storage.getUserById(id);
    if (!target) return res.status(404).json({ error: "User not found" });
    await storage.deleteUser(id);
    await storage.createAuditLog(currentUser.id, currentUser.name, "user_removed", "user", id, target.email);
    res.json({ ok: true });
  });

  app.post("/api/admin/invites", (req, res, next) => requireRole(["super_admin"], req, res, next), async (req, res) => {
    const { email, role } = req.body;
    if (!email) return res.status(400).json({ error: "Email is required" });
    if (!VALID_ROLES.includes(role)) return res.status(400).json({ error: "Invalid role" });
    const currentUser = (req as any).currentUser;
    const cid: number = currentUser.companyId ?? 1;
    const invite = await storage.createInviteToken(cid, email, role, currentUser.id);
    await storage.createAuditLog(currentUser.id, currentUser.name, "invite_sent", "user", null, email);
    res.json({ token: invite.token, email: invite.email, role: invite.role, expiresAt: invite.expiresAt });
  });

  app.get("/api/admin/invites", (req, res, next) => requireRole(["super_admin"], req, res, next), async (req, res) => {
    const cid: number = (req as any).currentUser.companyId ?? 1;
    const invites = await storage.getActiveInvites(cid);
    res.json(invites);
  });

  app.get("/api/admin/audit-logs", (req, res, next) => requireRole(["super_admin"], req, res, next), async (req, res) => {
    const logs = await storage.getAuditLogs(200);
    res.json(logs);
  });

  app.patch("/api/auth/me", async (req, res) => {
    if (!req.session.userId) {
      return res.status(401).json({ error: "Not authenticated" });
    }
    try {
      const user = await storage.getUserById(req.session.userId);
      if (!user) return res.status(401).json({ error: "User not found" });

      const { name, email, currentPassword, newPassword } = req.body;
      const updates: Partial<{ name: string; email: string; password: string }> = {};

      if (name && typeof name === "string") updates.name = name.trim();
      if (email && typeof email === "string") {
        const lower = email.toLowerCase().trim();
        if (lower !== user.email) {
          const existing = await storage.getUserByEmail(lower);
          if (existing) return res.status(400).json({ error: "Email already in use" });
          updates.email = lower;
        }
      }
      if (newPassword && typeof newPassword === "string") {
        if (!currentPassword) return res.status(400).json({ error: "Current password is required" });
        const valid = await bcrypt.compare(currentPassword, user.password);
        if (!valid) return res.status(400).json({ error: "Current password is incorrect" });
        if (newPassword.length < 6) return res.status(400).json({ error: "New password must be at least 6 characters" });
        updates.password = await bcrypt.hash(newPassword, 10);
      }

      if (Object.keys(updates).length === 0) {
        return res.json({ id: user.id, email: user.email, name: user.name });
      }

      const updated = await storage.updateUser(req.session.userId, updates);
      res.json({ id: updated.id, email: updated.email, name: updated.name });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.post("/api/auth/forgot-password", async (req, res) => {
    try {
      await storage.deleteExpiredPasswordResetTokens();
      const { email } = req.body;
      if (!email) return res.status(400).json({ error: "Email is required" });
      const user = await storage.getUserByEmail(email.toLowerCase());
      if (!user) {
        return res.status(404).json({ error: "No account found with this email address" });
      }
      const token = randomBytes(3).toString("hex").toUpperCase();
      const expiresAt = new Date(Date.now() + 60 * 60 * 1000);
      await storage.createPasswordResetToken(user.id, token, expiresAt);
      res.json({ token, message: "Reset code generated. Use this code to set your new password." });
    } catch (error) {
      console.error("Forgot password error:", error);
      res.status(500).json({ error: "Failed to generate reset code" });
    }
  });

  app.post("/api/auth/reset-password", async (req, res) => {
    try {
      const { token, newPassword } = req.body;
      if (!token || !newPassword) return res.status(400).json({ error: "Token and new password are required" });
      if (newPassword.length < 6) return res.status(400).json({ error: "Password must be at least 6 characters" });
      const record = await storage.getPasswordResetToken(token.toUpperCase());
      if (!record) return res.status(400).json({ error: "Invalid reset code" });
      if (record.used) return res.status(400).json({ error: "This reset code has already been used" });
      if (new Date() > record.expiresAt) return res.status(400).json({ error: "Reset code has expired. Please request a new one." });
      const hashedPassword = await bcrypt.hash(newPassword, 10);
      await storage.updateUser(record.userId, { password: hashedPassword });
      await storage.markPasswordResetTokenUsed(token.toUpperCase());
      res.json({ message: "Password reset successfully. You can now sign in." });
    } catch (error) {
      console.error("Reset password error:", error);
      res.status(500).json({ error: "Failed to reset password" });
    }
  });

  // Protect all /api routes (except public paths) — attach currentUser
  app.use("/api", async (req, res, next) => {
    if (
      req.path.startsWith("/auth/") ||
      req.path.startsWith("/quotes/public/") ||
      req.path.startsWith("/estimates/public/")
    ) {
      return next();
    }
    await requireAuth(req, res, next);
  });

  // ── App Settings ──────────────────────────────────────────────────────────

  app.get("/api/settings", async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const settings = await storage.getAppSettings(cid);
      res.json(settings || {
        taxTypes: ["KDV %1", "KDV %10", "KDV %18", "KDV %20", "Stopaj %10", "Stopaj %20", "Tax Free"],
        defaultCurrency: "TRY",
        productTags: [],
        customerTags: [],
        autoRefreshRates: false,
        autoRefreshRatesInterval: 24,
      });

      // Background auto-refresh: if enabled and rates are stale, re-fetch silently
      if (settings?.autoRefreshRates) {
        const clampedInterval = Math.min(720, Math.max(1, settings.autoRefreshRatesInterval ?? 24));
        const intervalMs = clampedInterval * 60 * 60 * 1000;
        const lastUpdated = settings.exchangeRatesUpdatedAt ? new Date(settings.exchangeRatesUpdatedAt).getTime() : 0;
        const isStale = Date.now() - lastUpdated > intervalMs;
        if (isStale) {
          (async () => {
            try {
              const baseCurrency = settings.defaultCurrency || "TRY";
              const supported = ["USD", "EUR", "GBP", "AED", "SAR", "CHF", "JPY"].filter(c => c !== baseCurrency);
              const apiUrl = `https://open.er-api.com/v6/latest/${baseCurrency}`;
              const apiRes = await fetch(apiUrl);
              if (!apiRes.ok) return;
              const data = await apiRes.json() as { result: string; rates: Record<string, number> };
              if (data.result !== "success" || !data.rates) return;
              const rates: Record<string, number> = { ...settings.exchangeRates };
              for (const cur of supported) {
                const raw = data.rates[cur];
                if (raw && raw > 0) rates[cur] = Math.round((1 / raw) * 10000) / 10000;
              }
              await storage.upsertAppSettings(cid, {
                taxTypes: settings.taxTypes,
                defaultCurrency: settings.defaultCurrency,
                customerTags: settings.customerTags,
                productTags: settings.productTags,
                priceDecimals: settings.priceDecimals,
                exchangeRates: rates,
                autoRefreshRates: settings.autoRefreshRates,
                autoRefreshRatesInterval: settings.autoRefreshRatesInterval,
              }, new Date());
              console.log(`[auto-refresh] Exchange rates updated for company ${cid}`);
            } catch (err) {
              console.error("[auto-refresh] Failed to update exchange rates:", err);
            }
          })();
        }
      }
    } catch (error) {
      console.error("Error fetching settings:", error);
      res.status(500).json({ error: "Failed to fetch settings" });
    }
  });

  app.post("/api/settings", async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const parsed = insertAppSettingsSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid settings data", details: parsed.error.flatten() });
      }
      let exchangeRatesUpdatedAt: Date | undefined;
      if (req.body.exchangeRatesUpdatedAt) {
        const d = new Date(req.body.exchangeRatesUpdatedAt);
        if (!isNaN(d.getTime())) exchangeRatesUpdatedAt = d;
      }
      const sanitizedData = {
        ...parsed.data,
        autoRefreshRatesInterval: parsed.data.autoRefreshRatesInterval !== undefined
          ? Math.min(720, Math.max(1, parsed.data.autoRefreshRatesInterval))
          : undefined,
      };
      const settings = await storage.upsertAppSettings(cid, sanitizedData, exchangeRatesUpdatedAt);
      res.json(settings);
    } catch (error) {
      console.error("Error saving settings:", error);
      res.status(500).json({ error: "Failed to save settings" });
    }
  });

  app.post("/api/settings/seed-defaults", async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      await storage.seedCompanyDefaults(cid);
      res.json({ success: true });
    } catch (error) {
      console.error("Error seeding defaults:", error);
      res.status(500).json({ error: "Failed to seed defaults" });
    }
  });

  app.post("/api/settings/seed-email-templates", async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      await storage.seedEmailTemplates(cid);
      res.json({ success: true });
    } catch (error) {
      console.error("Error seeding email templates:", error);
      res.status(500).json({ error: "Failed to seed email templates" });
    }
  });

  // ── Exchange Rate Auto-fetch ──────────────────────────────────────────────

  app.get("/api/settings/exchange-rates/fetch", async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const settings = await storage.getAppSettings(cid);
      const baseCurrency = settings?.defaultCurrency || "TRY";
      const supported = ["USD", "EUR", "GBP", "AED", "SAR", "CHF", "JPY"].filter(c => c !== baseCurrency);

      const apiUrl = `https://open.er-api.com/v6/latest/${baseCurrency}`;
      const response = await fetch(apiUrl);
      if (!response.ok) {
        return res.status(502).json({ error: "Failed to fetch rates from exchange API" });
      }
      const data = await response.json() as { result: string; rates: Record<string, number> };
      if (data.result !== "success" || !data.rates) {
        return res.status(502).json({ error: "Invalid response from exchange API" });
      }

      // Rates from open.er-api: 1 baseCurrency = data.rates[X] foreign
      // We need: 1 foreign = ? baseCurrency  → invert each rate
      const rates: Record<string, number> = {};
      for (const cur of supported) {
        const raw = data.rates[cur];
        if (raw && raw > 0) {
          rates[cur] = Math.round((1 / raw) * 10000) / 10000;
        }
      }
      res.json({ rates, fetchedAt: new Date().toISOString(), base: baseCurrency });
    } catch (error) {
      console.error("Error fetching exchange rates:", error);
      res.status(500).json({ error: "Failed to fetch exchange rates" });
    }
  });

  // ── Company Profile ───────────────────────────────────────────────────────

  app.get("/api/profile", async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const profile = await storage.getCompanyProfile(cid);
      res.json(profile || null);
    } catch (error) {
      console.error("Error fetching profile:", error);
      res.status(500).json({ error: "Failed to fetch profile" });
    }
  });

  app.post("/api/profile", async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const parsed = insertCompanyProfileSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid profile data", details: parsed.error.flatten() });
      }
      const profile = await storage.upsertCompanyProfile(cid, parsed.data);
      res.json(profile);
    } catch (error) {
      console.error("Error saving profile:", error);
      res.status(500).json({ error: "Failed to save profile" });
    }
  });

  // ── Customers ─────────────────────────────────────────────────────────────

  app.get("/api/customers", requirePermission("customers", "view"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const accessibleUserIds = (req as any).scope?.accessibleUserIds;
      const all = await storage.getAllCustomers(cid, accessibleUserIds);
      res.json(all);
    } catch (error) {
      console.error("Error fetching customers:", error);
      res.status(500).json({ error: "Failed to fetch customers" });
    }
  });

  app.get("/api/customers/search", requirePermission("customers", "view"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const q = (req.query.q as string) || "";
      const accessibleUserIds = (req as any).scope?.accessibleUserIds;
      const results = await storage.searchCustomers(q, cid, accessibleUserIds);
      res.json(results);
    } catch (error) {
      console.error("Error searching customers:", error);
      res.status(500).json({ error: "Failed to search customers" });
    }
  });

  app.get("/api/customers/document-counts", requirePermission("customers", "view"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const accessibleUserIds = (req as any).scope?.accessibleUserIds;
      const counts = await storage.getCustomerDocumentCounts(cid);
      // Filter counts down to customers visible in the caller's scope.
      // (No FK column on aggregate rows — restrict via the scoped customer list.)
      if (accessibleUserIds === null || accessibleUserIds === undefined) {
        return res.json(counts);
      }
      const accessibleCustomers = await storage.getAllCustomers(cid, accessibleUserIds);
      const allowed = new Set(accessibleCustomers.map(c => c.id));
      res.json(counts.filter(row => allowed.has(row.customerId)));
    } catch (error) {
      console.error("Error getting customer document counts:", error);
      res.status(500).json({ error: "Failed to get document counts" });
    }
  });

  app.get("/api/customers/similar", requirePermission("customers", "view"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const name = (req.query.name as string) || "";
      const excludeIdRaw = req.query.excludeId as string | undefined;
      const excludeId = excludeIdRaw ? parseInt(excludeIdRaw) : null;
      if (!name.trim()) return res.json([]);
      const accessibleUserIds = (req as any).scope?.accessibleUserIds;
      const all = await storage.getAllCustomers(cid, accessibleUserIds);
      const pool = excludeId ? all.filter(c => c.id !== excludeId) : all;
      const matches = findSimilarCustomers(name, pool, { limit: 5 });
      res.json(matches.map(m => ({
        id: m.customer.id,
        name: m.customer.name,
        email: m.customer.email,
        phone: m.customer.phone,
        city: m.customer.city,
        type: m.customer.type,
        matchScore: Number(m.score.toFixed(3)),
        matchReason: m.reason,
      })));
    } catch (error) {
      console.error("Error finding similar customers:", error);
      res.status(500).json({ error: "Failed to find similar customers" });
    }
  });

  app.post("/api/customers", requirePermission("customers", "create"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const uid: number = (req as any).currentUser?.id;
      const parsed = insertCustomerSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid customer data", details: parsed.error.flatten() });
      }
      const force = req.body?.force === true;
      if (!force && parsed.data.name) {
        // Duplicate check spans the company, not just the caller's scope —
        // a sales rep is still warned about another rep's existing customer.
        const existing = await storage.getAllCustomers(cid);
        const matches = findSimilarCustomers(parsed.data.name, existing, { limit: 5 });
        if (matches.length > 0) {
          return res.status(409).json({
            error: "Possible duplicate customer",
            duplicateCandidates: matches.map(m => ({
              id: m.customer.id,
              name: m.customer.name,
              email: m.customer.email,
              phone: m.customer.phone,
              city: m.customer.city,
              type: m.customer.type,
              matchScore: Number(m.score.toFixed(3)),
              matchReason: m.reason,
            })),
          });
        }
      }
      const customer = await storage.createCustomer({ ...parsed.data, companyId: cid, createdBy: uid });
      res.status(201).json(customer);
    } catch (error) {
      console.error("Error creating customer:", error);
      res.status(500).json({ error: "Failed to create customer" });
    }
  });

  app.get("/api/customers/:id", requirePermission("customers", "view"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const id = parseInt(req.params.id);
      const customer = await storage.getCustomer(id, cid);
      if (!customer) return res.status(404).json({ error: "Customer not found" });
      if (!isRecordInScope((req as any).scope?.accessibleUserIds, customer.createdBy)) {
        return res.status(404).json({ error: "Customer not found" });
      }
      res.json(customer);
    } catch (error) {
      console.error("Error fetching customer:", error);
      res.status(500).json({ error: "Failed to fetch customer" });
    }
  });

  app.patch("/api/customers/:id", requirePermission("customers", "edit"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const id = parseInt(req.params.id);
      const parsed = insertCustomerSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid customer data", details: parsed.error.flatten() });
      }
      const existing = await storage.getCustomer(id, cid);
      if (!existing) return res.status(404).json({ error: "Customer not found" });
      if (!isRecordInScope((req as any).scope?.accessibleUserIds, existing.createdBy)) {
        return res.status(404).json({ error: "Customer not found" });
      }
      const customer = await storage.updateCustomer(id, cid, parsed.data);
      if (!customer) return res.status(404).json({ error: "Customer not found" });
      res.json(customer);
    } catch (error) {
      console.error("Error updating customer:", error);
      res.status(500).json({ error: "Failed to update customer" });
    }
  });

  app.delete("/api/customers/:id", requirePermission("customers", "delete"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const id = parseInt(req.params.id);
      const existing = await storage.getCustomer(id, cid);
      if (!existing) return res.status(204).send();
      if (!isRecordInScope((req as any).scope?.accessibleUserIds, existing.createdBy)) {
        return res.status(404).json({ error: "Customer not found" });
      }
      await storage.deleteCustomer(id, cid);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting customer:", error);
      res.status(500).json({ error: "Failed to delete customer" });
    }
  });

  // ── Contact Persons ───────────────────────────────────────────────────────

  app.get("/api/customers/:id/contacts", requirePermission("customers", "view"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const customerId = parseInt(req.params.id);
      // Verify the customer belongs to the caller's tenant AND scope before listing.
      const customer = await storage.getCustomer(customerId, cid);
      if (!customer) return res.status(404).json({ error: "Customer not found" });
      if (!isRecordInScope((req as any).scope?.accessibleUserIds, customer.createdBy)) {
        return res.status(404).json({ error: "Customer not found" });
      }
      const contacts = await storage.getContactPersonsByCustomer(customerId);
      res.json(contacts);
    } catch (error) {
      console.error("Error fetching contacts:", error);
      res.status(500).json({ error: "Failed to fetch contacts" });
    }
  });

  app.post("/api/customers/:id/contacts", requirePermission("customers", "edit"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const customerId = parseInt(req.params.id);
      const customer = await storage.getCustomer(customerId, cid);
      if (!customer) return res.status(404).json({ error: "Customer not found" });
      if (!isRecordInScope((req as any).scope?.accessibleUserIds, customer.createdBy)) {
        return res.status(404).json({ error: "Customer not found" });
      }
      const { name, title, email, phone } = req.body;
      if (!name || typeof name !== "string" || !name.trim()) {
        return res.status(400).json({ error: "Contact name is required" });
      }
      const contact = await storage.createContactPerson({ customerId, name: name.trim(), title: title || null, email: email || null, phone: phone || null });
      res.status(201).json(contact);
    } catch (error) {
      console.error("Error creating contact:", error);
      res.status(500).json({ error: "Failed to create contact" });
    }
  });

  app.patch("/api/customers/:id/contacts/:cid", requirePermission("customers", "edit"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const contactId = parseInt(req.params.cid);
      const { name, title, email, phone } = req.body;
      const updates: any = {};
      if (name !== undefined) updates.name = name;
      if (title !== undefined) updates.title = title;
      if (email !== undefined) updates.email = email;
      if (phone !== undefined) updates.phone = phone;
      const contact = await storage.updateContactPersonForCompany(contactId, cid, updates);
      if (!contact) return res.status(404).json({ error: "Contact not found" });
      res.json(contact);
    } catch (error) {
      console.error("Error updating contact:", error);
      res.status(500).json({ error: "Failed to update contact" });
    }
  });

  app.delete("/api/customers/:id/contacts/:cid", requirePermission("customers", "edit"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const contactId = parseInt(req.params.cid);
      const ok = await storage.deleteContactPersonForCompany(contactId, cid);
      if (!ok) return res.status(404).json({ error: "Contact not found" });
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting contact:", error);
      res.status(500).json({ error: "Failed to delete contact" });
    }
  });

  // ── Quotes ────────────────────────────────────────────────────────────────

  app.get("/api/quotes", async (req, res) => {
    try {
      const user = (req as any).currentUser;
      if (!user) return res.status(401).json({ error: "Not authenticated" });
      const cid: number = user.companyId ?? 1;
      const sortBy = req.query.sortBy as string | undefined;
      const order = req.query.order as string | undefined;
      const customerIdFilter = req.query.customerId ? Number(req.query.customerId) : undefined;

      // /api/quotes returns BOTH proforma (deals) and invoice rows.
      // Resolve per-type view scope and reject if the caller has neither.
      const access = await viewAccessByType(user);
      if (access.deals === "deny" && access.invoices === "deny") {
        return res.status(403).json({ error: "Insufficient permissions on deals and invoices" });
      }
      // Fetch without SQL-level scope pushdown (mixed-type filter is per-row),
      // then keep only rows the caller is allowed to see.
      let allQuotes = await storage.getAllQuotes(cid, sortBy, order);
      if (customerIdFilter) {
        allQuotes = allQuotes.filter((q: any) => q.customerId === customerIdFilter);
      }
      allQuotes = allQuotes.filter((q: any) => quoteRowAllowed(q, access));

      const paymentTotals = await storage.getDocumentPaymentTotals(cid);
      const quotesWithPayments = allQuotes.map((q: any) => ({
        ...q,
        amountPaid: paymentTotals.get(q.id) ?? 0,
      }));
      // Apply FLS per-row using each row's own module (deals vs invoices).
      for (const q of quotesWithPayments) {
        await applyFls(user, moduleForType(q.type), q);
      }
      res.json(quotesWithPayments);
    } catch (error) {
      console.error("Error fetching quotes:", error);
      res.status(500).json({ error: "Failed to fetch quotes" });
    }
  });

  app.post("/api/quotes", requireDealOrInvoice("create"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const parsed = createQuoteBody.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid quote data", details: parsed.error.flatten() });
      }
      const actor = req.session.userId ? await storage.getUserById(req.session.userId) : null;
      if (!actor) return res.status(401).json({ error: "Not authenticated" });

      const dup = await checkQuoteCustomerDuplicates(parsed.data, cid, req.body?.force === true);
      if (dup) return res.status(409).json(dup);

      const docModule: ModuleKey = (req as any).docType ?? moduleForType(parsed.data.type);
      // Strip cost/margin/profit from the input if the caller can't see them,
      // so a Sales Rep can't sneak values into the persisted record.
      await stripFlsForWrite(actor, docModule, parsed.data as any);

      const quote = await createQuoteFromInput(parsed.data, {
        id: actor.id,
        name: actor.name ?? null,
        companyId: cid,
      });

      await applyFls(actor, docModule, quote);
      res.status(201).json(quote);
    } catch (error) {
      console.error("Error creating quote:", error);
      res.status(500).json({ error: "Failed to create quote" });
    }
  });

  app.get("/api/quotes/:id", requireDealOrInvoice("view"), async (req, res) => {
    try {
      const user = (req as any).currentUser;
      const cid: number = user?.companyId ?? 1;
      const id = parseInt(req.params.id);
      const quote = await storage.getQuote(id, cid);
      if (!quote) return res.status(404).json({ error: "Quote not found" });

      // Scope filter: deny access if the quote's createdBy is outside accessible set.
      const accessible = (req as any).scope?.accessibleUserIds as number[] | null;
      if (Array.isArray(accessible)) {
        if (quote.createdBy == null || !accessible.includes(quote.createdBy)) {
          return res.status(403).json({ error: "Forbidden by scope" });
        }
      }
      const docModule: ModuleKey = (req as any).docType ?? moduleForType(quote.type);

      const views = await storage.getQuoteViews(id);
      let bankAccount = null;
      if (quote.bankAccountId) {
        bankAccount = await storage.getBankAccount(quote.bankAccountId, cid);
      }

      let customer = null;
      if (quote.customerId) {
        customer = await storage.getCustomer(quote.customerId, cid);
      } else if (quote.clientName) {
        const allCustomers = await storage.getAllCustomers(cid);
        customer = allCustomers.find(
          c => c.name.trim().toLowerCase() === quote.clientName!.trim().toLowerCase()
        ) || null;
      }

      const payload = { ...quote, views, bankAccount, customer: customer || null };
      await applyFls(user, docModule, payload);
      res.json(payload);
    } catch (error) {
      console.error("Error fetching quote:", error);
      res.status(500).json({ error: "Failed to fetch quote" });
    }
  });

  app.patch("/api/quotes/:id", requireDealOrInvoice("edit"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const id = parseInt(req.params.id);
      // Always fetch the existing row up-front so both the scope check and
      // the FLS module derivation use the persisted document type — never
      // a default that could mis-classify an invoice as a deal.
      const existingRow = await storage.getQuote(id, cid);
      if (!existingRow) return res.status(404).json({ error: "Quote not found" });
      const accessibleEdit = (req as any).scope?.accessibleUserIds as number[] | null;
      if (Array.isArray(accessibleEdit)) {
        if (existingRow.createdBy == null || !accessibleEdit.includes(existingRow.createdBy)) {
          return res.status(403).json({ error: "Forbidden by scope" });
        }
      }
      const { clientName, clientEmail, clientPhone, customerId, billTo, shipTo, items, discount, discountType, currency, type, notes, status, paymentStatus, bankAccountId, deliveryTerms, paymentTerms, deliveryDate, docNumber } = req.body;

      const updateData: any = {};
      if (docNumber !== undefined) updateData.docNumber = docNumber || null;
      if (clientName !== undefined) updateData.clientName = clientName;
      if (clientEmail !== undefined) updateData.clientEmail = clientEmail;
      if (clientPhone !== undefined) updateData.clientPhone = clientPhone;
      if (customerId !== undefined) updateData.customerId = customerId;
      if (billTo !== undefined) updateData.billTo = billTo;
      if (shipTo !== undefined) updateData.shipTo = shipTo;
      if (notes !== undefined) updateData.notes = notes;
      if (currency !== undefined) updateData.currency = currency;
      if (type !== undefined) {
        const validTypes = ["proforma", "invoice"];
        if (!validTypes.includes(type)) {
          return res.status(400).json({ error: "Invalid type value" });
        }
        updateData.type = type;
      }
      if (status !== undefined) {
        const validStatuses = ["draft", "sent", "viewed", "approved", "rejected"];
        if (!validStatuses.includes(status)) {
          return res.status(400).json({ error: "Invalid status value" });
        }
        updateData.status = status;
      }
      if (paymentStatus !== undefined) {
        const validPaymentStatuses = ["paid", "partial", "credited", "free", "lc", null];
        if (!validPaymentStatuses.includes(paymentStatus)) {
          return res.status(400).json({ error: "Invalid paymentStatus value" });
        }
        updateData.paymentStatus = paymentStatus;
      }
      if (bankAccountId !== undefined) updateData.bankAccountId = bankAccountId;
      if (deliveryTerms !== undefined) updateData.deliveryTerms = deliveryTerms;
      if (paymentTerms !== undefined) updateData.paymentTerms = paymentTerms;
      if (deliveryDate !== undefined) updateData.deliveryDate = deliveryDate || null;

      if (items !== undefined) {
        updateData.items = items;
        const disc = discount !== undefined ? discount : 0;
        const discType = discountType || "percent";
        const { subtotal, taxTotal, total } = calculateQuoteTotals(items, disc, discType);
        updateData.subtotal = subtotal.toFixed(2);
        updateData.taxTotal = taxTotal.toFixed(2);
        updateData.discount = disc.toString();
        updateData.discountType = discType;
        updateData.total = total.toFixed(2);
      }

      if (status === "approved") {
        updateData.approvedAt = new Date();
      }

      // Strip cost-sensitive fields the caller is not allowed to see/write.
      // Module is derived from the PERSISTED row (not a fallback) so an
      // invoice row is always policed against the "invoices" module even
      // if `req.body.type` is absent and middleware state is missing.
      const actor = (req as any).currentUser;
      const docModule: ModuleKey = moduleForType(existingRow.type);
      if (actor) await stripFlsForWrite(actor, docModule, updateData);

      const quote = await storage.updateQuote(id, cid, updateData);
      if (!quote) return res.status(404).json({ error: "Quote not found" });

      // Auto-insert INVOICE_ISSUED transaction when an invoice is sent, approved,
      // or when a proforma/quote is converted to an invoice via a type change patch
      if (
        quote.type === "invoice" &&
        (status === "sent" || status === "approved" || type === "invoice") &&
        quote.customerId
      ) {
        await storage.createTransactionIdempotent({
          companyId: cid,
          customerId: quote.customerId,
          date: new Date(),
          type: "INVOICE_ISSUED",
          amount: String(quote.total),
          currency: quote.currency ?? "TRY",
          documentId: quote.id,
          bankAccountId: quote.bankAccountId ?? null,
          notes: `Invoice ${quote.docNumber ?? quote.publicId} issued`,
        });
      }

      if (actor) await applyFls(actor, moduleForType(quote.type), quote);
      res.json(quote);
    } catch (error) {
      console.error("Error updating quote:", error);
      res.status(500).json({ error: "Failed to update quote" });
    }
  });

  app.delete("/api/quotes/:id", requireDealOrInvoice("delete"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const id = parseInt(req.params.id);
      const toDelete = await storage.getQuote(id, cid);
      const accessibleDel = (req as any).scope?.accessibleUserIds as number[] | null;
      if (Array.isArray(accessibleDel)) {
        if (!toDelete) return res.status(404).json({ error: "Quote not found" });
        if (toDelete.createdBy == null || !accessibleDel.includes(toDelete.createdBy)) {
          return res.status(403).json({ error: "Forbidden by scope" });
        }
      }
      await storage.deleteInvoiceIssuedTransaction(id, cid);
      await storage.deleteQuote(id, cid);
      if (req.session.userId && toDelete) {
        const actor = await storage.getUserById(req.session.userId);
        await storage.createAuditLog(actor?.id ?? null, actor?.name ?? null, "deleted", toDelete.type, id, `${toDelete.docNumber} — ${toDelete.clientName}`);
      }
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting quote:", error);
      res.status(500).json({ error: "Failed to delete document" });
    }
  });

  app.post("/api/quotes/:id/convert-to-invoice", requirePermission("deals", "edit"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const id = parseInt(req.params.id);
      const quote = await storage.getQuote(id, cid);
      if (!quote) return res.status(404).json({ error: "Document not found" });
      if (!isRecordInScope((req as any).scope?.accessibleUserIds, quote.createdBy)) {
        return res.status(403).json({ error: "Forbidden by scope" });
      }
      if (quote.type === "invoice") return res.status(400).json({ error: "Already an invoice" });
      // Convert produces a new invoice — also require invoices.create on the actor.
      const actorUser = (req as any).currentUser;
      const invCreateScope = await getScope(actorUser, "invoices", "create");
      if (!invCreateScope) {
        return res.status(403).json({ error: "Insufficient permissions: invoices.create required" });
      }
      const invoiceNumber = await generateDocNumber("invoice", cid);
      const updated = await storage.updateQuote(id, cid, { type: "invoice", docNumber: invoiceNumber });
      if (req.session.userId) {
        const actor = await storage.getUserById(req.session.userId);
        await storage.createAuditLog(actor?.id ?? null, actor?.name ?? null, "converted", "invoice", id, `${invoiceNumber} — ${quote.clientName}`);
      }
      if (updated && updated.customerId) {
        await storage.createTransactionIdempotent({
          companyId: cid,
          customerId: updated.customerId,
          date: new Date(),
          type: "INVOICE_ISSUED",
          amount: String(updated.total),
          currency: updated.currency ?? "TRY",
          documentId: updated.id,
          bankAccountId: updated.bankAccountId ?? null,
          notes: `Invoice ${invoiceNumber} issued`,
        });
      }
      const actor = (req as any).currentUser;
      if (actor && updated) await applyFls(actor, "invoices", updated);
      res.json(updated);
    } catch (error) {
      console.error("Error converting to invoice:", error);
      res.status(500).json({ error: "Failed to convert to invoice" });
    }
  });

  app.post("/api/quotes/:id/duplicate", requireDealOrInvoice("create"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const id = parseInt(req.params.id);
      const original = await storage.getQuote(id, cid);
      if (!original) return res.status(404).json({ error: "Document not found" });
      // For owner/team scope, only allow duplicating quotes the caller can see.
      if (!isRecordInScope((req as any).scope?.accessibleUserIds, original.createdBy)) {
        return res.status(403).json({ error: "Forbidden by scope" });
      }
      const newPublicId = generatePublicId();
      const newDocNumber = await generateDocNumber(original.type, cid);
      const actor = req.session.userId ? await storage.getUserById(req.session.userId) : null;
      const duplicate = await storage.duplicateQuote(id, cid, newPublicId, newDocNumber, actor?.id ?? null);
      const reqUser = (req as any).currentUser;
      if (reqUser && duplicate) await applyFls(reqUser, moduleForType(duplicate.type), duplicate);
      res.status(201).json(duplicate);
    } catch (error) {
      console.error("Error duplicating quote:", error);
      res.status(500).json({ error: "Failed to duplicate document" });
    }
  });

  app.get("/api/quotes/:id/comments", requireDealOrInvoice("view"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const id = parseInt(req.params.id);
      const quote = await storage.getQuote(id, cid);
      if (!quote) return res.status(404).json({ error: "Quote not found" });
      if (!isRecordInScope((req as any).scope?.accessibleUserIds, quote.createdBy)) {
        return res.status(403).json({ error: "Forbidden by scope" });
      }
      const search = req.query.search as string | undefined;
      const comments = await storage.getQuoteComments(id, search);
      res.json(comments);
    } catch (error) {
      console.error("Error fetching comments:", error);
      res.status(500).json({ error: "Failed to fetch comments" });
    }
  });

  app.post("/api/quotes/:id/comments", requireDealOrInvoice("edit"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const quoteId = parseInt(req.params.id);
      const quote = await storage.getQuote(quoteId, cid);
      if (!quote) return res.status(404).json({ error: "Quote not found" });
      if (!isRecordInScope((req as any).scope?.accessibleUserIds, quote.createdBy)) {
        return res.status(403).json({ error: "Forbidden by scope" });
      }
      const { content } = req.body;
      if (!content || typeof content !== "string" || !content.trim()) {
        return res.status(400).json({ error: "Comment content is required" });
      }
      const comment = await storage.addQuoteComment({ quoteId, content: content.trim() });
      res.json(comment);
    } catch (error) {
      console.error("Error adding comment:", error);
      res.status(500).json({ error: "Failed to add comment" });
    }
  });

  app.delete("/api/quotes/:id/comments/:commentId", requireDealOrInvoice("edit"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const quoteId = parseInt(req.params.id);
      const commentId = parseInt(req.params.commentId);
      const quote = await storage.getQuote(quoteId, cid);
      if (!quote) return res.status(404).json({ error: "Quote not found" });
      if (!isRecordInScope((req as any).scope?.accessibleUserIds, quote.createdBy)) {
        return res.status(403).json({ error: "Forbidden by scope" });
      }
      const comments = await storage.getQuoteComments(quoteId);
      const comment = comments.find(c => c.id === commentId);
      if (!comment) return res.status(404).json({ error: "Comment not found" });
      await storage.deleteQuoteComment(commentId);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting comment:", error);
      res.status(500).json({ error: "Failed to delete comment" });
    }
  });

  app.get("/api/quotes/:id/transactions", requirePermission("finance", "view"), async (req, res) => {
    try {
      const user = (req as any).currentUser;
      if (!user?.companyId) return res.status(403).json({ error: "No company associated with user" });
      const cid: number = user.companyId;
      const id = parseInt(req.params.id, 10);
      if (isNaN(id) || id < 1) return res.status(400).json({ error: "Invalid quote id" });
      const txs = await storage.getTransactionsByDocument(id, cid);
      res.json(txs);
    } catch (error) {
      console.error("Error fetching document transactions:", error);
      res.status(500).json({ error: "Failed to fetch transactions" });
    }
  });

  // ── Public quote endpoints ────────────────────────────────────────────────

  app.get("/api/quotes/public/:publicId", async (req, res) => {
    try {
      const quote = await storage.getQuoteByPublicId(req.params.publicId);
      if (!quote) return res.status(404).json({ error: "Quote not found" });

      const ip = req.headers["x-forwarded-for"] as string || req.socket.remoteAddress || "";
      const ua = req.headers["user-agent"] || "";
      await storage.trackView(quote.id, ip, ua);

      const quoteCid = quote.companyId ?? 1;
      let bankAccount = null;
      if (quote.bankAccountId) {
        bankAccount = await storage.getBankAccount(quote.bankAccountId, quoteCid);
      }

      const profile = await storage.getCompanyProfile(quoteCid);
      res.json({ ...quote, bankAccount, companyProfile: profile || null });
    } catch (error) {
      console.error("Error fetching public quote:", error);
      res.status(500).json({ error: "Failed to fetch quote" });
    }
  });

  app.post("/api/quotes/public/:publicId/approve", async (req, res) => {
    try {
      const quote = await storage.getQuoteByPublicId(req.params.publicId);
      if (!quote) return res.status(404).json({ error: "Quote not found" });

      const { selectedItems } = req.body;
      let updateData: any = { status: "approved", approvedAt: new Date() };

      if (selectedItems && Array.isArray(selectedItems)) {
        const updatedItems = quote.items.map((item, index) => ({
          ...item,
          selected: selectedItems.includes(index),
        }));
        updateData.items = updatedItems;

        const disc = Number(quote.discount) || 0;
        const discType = quote.discountType || "percent";
        const { subtotal, taxTotal, total } = calculateQuoteTotals(updatedItems, disc, discType);
        updateData.subtotal = subtotal.toFixed(2);
        updateData.taxTotal = taxTotal.toFixed(2);
        updateData.total = total.toFixed(2);
      }

      const quoteCid = quote.companyId ?? 1;
      const updated = await storage.updateQuote(quote.id, quoteCid, updateData);

      // Auto-insert INVOICE_ISSUED transaction when a public-facing invoice approval occurs
      if (updated && updated.type === "invoice" && updated.customerId) {
        await storage.createTransactionIdempotent({
          companyId: quoteCid,
          customerId: updated.customerId,
          date: new Date(),
          type: "INVOICE_ISSUED",
          amount: String(updated.total),
          currency: updated.currency ?? "TRY",
          documentId: updated.id,
          bankAccountId: updated.bankAccountId ?? null,
          notes: `Invoice ${updated.docNumber ?? updated.publicId} issued`,
        });
      }

      res.json(updated);
    } catch (error) {
      console.error("Error approving quote:", error);
      res.status(500).json({ error: "Failed to approve quote" });
    }
  });

  // ── Products / Catalog ────────────────────────────────────────────────────

  app.get("/api/products", requirePermission("products", "view"), async (req, res) => {
    try {
      const user = (req as any).currentUser;
      const cid: number = user?.companyId ?? 1;
      const accessibleUserIds = (req as any).scope?.accessibleUserIds;
      const allProducts = await storage.getAllProducts(cid, accessibleUserIds);
      await applyFls(user, "products", allProducts);
      res.json(allProducts);
    } catch (error) {
      console.error("Error fetching products:", error);
      res.status(500).json({ error: "Failed to fetch products" });
    }
  });

  app.get("/api/products/search", requirePermission("products", "view"), async (req, res) => {
    try {
      const user = (req as any).currentUser;
      const cid: number = user?.companyId ?? 1;
      const q = (req.query.q as string) || "";
      const accessibleUserIds = (req as any).scope?.accessibleUserIds;
      const results = await storage.searchProducts(q, cid, accessibleUserIds);
      await applyFls(user, "products", results);
      res.json(results);
    } catch (error) {
      console.error("Error searching products:", error);
      res.status(500).json({ error: "Failed to search products" });
    }
  });

  app.get("/api/products/low-stock", requirePermission("products", "view"), async (req, res) => {
    try {
      const user = (req as any).currentUser;
      const cid: number = user?.companyId ?? 1;
      const accessibleUserIds = (req as any).scope?.accessibleUserIds;
      const lowStock = await storage.getLowStockProducts(cid, accessibleUserIds);
      await applyFls(user, "products", lowStock);
      res.json(lowStock);
    } catch (error) {
      console.error("Error fetching low stock:", error);
      res.status(500).json({ error: "Failed to fetch low stock products" });
    }
  });

  app.post("/api/products", requirePermission("products", "create"), async (req, res) => {
    try {
      const user = (req as any).currentUser;
      const cid: number = user?.companyId ?? 1;
      const uid: number | undefined = user?.id;
      // Strip cost-sensitive fields a caller without view_field grants is
      // not allowed to set (e.g. costPrice, landingCost).
      if (user) await stripFlsForWrite(user, "products", req.body);
      const parsed = insertProductSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid product data", details: parsed.error.flatten() });
      }
      const product = await storage.createProduct({ ...parsed.data, companyId: cid, createdBy: uid ?? null });
      if (user) await applyFls(user, "products", product);
      res.status(201).json(product);
    } catch (error) {
      console.error("Error creating product:", error);
      res.status(500).json({ error: "Failed to create product" });
    }
  });

  app.get("/api/products/:id", requirePermission("products", "view"), async (req, res) => {
    try {
      const user = (req as any).currentUser;
      const cid: number = user?.companyId ?? 1;
      const id = parseInt(req.params.id);
      const product = await storage.getProduct(id, cid);
      if (!product) return res.status(404).json({ error: "Product not found" });
      if (!isRecordInScope((req as any).scope?.accessibleUserIds, product.createdBy)) {
        return res.status(404).json({ error: "Product not found" });
      }
      await applyFls(user, "products", product);
      res.json(product);
    } catch (error) {
      console.error("Error fetching product:", error);
      res.status(500).json({ error: "Failed to fetch product" });
    }
  });

  app.patch("/api/products/:id", requirePermission("products", "edit"), async (req, res) => {
    try {
      const user = (req as any).currentUser;
      const cid: number = user?.companyId ?? 1;
      const id = parseInt(req.params.id);
      const existing = await storage.getProduct(id, cid);
      if (!existing) return res.status(404).json({ error: "Product not found" });
      if (!isRecordInScope((req as any).scope?.accessibleUserIds, existing.createdBy)) {
        return res.status(404).json({ error: "Product not found" });
      }
      if (user) await stripFlsForWrite(user, "products", req.body);
      const parsed = insertProductSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid product data", details: parsed.error.flatten() });
      }
      const product = await storage.updateProduct(id, cid, parsed.data);
      if (!product) return res.status(404).json({ error: "Product not found" });
      if (user) await applyFls(user, "products", product);
      res.json(product);
    } catch (error) {
      console.error("Error updating product:", error);
      res.status(500).json({ error: "Failed to update product" });
    }
  });

  app.delete("/api/products/:id", requirePermission("products", "delete"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const id = parseInt(req.params.id);
      const existing = await storage.getProduct(id, cid);
      if (!existing) return res.status(204).send();
      if (!isRecordInScope((req as any).scope?.accessibleUserIds, existing.createdBy)) {
        return res.status(404).json({ error: "Product not found" });
      }
      await storage.deleteProduct(id, cid);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting product:", error);
      res.status(500).json({ error: "Failed to delete product" });
    }
  });

  // ── Bank Accounts ─────────────────────────────────────────────────────────

  app.get("/api/bank-accounts", requirePermission("finance", "view"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const accessibleUserIds = (req as any).scope?.accessibleUserIds;
      const accounts = await storage.getAllBankAccounts(cid, accessibleUserIds);
      res.json(accounts);
    } catch (error) {
      console.error("Error fetching bank accounts:", error);
      res.status(500).json({ error: "Failed to fetch bank accounts" });
    }
  });

  app.post("/api/bank-accounts", requirePermission("finance", "create"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const uid: number | undefined = (req as any).currentUser?.id;
      const parsed = insertBankAccountSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid bank account data", details: parsed.error.flatten() });
      }
      const account = await storage.createBankAccount({ ...parsed.data, companyId: cid, createdBy: uid ?? null });
      res.status(201).json(account);
    } catch (error) {
      console.error("Error creating bank account:", error);
      res.status(500).json({ error: "Failed to create bank account" });
    }
  });

  app.get("/api/bank-accounts/:id", requirePermission("finance", "view"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const id = parseInt(req.params.id);
      const account = await storage.getBankAccount(id, cid);
      if (!account) return res.status(404).json({ error: "Bank account not found" });
      if (!isRecordInScope((req as any).scope?.accessibleUserIds, account.createdBy)) {
        return res.status(404).json({ error: "Bank account not found" });
      }
      res.json(account);
    } catch (error) {
      console.error("Error fetching bank account:", error);
      res.status(500).json({ error: "Failed to fetch bank account" });
    }
  });

  app.patch("/api/bank-accounts/:id", requirePermission("finance", "edit"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const id = parseInt(req.params.id);
      const existing = await storage.getBankAccount(id, cid);
      if (!existing) return res.status(404).json({ error: "Bank account not found" });
      if (!isRecordInScope((req as any).scope?.accessibleUserIds, existing.createdBy)) {
        return res.status(404).json({ error: "Bank account not found" });
      }
      const parsed = insertBankAccountSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid bank account data", details: parsed.error.flatten() });
      }
      const account = await storage.updateBankAccount(id, cid, parsed.data);
      if (!account) return res.status(404).json({ error: "Bank account not found" });
      res.json(account);
    } catch (error) {
      console.error("Error updating bank account:", error);
      res.status(500).json({ error: "Failed to update bank account" });
    }
  });

  app.delete("/api/bank-accounts/:id", requirePermission("finance", "delete"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const id = parseInt(req.params.id);
      const existing = await storage.getBankAccount(id, cid);
      if (!existing) return res.status(204).send();
      if (!isRecordInScope((req as any).scope?.accessibleUserIds, existing.createdBy)) {
        return res.status(404).json({ error: "Bank account not found" });
      }
      await storage.deleteBankAccount(id, cid);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting bank account:", error);
      res.status(500).json({ error: "Failed to delete bank account" });
    }
  });

  // ── AI ────────────────────────────────────────────────────────────────────

  app.post("/api/ai/generate-quote", async (req, res) => {
    try {
      const { prompt } = req.body;
      if (!prompt) return res.status(400).json({ error: "Prompt is required" });
      const result = await generateQuoteFromPrompt(prompt);
      res.json(result);
    } catch (error: any) {
      console.error("Error generating quote:", error);
      res.status(500).json({ error: error.message || "Failed to generate quote" });
    }
  });

  app.post("/api/ai/suggestions", async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const { input } = req.body;
      const allQuotes = await storage.getAllQuotes(cid);
      const suggestions = await getSmartSuggestions(allQuotes, input || "");
      res.json(suggestions);
    } catch (error) {
      console.error("Error getting suggestions:", error);
      res.json([]);
    }
  });

  app.post("/api/ai/chat", async (req: any, res) => {
    try {
      const { message, history, pendingDraft } = req.body;
      if (!message) return res.status(400).json({ error: "Message is required" });
      const result: any = await processChatMessage(message, history || [], pendingDraft || null);

      // Duplicate detection on customer create — scoped to current company
      if (result.intent === "customer" && result.customerData?.name) {
        let cid: number = req.currentUser?.companyId ?? 0;
        if (!cid && req.session?.userId) {
          const u = await storage.getUserById(req.session.userId);
          cid = u?.companyId ?? 0;
        }
        if (cid) {
          const all = await storage.getAllCustomers(cid);
          const matches = findSimilarCustomers(String(result.customerData.name), all, { limit: 5 });
          if (matches.length > 0) {
            result.duplicateCandidates = matches.map(m => ({
              id: m.customer.id,
              name: m.customer.name,
              email: m.customer.email,
              phone: m.customer.phone,
              city: m.customer.city,
              type: m.customer.type,
              matchScore: Number(m.score.toFixed(3)),
              matchReason: m.reason,
            }));
          }
        }
      }

      res.json(result);
    } catch (error: any) {
      console.error("Error processing chat message:", error);
      res.status(500).json({ error: error.message || "Failed to process message" });
    }
  });

  // ── AI confirm-and-save endpoints (require explicit confirmation client-side) ──

  app.post("/api/ai/apply-customer-create", requireAuth, requirePermission("customers", "create"), async (req: any, res) => {
    try {
      const currentUser = req.currentUser;
      const cid = currentUser?.companyId;
      if (!cid) return res.status(403).json({ error: "No company associated with this user" });
      if (req.body?.confirmed !== true) {
        return res.status(400).json({ error: "Draft is not confirmed" });
      }
      const data = req.body || {};
      if (!data.name || typeof data.name !== "string" || !data.name.trim()) {
        return res.status(400).json({ error: "Customer name is required" });
      }
      const payload = {
        type: data.type === "individual" ? "individual" : "corporate",
        name: data.name.trim(),
        contactPerson: data.contactPerson || null,
        email: data.email || null,
        phone: data.phone || null,
        address: data.address || null,
        city: data.city || null,
        country: data.country || null,
        website: data.website || null,
        notes: data.notes || null,
        tags: Array.isArray(data.tags) ? data.tags : [],
        companyId: cid,
        createdBy: currentUser.id,
      } as any;
      const customer = await storage.createCustomer(payload);
      await storage.createAuditLog(currentUser.id, currentUser.name, "created", "customer", customer.id, customer.name);
      res.status(201).json(customer);
    } catch (error: any) {
      console.error("Error creating customer via AI:", error);
      res.status(500).json({ error: error.message || "Failed to create customer" });
    }
  });

  app.post("/api/ai/apply-product-create", requireAuth, requirePermission("products", "create"), async (req: any, res) => {
    try {
      const currentUser = req.currentUser;
      const cid = currentUser?.companyId;
      if (!cid) return res.status(403).json({ error: "No company associated with this user" });
      if (req.body?.confirmed !== true) {
        return res.status(400).json({ error: "Draft is not confirmed" });
      }
      const data = req.body || {};
      if (!data.name || typeof data.name !== "string" || !data.name.trim()) {
        return res.status(400).json({ error: "Product name is required" });
      }
      const payload = {
        name: data.name.trim(),
        description: data.description || null,
        sku: data.sku || null,
        listPrice: String(data.listPrice ?? "0"),
        priceCurrency: data.priceCurrency || "TRY",
        stockQuantity: Number(data.stockQuantity) || 0,
        stockUnit: data.stockUnit || "Adet",
        taxType: data.taxType || "KDV %18",
        companyId: cid,
        createdBy: currentUser.id,
        // Cost-bearing fields the caller may have tried to inject through AI
        // input — these get stripped below if the caller lacks unit_cost/landing_cost grants.
        ...(data.costPrice !== undefined ? { costPrice: data.costPrice } : {}),
        ...(data.landingCost !== undefined ? { landingCost: data.landingCost } : {}),
      } as any;
      // Honor field-level write grants on the products module.
      await stripFlsForWrite(currentUser, "products", payload);
      const product = await storage.createProduct(payload);
      await storage.createAuditLog(currentUser.id, currentUser.name, "created", "product", product.id, product.name);
      await applyFls(currentUser, "products", product);
      res.status(201).json(product);
    } catch (error: any) {
      console.error("Error creating product via AI:", error);
      res.status(500).json({ error: error.message || "Failed to create product" });
    }
  });

  app.post("/api/ai/apply-quote-create", requireAuth, requireDealOrInvoice("create"), async (req: any, res) => {
    try {
      const currentUser = req.currentUser;
      const cid = currentUser?.companyId;
      if (!cid) return res.status(403).json({ error: "No company associated with this user" });
      if (req.body?.confirmed !== true) {
        return res.status(400).json({ error: "Draft is not confirmed" });
      }
      const { confirmed: _c, ...rest } = req.body || {};
      const parsed = createQuoteBody.safeParse(rest);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid quote data", details: parsed.error.flatten() });
      }
      const dup = await checkQuoteCustomerDuplicates(parsed.data, cid, rest?.force === true);
      if (dup) return res.status(409).json(dup);
      const docModule: ModuleKey = (req as any).docType ?? moduleForType(parsed.data.type);
      // Strip FLS-restricted fields before persistence so an AI input can't
      // inject cost/margin/profit values for callers without those grants.
      await stripFlsForWrite(currentUser, docModule, parsed.data as any);
      const quote = await createQuoteFromInput(
        parsed.data,
        { id: currentUser.id, name: currentUser.name ?? null, companyId: cid },
        { auditLabelSuffix: "(via AI)" }
      );
      await applyFls(currentUser, docModule, quote);
      res.status(201).json(quote);
    } catch (error: any) {
      console.error("Error creating quote via AI:", error);
      res.status(500).json({ error: error.message || "Failed to create quote" });
    }
  });

  app.post("/api/ai/apply-contact-create", requireAuth, requirePermission("customers", "edit"), async (req: any, res) => {
    try {
      const currentUser = req.currentUser;
      const cid = currentUser?.companyId;
      if (!cid) return res.status(403).json({ error: "No company associated with this user" });
      if (req.body?.confirmed !== true) {
        return res.status(400).json({ error: "Draft is not confirmed" });
      }
      const { parentCustomerName, parentCustomerId, disambiguator, contact } = req.body || {};
      if (!contact || !contact.name || typeof contact.name !== "string" || !contact.name.trim()) {
        return res.status(400).json({ error: "contact.name is required" });
      }

      const aiScope = (req as any).scope?.accessibleUserIds;
      // If a specific parent customer was picked by the user, validate it belongs to this company and use it
      if (parentCustomerId) {
        const parent = await storage.getCustomer(Number(parentCustomerId), cid);
        if (!parent) return res.status(404).json({ error: "Picked parent customer not in your company" });
        if (!isRecordInScope(aiScope, parent.createdBy)) {
          return res.status(404).json({ error: "Picked parent customer not in your company" });
        }
        const created = await storage.createContactPerson({
          customerId: parent.id,
          name: contact.name.trim(),
          title: contact.title?.toString().trim() || null,
          email: contact.email?.toString().trim() || null,
          phone: contact.phone?.toString().trim() || null,
        });
        await storage.createAuditLog(currentUser.id, currentUser.name, "created", "contact", created.id, `${created.name} @ ${parent.name}`);
        return res.status(201).json({ contact: created, customerId: parent.id, customerName: parent.name });
      }

      if (!parentCustomerName || typeof parentCustomerName !== "string" || !parentCustomerName.trim()) {
        return res.status(400).json({ error: "parentCustomerName or parentCustomerId is required" });
      }
      const target = parentCustomerName.toLowerCase().trim();
      const dis = disambiguator || {};
      const disEmail = dis.email ? String(dis.email).toLowerCase().trim() : null;
      const disPhone = dis.phone ? String(dis.phone).replace(/\s+/g, "") : null;
      const disCity = dis.city ? String(dis.city).toLowerCase().trim() : null;

      const all = await storage.getAllCustomers(cid, aiScope);
      let candidates = all.filter(c => (c.name || "").toLowerCase().includes(target));
      if (candidates.length > 1 && disEmail) {
        const n = candidates.filter(c => (c.email || "").toLowerCase() === disEmail);
        if (n.length > 0) candidates = n;
      }
      if (candidates.length > 1 && disPhone) {
        const n = candidates.filter(c => (c.phone || "").replace(/\s+/g, "") === disPhone);
        if (n.length > 0) candidates = n;
      }
      if (candidates.length > 1 && disCity) {
        const n = candidates.filter(c => (c.city || "").toLowerCase() === disCity);
        if (n.length > 0) candidates = n;
      }
      if (candidates.length === 0) {
        return res.status(404).json({ error: "No matching parent customer in your company" });
      }
      if (candidates.length > 1) {
        return res.status(409).json({
          error: "Multiple matching parent customers",
          candidates: candidates.slice(0, 10).map(c => ({
            id: c.id, name: c.name, email: c.email, phone: c.phone, city: c.city,
          })),
        });
      }
      const parent = candidates[0];
      const created = await storage.createContactPerson({
        customerId: parent.id,
        name: contact.name.trim(),
        title: contact.title?.toString().trim() || null,
        email: contact.email?.toString().trim() || null,
        phone: contact.phone?.toString().trim() || null,
      });
      await storage.createAuditLog(
        currentUser.id, currentUser.name, "created", "contact", created.id,
        `${created.name} @ ${parent.name}`,
      );
      res.status(201).json({ contact: created, customerId: parent.id, customerName: parent.name });
    } catch (error: any) {
      console.error("Error creating contact via AI:", error);
      res.status(500).json({ error: error.message || "Failed to create contact" });
    }
  });

  app.post("/api/ai/apply-customer-update", requireAuth, requirePermission("customers", "edit"), async (req: any, res) => {
    try {
      const currentUser = req.currentUser;
      const cid = currentUser?.companyId;
      if (!cid) return res.status(403).json({ error: "No company associated with this user" });
      if (req.body?.confirmed !== true) {
        return res.status(400).json({ error: "Draft is not confirmed" });
      }

      const { target, updates } = req.body || {};
      if (!target || !target.kind || !target.name || typeof target.name !== "string" || !target.name.trim()) {
        return res.status(400).json({ error: "target.kind and a non-empty target.name are required" });
      }
      if (!updates || typeof updates !== "object" || Object.keys(updates).length === 0) {
        return res.status(400).json({ error: "updates payload is empty" });
      }

      const targetName = String(target.name).trim().toLowerCase();
      const dis = target.disambiguator || {};
      const disEmail = dis.email ? String(dis.email).trim().toLowerCase() : null;
      const disPhone = dis.phone ? String(dis.phone).replace(/\s+/g, "") : null;
      const disCompany = dis.company ? String(dis.company).trim().toLowerCase() : null;

      const ALLOWED_CUSTOMER_FIELDS = ["name","contactPerson","email","phone","fax","address","city","country","postalCode","taxId","website","linkedin","notes"];
      const ALLOWED_CONTACT_FIELDS = ["name","title","email","phone"];
      const allowed = target.kind === "contact" ? ALLOWED_CONTACT_FIELDS : ALLOWED_CUSTOMER_FIELDS;

      const cleanUpdates: Record<string, any> = {};
      for (const k of Object.keys(updates)) {
        if (!allowed.includes(k)) continue;
        const v = (updates as any)[k];
        if (v === undefined) continue;
        cleanUpdates[k] = v === null ? null : (typeof v === "string" ? v.trim() : v);
      }
      if (Object.keys(cleanUpdates).length === 0) {
        return res.status(400).json({ error: "No applicable fields to update" });
      }

      const aiScope = (req as any).scope?.accessibleUserIds;
      if (target.kind === "customer") {
        const all = await storage.getAllCustomers(cid, aiScope);
        let candidates = all.filter(c => (c.name || "").toLowerCase().includes(targetName));
        if (candidates.length > 1 && disEmail) {
          const narrowed = candidates.filter(c => (c.email || "").toLowerCase() === disEmail);
          if (narrowed.length > 0) candidates = narrowed;
        }
        if (candidates.length > 1 && disPhone) {
          const narrowed = candidates.filter(c => (c.phone || "").replace(/\s+/g, "") === disPhone);
          if (narrowed.length > 0) candidates = narrowed;
        }
        if (candidates.length === 0) {
          return res.status(404).json({ error: "No matching customer in your company", kind: "customer" });
        }
        if (candidates.length > 1) {
          return res.status(409).json({
            error: "Multiple matching customers found",
            kind: "customer",
            candidates: candidates.slice(0, 10).map(c => ({
              id: c.id, name: c.name, email: c.email, phone: c.phone, city: c.city,
            })),
          });
        }
        const match = candidates[0];
        const before: Record<string, any> = {};
        for (const k of Object.keys(cleanUpdates)) before[k] = (match as any)[k] ?? null;
        const updated = await storage.updateCustomer(match.id, cid, cleanUpdates);
        if (!updated) return res.status(404).json({ error: "Customer no longer accessible" });

        await storage.createAuditLog(currentUser.id, currentUser.name, "updated", "customer", updated.id, updated.name);
        return res.json({ kind: "customer", record: updated, before });
      }

      // contact
      const all = await storage.getContactPersonsByCompany(cid);
      // Scope contacts to parent customers visible to the caller.
      let scopedAll = all;
      if (aiScope !== null && aiScope !== undefined) {
        const scopedCustomers = await storage.getAllCustomers(cid, aiScope);
        const allowedCustomerIds = new Set(scopedCustomers.map(c => c.id));
        scopedAll = all.filter(c => allowedCustomerIds.has(c.customerId));
      }
      let candidates = scopedAll.filter(c => (c.name || "").toLowerCase().includes(targetName));
      if (candidates.length > 1 && disCompany) {
        const narrowed = candidates.filter(c => (c.customerName || "").toLowerCase().includes(disCompany));
        if (narrowed.length > 0) candidates = narrowed;
      }
      if (candidates.length > 1 && disEmail) {
        const narrowed = candidates.filter(c => (c.email || "").toLowerCase() === disEmail);
        if (narrowed.length > 0) candidates = narrowed;
      }
      if (candidates.length === 0) {
        return res.status(404).json({ error: "No matching contact in your company", kind: "contact" });
      }
      if (candidates.length > 1) {
        return res.status(409).json({
          error: "Multiple matching contacts found",
          kind: "contact",
          candidates: candidates.slice(0, 10).map(c => ({
            id: c.id, name: c.name, title: c.title, email: c.email, phone: c.phone, customerName: c.customerName,
          })),
        });
      }
      const match = candidates[0];
      const before: Record<string, any> = {};
      for (const k of Object.keys(cleanUpdates)) before[k] = (match as any)[k] ?? null;
      const updated = await storage.updateContactPersonForCompany(match.id, cid, cleanUpdates);
      if (!updated) return res.status(404).json({ error: "Contact no longer accessible" });

      await storage.createAuditLog(currentUser.id, currentUser.name, "updated", "contact", updated.id, `${updated.name} @ ${match.customerName}`);
      return res.json({ kind: "contact", record: updated, before, customerName: match.customerName, customerId: match.customerId });
    } catch (error: any) {
      console.error("Error applying customer update:", error);
      res.status(500).json({ error: error.message || "Failed to apply update" });
    }
  });

  app.post("/api/ai/apply-customer-update/by-id", requireAuth, requirePermission("customers", "edit"), async (req: any, res) => {
    try {
      const currentUser = req.currentUser;
      const cid = currentUser?.companyId;
      if (!cid) return res.status(403).json({ error: "No company associated with this user" });
      if (req.body?.confirmed !== true) {
        return res.status(400).json({ error: "Draft is not confirmed" });
      }
      const { kind, id, updates } = req.body || {};
      if (!kind || !id || !updates) return res.status(400).json({ error: "kind, id, and updates are required" });

      const ALLOWED_CUSTOMER_FIELDS = ["name","contactPerson","email","phone","fax","address","city","country","postalCode","taxId","website","linkedin","notes"];
      const ALLOWED_CONTACT_FIELDS = ["name","title","email","phone"];
      const allowed = kind === "contact" ? ALLOWED_CONTACT_FIELDS : ALLOWED_CUSTOMER_FIELDS;
      const cleanUpdates: Record<string, any> = {};
      for (const k of Object.keys(updates)) {
        if (!allowed.includes(k)) continue;
        const v = (updates as any)[k];
        if (v === undefined) continue;
        cleanUpdates[k] = v === null ? null : (typeof v === "string" ? v.trim() : v);
      }
      if (Object.keys(cleanUpdates).length === 0) return res.status(400).json({ error: "No applicable fields" });

      const aiScope = (req as any).scope?.accessibleUserIds;
      if (kind === "customer") {
        const existing = await storage.getCustomer(Number(id), cid);
        if (!existing) return res.status(404).json({ error: "Customer not found in your company" });
        if (!isRecordInScope(aiScope, existing.createdBy)) {
          return res.status(404).json({ error: "Customer not found in your company" });
        }
        const before: Record<string, any> = {};
        for (const k of Object.keys(cleanUpdates)) before[k] = (existing as any)[k] ?? null;
        const updated = await storage.updateCustomer(Number(id), cid, cleanUpdates);
        if (!updated) return res.status(404).json({ error: "Customer not found" });
        await storage.createAuditLog(currentUser.id, currentUser.name, "updated", "customer", updated.id, updated.name);
        return res.json({ kind: "customer", record: updated, before });
      } else {
        const all = await storage.getContactPersonsByCompany(cid);
        const match = all.find(c => c.id === Number(id));
        if (!match) return res.status(404).json({ error: "Contact not found in your company" });
        // Verify the contact's parent customer is in the caller's scope.
        const parent = await storage.getCustomer(match.customerId, cid);
        if (!parent || !isRecordInScope(aiScope, parent.createdBy)) {
          return res.status(404).json({ error: "Contact not found in your company" });
        }
        const before: Record<string, any> = {};
        for (const k of Object.keys(cleanUpdates)) before[k] = (match as any)[k] ?? null;
        const updated = await storage.updateContactPersonForCompany(Number(id), cid, cleanUpdates);
        if (!updated) return res.status(404).json({ error: "Contact not found" });
        await storage.createAuditLog(currentUser.id, currentUser.name, "updated", "contact", updated.id, `${updated.name} @ ${match.customerName}`);
        return res.json({ kind: "contact", record: updated, before, customerName: match.customerName, customerId: match.customerId });
      }
    } catch (error: any) {
      console.error("Error applying customer update by id:", error);
      res.status(500).json({ error: error.message || "Failed to apply update" });
    }
  });

  app.post("/api/ai/extract-customer-image", async (req, res) => {
    try {
      const { imageBase64, mimeType } = req.body;
      if (!imageBase64 || !mimeType) {
        return res.status(400).json({ error: "imageBase64 and mimeType are required" });
      }
      const result = await extractCustomerFromImage(imageBase64, mimeType);
      res.json(result);
    } catch (error: any) {
      console.error("Error extracting customer from image:", error);
      res.status(500).json({ error: error.message || "Failed to extract customer data from image" });
    }
  });

  // ── Note Tags ─────────────────────────────────────────────────────────────

  app.get("/api/note-tags", async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      res.json(await storage.getAllNoteTags(cid));
    } catch {
      res.status(500).json({ error: "Failed to fetch note tags" });
    }
  });

  app.post("/api/note-tags", async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const { name, colorCode } = req.body;
      if (!name?.trim()) return res.status(400).json({ error: "Name required" });
      const tag = await storage.createNoteTag({ name: name.trim(), colorCode: colorCode || "#6366f1", companyId: cid });
      res.status(201).json(tag);
    } catch (error: any) {
      res.status(500).json({ error: error.message || "Failed to create tag" });
    }
  });

  app.put("/api/note-tags/:id", async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const id = Number(req.params.id);
      const { name, colorCode } = req.body;
      const tag = await storage.updateNoteTag(id, cid, { ...(name ? { name: name.trim() } : {}), ...(colorCode ? { colorCode } : {}) });
      if (!tag) return res.status(404).json({ error: "Tag not found" });
      res.json(tag);
    } catch (error: any) {
      res.status(500).json({ error: error.message || "Failed to update tag" });
    }
  });

  app.delete("/api/note-tags/:id", async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      await storage.deleteNoteTag(Number(req.params.id), cid);
      res.status(204).end();
    } catch {
      res.status(500).json({ error: "Failed to delete tag" });
    }
  });

  // ── Notes ─────────────────────────────────────────────────────────────────

  app.post("/api/notes", async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const uid: number | undefined = (req as any).currentUser?.id;
      const { rawInput, customerId, reminderAt, tagIds } = req.body;
      if (!rawInput) return res.status(400).json({ error: "Note text is required" });

      const parsed = await processSalesNote(rawInput);

      const note = await storage.createNote({
        title: parsed.title,
        content: parsed.content,
        rawInput,
        customerId: customerId || null,
        reminderAt: reminderAt ? new Date(reminderAt) : null,
        companyId: cid,
        createdBy: uid ?? null,
      }, Array.isArray(tagIds) ? tagIds.map(Number) : []);

      let calendarEvent = null;

      if (parsed.actionItem) {
        calendarEvent = await storage.createCalendarEvent({
          title: parsed.actionItem.title,
          description: parsed.actionItem.description,
          startTime: new Date(parsed.actionItem.scheduledAt),
          customerId: customerId || null,
          noteId: note.id,
          quoteId: null,
          endTime: null,
          briefing: null,
          companyId: cid,
          createdBy: uid ?? null,
        });
      }

      if (reminderAt && !parsed.actionItem) {
        const customer = customerId ? await storage.getCustomer(customerId, cid) : null;
        calendarEvent = await storage.createCalendarEvent({
          title: `Reminder: ${parsed.title}`,
          description: parsed.content,
          startTime: new Date(reminderAt),
          customerId: customerId || null,
          noteId: note.id,
          quoteId: null,
          endTime: null,
          briefing: customer ? `Note reminder linked to ${customer.name}` : null,
          companyId: cid,
          createdBy: uid ?? null,
        });
      } else if (reminderAt && parsed.actionItem) {
        await storage.createCalendarEvent({
          title: `Reminder: ${parsed.title}`,
          description: parsed.content,
          startTime: new Date(reminderAt),
          customerId: customerId || null,
          noteId: note.id,
          quoteId: null,
          endTime: null,
          briefing: null,
          companyId: cid,
          createdBy: uid ?? null,
        });
      }

      res.status(201).json({ note, calendarEvent, parsed });
    } catch (error: any) {
      console.error("Error creating note:", error);
      res.status(500).json({ error: error.message || "Failed to create note" });
    }
  });

  app.put("/api/notes/:id", async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const user = (req as any).currentUser;
      const id = Number(req.params.id);
      if (user) {
        const accessibleUserIds = await resolveAccessibleUserIds(user, "customers", "view");
        const existing = await storage.getNote(id, cid);
        if (!existing) return res.status(404).json({ error: "Note not found" });
        if (!isRecordInScope(accessibleUserIds, existing.createdBy)) {
          return res.status(404).json({ error: "Note not found" });
        }
      }
      const { title, content, customerId, reminderAt, tagIds } = req.body;
      const note = await storage.updateNote(id, cid, {
        ...(title !== undefined ? { title } : {}),
        ...(content !== undefined ? { content } : {}),
        ...(customerId !== undefined ? { customerId: customerId || null } : {}),
        ...(reminderAt !== undefined ? { reminderAt: reminderAt ? new Date(reminderAt) : null } : {}),
      }, Array.isArray(tagIds) ? tagIds.map(Number) : undefined);
      if (!note) return res.status(404).json({ error: "Note not found" });

      if (reminderAt !== undefined) {
        const reminderEvent = await storage.getReminderEventByNoteId(id);
        if (reminderAt) {
          const newStart = new Date(reminderAt);
          const eventTitle = `Reminder: ${note.title}`;
          if (reminderEvent) {
            await storage.updateCalendarEvent(reminderEvent.id, cid, {
              startTime: newStart,
              title: eventTitle,
              customerId: note.customerId,
            });
          } else {
            await storage.createCalendarEvent({
              title: eventTitle,
              description: note.content,
              startTime: newStart,
              customerId: note.customerId,
              noteId: id,
              quoteId: null,
              endTime: null,
              briefing: null,
              companyId: cid,
              createdBy: (req as any).currentUser?.id ?? note.createdBy ?? null,
            });
          }
        } else {
          await storage.deleteReminderEventByNoteId(id);
        }
      }

      res.json(note);
    } catch (error: any) {
      res.status(500).json({ error: error.message || "Failed to update note" });
    }
  });

  app.delete("/api/notes/:id", async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const user = (req as any).currentUser;
      const id = Number(req.params.id);
      if (user) {
        const accessibleUserIds = await resolveAccessibleUserIds(user, "customers", "view");
        const existing = await storage.getNote(id, cid);
        if (!existing) return res.status(404).json({ error: "Note not found" });
        if (!isRecordInScope(accessibleUserIds, existing.createdBy)) {
          return res.status(404).json({ error: "Note not found" });
        }
      }
      await storage.deleteCalendarEventByNoteId(id);
      await storage.deleteNote(id, cid);
      res.status(204).end();
    } catch {
      res.status(500).json({ error: "Failed to delete note" });
    }
  });

  app.get("/api/notes", async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const user = (req as any).currentUser;
      // Reuse the customers view scope: notes belong to customers and are
      // owned by their author. A team-scoped user only sees their team's notes.
      const accessibleUserIds = user
        ? await resolveAccessibleUserIds(user, "customers", "view")
        : null;
      const customerId = req.query.customerId ? Number(req.query.customerId) : null;
      if (customerId) {
        return res.json(await storage.getNotesByCustomer(customerId, cid, accessibleUserIds));
      }
      const filters: { startDate?: Date; endDate?: Date; tagIds?: number[] } = {};
      if (req.query.startDate) filters.startDate = new Date(req.query.startDate as string);
      if (req.query.endDate) {
        const end = new Date(req.query.endDate as string);
        end.setHours(23, 59, 59, 999);
        filters.endDate = end;
      }
      if (req.query.tags) {
        filters.tagIds = (req.query.tags as string).split(",").map(Number).filter(Boolean);
      }
      res.json(await storage.getAllNotes(
        cid,
        Object.keys(filters).length ? filters : undefined,
        accessibleUserIds,
      ));
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch notes" });
    }
  });

  // ── Calendar Events ───────────────────────────────────────────────────────

  app.get("/api/calendar-events", async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const user = (req as any).currentUser;
      const accessibleUserIds = user
        ? await resolveAccessibleUserIds(user, "customers", "view")
        : null;
      const events = await storage.getAllCalendarEvents(cid, accessibleUserIds);
      res.json(events);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch calendar events" });
    }
  });

  app.get("/api/calendar-events/upcoming", async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const user = (req as any).currentUser;
      const accessibleUserIds = user
        ? await resolveAccessibleUserIds(user, "customers", "view")
        : null;
      const hours = req.query.hours ? Number(req.query.hours) : 24;
      const [events, notesWithReminders, estimatesWithDeadline] = await Promise.all([
        storage.getUpcomingCalendarEvents(cid, hours, accessibleUserIds),
        storage.getNotesWithUpcomingReminders(cid, hours, accessibleUserIds),
        storage.getEstimatesWithValidUntil(cid),
      ]);

      const coveredNoteIds = new Set(events.filter(e => e.noteId).map(e => e.noteId!));

      const syntheticEvents = notesWithReminders
        .filter(n => !coveredNoteIds.has(n.id))
        .map(n => ({
          id: -(n.id),
          title: `Reminder: ${n.title}`,
          description: n.content,
          startTime: n.reminderAt!,
          endTime: null,
          customerId: n.customerId,
          noteId: n.id,
          quoteId: null,
          briefing: null,
          createdAt: n.createdAt,
        }));

      const now = new Date();
      const estimateEvents = estimatesWithDeadline.map(est => ({
        id: -(100000 + est.id),
        title: `Estimate Expires: ${est.title} — ${est.clientName}`,
        description: `Status: ${est.status} · Total: ${Number(est.total).toLocaleString()} ${est.currency}`,
        startTime: est.validUntil!,
        endTime: null,
        customerId: est.customerId ?? null,
        noteId: null,
        quoteId: null,
        briefing: null,
        createdAt: est.createdAt,
        estimateId: est.id,
        estimateStatus: est.status,
        isOverdue: est.validUntil! < now,
      }));

      const allEvents = [...events, ...syntheticEvents, ...estimateEvents];

      const enriched = await Promise.all(allEvents.map(async (event) => {
        let customer = null;
        let openQuotes: any[] = [];
        let recentNotes: any[] = [];

        if (event.customerId) {
          customer = await storage.getCustomer(event.customerId, cid);
          const allQuotes = await storage.getAllQuotes(cid);
          openQuotes = allQuotes.filter(q =>
            q.customerId === event.customerId &&
            q.type === "proforma" &&
            !["approved", "rejected"].includes(q.status)
          );
          recentNotes = await storage.getNotesByCustomer(event.customerId, cid);
        }

        let briefing = (event as any).briefing;
        if (!briefing && event.id > 0) {
          try {
            briefing = await generateMeetingBrief(
              event.title,
              new Date(event.startTime),
              customer ?? null,
              openQuotes.map((q: any) => ({ docNumber: q.docNumber ?? null, total: String(q.total), status: q.status })),
              recentNotes.slice(0, 3).map((n: any) => ({ title: n.title, content: n.content })),
            );
          } catch {
            briefing = null;
          }
        }

        return { ...event, customer, openQuotes, recentNotes: recentNotes.slice(0, 3), briefing };
      }));

      enriched.sort((a, b) => new Date(a.startTime).getTime() - new Date(b.startTime).getTime());
      res.json(enriched);
    } catch (error: any) {
      console.error("Error fetching upcoming events:", error);
      res.status(500).json({ error: "Failed to fetch upcoming events" });
    }
  });

  // ── Follow-up Engine ──────────────────────────────────────────────────────

  app.get("/api/dashboard/follow-ups", async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const days = req.query.days ? Number(req.query.days) : 3;
      const overdue = await storage.getOverdueProformas(cid, days);
      res.json(overdue);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch follow-ups" });
    }
  });

  app.post("/api/ai/draft-followup", async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const { quoteId, type } = req.body;
      if (!quoteId) return res.status(400).json({ error: "quoteId is required" });

      const quote = await storage.getQuote(quoteId, cid);
      if (!quote) return res.status(404).json({ error: "Quote not found" });

      if (type !== "email") {
        const { draftFollowUpMessage } = await import("./ai");
        const message = await draftFollowUpMessage(
          {
            docNumber: quote.docNumber,
            total: quote.total,
            currency: quote.currency,
            clientName: quote.clientName,
            createdAt: quote.createdAt.toISOString(),
          },
          "whatsapp",
        );
        return res.json({ message });
      }

      const templateType = "document_send";
      const tpl = await storage.getEmailTemplate(cid, templateType);
      if (!tpl) return res.status(404).json({ error: "Email template not found" });

      const user = await storage.getUserById(req.session.userId!);
      const companyProfile = await storage.getCompanyProfile(cid);
      const docTypeLabel = quote.type === "invoice" ? "Invoice" : "Proforma Invoice";
      const formattedTotal = `${Number(quote.total).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${quote.currency || ""}`.trim();

      const vars: Record<string, string> = {
        ClientName:     quote.clientName || "",
        DocumentType:   docTypeLabel,
        DocumentNumber: quote.docNumber || `#${quote.id}`,
        TotalAmount:    formattedTotal,
        SenderName:     user?.name || "",
        CompanyName:    companyProfile?.companyName || "",
      };

      const subject = parseTemplateVars(tpl.subject, vars);
      const body    = parseTemplateVars(tpl.body, vars);

      res.json({ subject, body });
    } catch (error: any) {
      console.error("Error drafting follow-up:", error);
      res.status(500).json({ error: error.message || "Failed to draft follow-up" });
    }
  });

  // ── Email Templates ───────────────────────────────────────────────────────

  app.get("/api/email-templates/defaults", (req, res) => {
    try {
      const defaults = storage.getEmailTemplateDefaults();
      res.json(defaults);
    } catch {
      res.status(500).json({ error: "Failed to fetch email template defaults" });
    }
  });

  app.get("/api/email-templates", async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const templates = await storage.getAllEmailTemplates(cid);
      res.json(templates);
    } catch {
      res.status(500).json({ error: "Failed to fetch email templates" });
    }
  });

  app.put("/api/email-templates/:type", async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const templateType = req.params.type;
      const { subject, body } = req.body;
      if (!subject || !body) return res.status(400).json({ error: "subject and body are required" });
      const tpl = await storage.upsertEmailTemplate({ templateType, subject, body, companyId: cid });
      res.json(tpl);
    } catch {
      res.status(500).json({ error: "Failed to save email template" });
    }
  });

  // ── Estimates ─────────────────────────────────────────────────────────────

  app.get("/api/estimates", requirePermission("deals", "view"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      await storage.expireOverdueEstimates(cid);
      const scope = (req as any).scope as { accessibleUserIds: number[] | null } | undefined;
      const all = await storage.getAllEstimates(cid, scope?.accessibleUserIds);
      res.json(all);
    } catch { res.status(500).json({ error: "Failed to fetch estimates" }); }
  });

  app.post("/api/estimates", requirePermission("deals", "create"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const { title, clientName, clientEmail, clientPhone, customerId, items, currency, validUntil, notes } = req.body;
      if (!title || !clientName) return res.status(400).json({ error: "Title and client name are required" });
      const itemsArr: { name: string; qty: number; price: number; unit?: string; note?: string }[] = Array.isArray(items) ? items : [];
      const subtotal = itemsArr.reduce((s, i) => s + (Number(i.price) || 0) * (Number(i.qty) || 0), 0);
      const estActor = req.session.userId ? await storage.getUserById(req.session.userId) : null;
      const est = await storage.createEstimate({
        publicId: generatePublicId(),
        title,
        clientName,
        clientEmail: clientEmail || null,
        clientPhone: clientPhone || null,
        customerId: customerId || null,
        items: itemsArr,
        subtotal: subtotal.toFixed(2),
        total: subtotal.toFixed(2),
        currency: currency || "TRY",
        status: "draft",
        validUntil: validUntil ? new Date(validUntil) : null,
        notes: notes || null,
        companyId: cid,
        createdBy: estActor?.id ?? null,
        createdByName: estActor?.name ?? null,
      });
      res.status(201).json(est);
    } catch (e) { console.error(e); res.status(500).json({ error: "Failed to create estimate" }); }
  });

  app.get("/api/estimates/public/:publicId", async (req, res) => {
    const est = await storage.getEstimateByPublicId(req.params.publicId);
    if (!est) return res.status(404).json({ error: "Not found" });
    res.json(est);
  });

  app.get("/api/estimates/:id", requirePermission("deals", "view"), async (req, res) => {
    const cid: number = (req as any).currentUser?.companyId ?? 1;
    const est = await storage.getEstimate(parseInt(req.params.id), cid);
    if (!est) return res.status(404).json({ error: "Not found" });
    if (!isRecordInScope((req as any).scope?.accessibleUserIds, est.createdBy)) {
      return res.status(403).json({ error: "Forbidden by scope" });
    }
    res.json(est);
  });

  app.patch("/api/estimates/:id", requirePermission("deals", "edit"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const id = parseInt(req.params.id);
      const existing = await storage.getEstimate(id, cid);
      if (!existing) return res.status(404).json({ error: "Not found" });
      if (!isRecordInScope((req as any).scope?.accessibleUserIds, existing.createdBy)) {
        return res.status(403).json({ error: "Forbidden by scope" });
      }
      const { title, clientName, clientEmail, clientPhone, customerId, items, currency, status, validUntil, notes } = req.body;
      const itemsArr = Array.isArray(items) ? items : undefined;
      const subtotal = itemsArr ? itemsArr.reduce((s: number, i: any) => s + (Number(i.price) || 0) * (Number(i.qty) || 0), 0) : undefined;
      const updated = await storage.updateEstimate(id, cid, {
        ...(title && { title }),
        ...(clientName && { clientName }),
        ...(clientEmail !== undefined && { clientEmail: clientEmail || null }),
        ...(clientPhone !== undefined && { clientPhone: clientPhone || null }),
        ...(customerId !== undefined && { customerId: customerId || null }),
        ...(itemsArr && { items: itemsArr, subtotal: subtotal!.toFixed(2), total: subtotal!.toFixed(2) }),
        ...(currency && { currency }),
        ...(status && { status }),
        ...(validUntil !== undefined && { validUntil: validUntil ? new Date(validUntil) : null }),
        ...(notes !== undefined && { notes: notes || null }),
      });
      if (!updated) return res.status(404).json({ error: "Not found" });
      res.json(updated);
    } catch (e) { res.status(500).json({ error: "Failed to update estimate" }); }
  });

  app.delete("/api/estimates/:id", requirePermission("deals", "delete"), async (req, res) => {
    const cid: number = (req as any).currentUser?.companyId ?? 1;
    const id = parseInt(req.params.id);
    const existing = await storage.getEstimate(id, cid);
    if (!existing) return res.status(404).json({ error: "Not found" });
    if (!isRecordInScope((req as any).scope?.accessibleUserIds, existing.createdBy)) {
      return res.status(403).json({ error: "Forbidden by scope" });
    }
    await storage.deleteEstimate(id, cid);
    res.status(204).send();
  });

  app.post("/api/estimates/:id/convert", requirePermission("deals", "edit"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const estimateId = parseInt(req.params.id);
      const existing = await storage.getEstimate(estimateId, cid);
      if (!existing) return res.status(404).json({ error: "Not found" });
      if (!isRecordInScope((req as any).scope?.accessibleUserIds, existing.createdBy)) {
        return res.status(403).json({ error: "Forbidden by scope" });
      }
      const allDeals = await storage.getAllPipelineDeals(cid);
      const linked = allDeals.filter(d => d.estimateId === estimateId);
      for (const deal of linked) {
        await storage.deletePipelineDeal(deal.id, cid);
      }
      await storage.deleteEstimate(estimateId, cid);
      res.json({ ok: true });
    } catch (err: any) {
      console.error("Error converting estimate:", err);
      res.status(500).json({ error: "Failed to convert estimate" });
    }
  });

  // ── Pipeline ──────────────────────────────────────────────────────────────

  app.get("/api/pipeline/stages", requirePermission("pipeline", "view"), async (req, res) => {
    const cid: number = (req as any).currentUser?.companyId ?? 1;
    res.json(await storage.getAllPipelineStages(cid));
  });

  app.post("/api/pipeline/stages", requirePermission("pipeline", "create"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const { name, color, sortOrder } = req.body;
      if (!name || !name.trim()) return res.status(400).json({ error: "Stage name is required" });
      const stage = await storage.createPipelineStage({
        name: name.trim(),
        color: color || "blue",
        sortOrder: sortOrder ?? 0,
        companyId: cid,
      });
      res.json(stage);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.patch("/api/pipeline/stages/:id", requirePermission("pipeline", "edit"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const id = Number(req.params.id);
      const { name, color, sortOrder } = req.body;
      const updates: Record<string, any> = {};
      if (name !== undefined) updates.name = name.trim();
      if (color !== undefined) updates.color = color;
      if (sortOrder !== undefined) updates.sortOrder = sortOrder;
      const stage = await storage.updatePipelineStage(id, cid, updates);
      if (!stage) return res.status(404).json({ error: "Stage not found" });
      res.json(stage);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.delete("/api/pipeline/stages/:id", requirePermission("pipeline", "delete"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const id = Number(req.params.id);
      const deals = await storage.getAllPipelineDeals(cid);
      const hasDeals = deals.some((d) => d.stageId === id);
      if (hasDeals) return res.status(400).json({ error: "Cannot delete a stage that has active deals. Move or delete those deals first." });
      await storage.deletePipelineStage(id, cid);
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get("/api/pipeline/deals", requirePermission("pipeline", "view"), async (req, res) => {
    const cid: number = (req as any).currentUser?.companyId ?? 1;
    res.json(await storage.getAllPipelineDeals(cid));
  });

  app.post("/api/pipeline/deals", requirePermission("pipeline", "create"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const { title, value, currency, stageId, customerId, contactName, expectedCloseDate, notes, quoteId, estimateId } = req.body;
      if (!title || !stageId) return res.status(400).json({ error: "Title and stageId are required" });
      const deal = await storage.createPipelineDeal({
        title,
        value: value !== undefined ? String(value) : "0",
        currency: currency || "TRY",
        stageId: Number(stageId),
        customerId: customerId || null,
        contactName: contactName || null,
        expectedCloseDate: expectedCloseDate ? new Date(expectedCloseDate) : null,
        notes: notes || null,
        status: "open",
        sortOrder: 0,
        quoteId: quoteId ? Number(quoteId) : null,
        estimateId: estimateId ? Number(estimateId) : null,
        companyId: cid,
      });
      res.status(201).json(deal);
    } catch (e) { console.error(e); res.status(500).json({ error: "Failed to create deal" }); }
  });

  app.patch("/api/pipeline/deals/:id", requirePermission("pipeline", "edit"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const id = parseInt(req.params.id);
      const { title, value, currency, stageId, customerId, contactName, expectedCloseDate, notes, status, quoteId, estimateId } = req.body;
      const updated = await storage.updatePipelineDeal(id, cid, {
        ...(title && { title }),
        ...(value !== undefined && { value: String(value) }),
        ...(currency && { currency }),
        ...(stageId !== undefined && { stageId: Number(stageId) }),
        ...(customerId !== undefined && { customerId: customerId || null }),
        ...(contactName !== undefined && { contactName: contactName || null }),
        ...(expectedCloseDate !== undefined && { expectedCloseDate: expectedCloseDate ? new Date(expectedCloseDate) : null }),
        ...(notes !== undefined && { notes: notes || null }),
        ...(status && { status }),
        ...(quoteId !== undefined && { quoteId: quoteId ? Number(quoteId) : null }),
        ...(estimateId !== undefined && { estimateId: estimateId ? Number(estimateId) : null }),
      });
      if (!updated) return res.status(404).json({ error: "Not found" });
      res.json(updated);
    } catch (e) { res.status(500).json({ error: "Failed to update deal" }); }
  });

  app.delete("/api/pipeline/deals/:id", requirePermission("pipeline", "delete"), async (req, res) => {
    const cid: number = (req as any).currentUser?.companyId ?? 1;
    await storage.deletePipelineDeal(parseInt(req.params.id), cid);
    res.status(204).send();
  });

  // ── SMTP Profile ──────────────────────────────────────────────────────────

  app.get("/api/profile/smtp", async (req, res) => {
    try {
      const user = await storage.getUserById(req.session.userId!);
      if (!user) return res.status(404).json({ error: "User not found" });
      res.json({
        smtpHost: user.smtpHost || "",
        smtpPort: user.smtpPort || 587,
        smtpUser: user.smtpUser || "",
        smtpFrom: user.smtpFrom || "",
        smtpPassSet: !!(user.smtpPass),
        emailSignature: user.emailSignature || "",
      });
    } catch (e: any) {
      res.status(500).json({ error: "Failed to get SMTP settings" });
    }
  });

  app.patch("/api/profile/smtp", async (req, res) => {
    try {
      const { smtpHost, smtpPort, smtpUser, smtpPass, smtpFrom, emailSignature } = req.body;
      const user = await storage.getUserById(req.session.userId!);
      if (!user) return res.status(404).json({ error: "User not found" });
      const updates: any = {
        smtpHost: smtpHost || null,
        smtpPort: smtpPort ? Number(smtpPort) : null,
        smtpUser: smtpUser || null,
        smtpFrom: smtpFrom || null,
        emailSignature: emailSignature || null,
      };
      if (smtpPass) updates.smtpPass = smtpPass;
      await storage.updateUser(req.session.userId!, updates);
      res.json({ success: true });
    } catch (e: any) {
      res.status(500).json({ error: "Failed to save SMTP settings" });
    }
  });

  app.post("/api/profile/smtp/test", async (req, res) => {
    try {
      const user = await storage.getUserById(req.session.userId!);
      if (!user) return res.status(404).json({ error: "User not found" });
      await testSmtpConnection(user);
      res.json({ success: true });
    } catch (e: any) {
      console.error("SMTP test error:", e);
      const timeoutCodes = ["ETIMEDOUT", "ESOCKET", "ECONNREFUSED", "ENOTFOUND"];
      const isTimeout = timeoutCodes.includes(e.code) || /timeout/i.test(e.message || "");
      const userMessage = isTimeout
        ? "Connection timeout — check your SMTP host and port"
        : e.message || "Failed to send test email";
      res.status(500).json({ error: userMessage });
    }
  });

  // ── Send Quote by Email ───────────────────────────────────────────────────

  app.post("/api/quotes/:id/send-email", requireDealOrInvoice("edit"), async (req, res) => {
    try {
      const cid: number = (req as any).currentUser?.companyId ?? 1;
      const quoteId = parseInt(req.params.id);
      const { recipientEmail, subject, htmlBody, bcc } = req.body;
      if (!recipientEmail || !subject || !htmlBody) {
        return res.status(400).json({ error: "recipientEmail, subject, and htmlBody are required" });
      }

      const user = await storage.getUserById(req.session.userId!);
      if (!user) return res.status(404).json({ error: "User not found" });

      const quote = await storage.getQuote(quoteId, cid);
      if (!quote) return res.status(404).json({ error: "Quote not found" });
      if (!isRecordInScope((req as any).scope?.accessibleUserIds, quote.createdBy)) {
        return res.status(403).json({ error: "Forbidden by scope" });
      }

      const companyProfile = await storage.getCompanyProfile(cid);
      let bankAccount = null;
      if (quote.bankAccountId) {
        bankAccount = await storage.getBankAccount(quote.bankAccountId, cid);
      }
      if (!bankAccount) {
        const defaultBank = await storage.getDefaultBankAccount(cid);
        bankAccount = defaultBank ?? null;
      }

      function enrichAddrFromCustomer(existing: any, cust: any) {
        return {
          name: existing.name || cust.name || "",
          contactPerson: existing.contactPerson || cust.contactPerson || "",
          address: existing.address || cust.address || "",
          city: existing.city || cust.city || "",
          country: existing.country || cust.country || "",
          postalCode: existing.postalCode || cust.postalCode || "",
          phone: existing.phone || cust.phone || "",
          email: existing.email || cust.email || "",
        };
      }

      let pdfQuote = quote;
      let resolvedCustomer: any = null;

      if (quote.customerId) {
        resolvedCustomer = await storage.getCustomer(quote.customerId, cid);
      } else if (quote.clientName) {
        const allCustomers = await storage.getAllCustomers(cid);
        resolvedCustomer = allCustomers.find(
          c => c.name.trim().toLowerCase() === quote.clientName!.trim().toLowerCase()
        ) || null;
      }

      if (resolvedCustomer) {
        const existingBillTo = (quote.billTo as any) || {};
        const existingShipTo = (quote.shipTo as any) || {};
        const enrichedBillTo = enrichAddrFromCustomer(existingBillTo, resolvedCustomer);
        const enrichedShipTo = enrichAddrFromCustomer(existingShipTo, resolvedCustomer);
        pdfQuote = { ...quote, billTo: enrichedBillTo, shipTo: enrichedShipTo };
      } else if (quote.clientName) {
        const existingBillTo = (quote.billTo as any) || {};
        if (!existingBillTo.name) {
          pdfQuote = { ...quote, billTo: { ...existingBillTo, name: quote.clientName } };
        }
      }

      const pdfBuffer = await generateQuotePdf(pdfQuote, companyProfile ?? null, bankAccount ?? null);
      const docNum = quote.docNumber || `doc-${quote.id}`;
      const pdfFilename = `${docNum.replace(/[^a-zA-Z0-9-_]/g, "_")}.pdf`;

      await sendQuoteByEmail(user, {
        recipientEmail,
        subject,
        htmlBody,
        pdfBuffer,
        pdfFilename,
        ...(bcc ? { bcc } : {}),
      });

      await storage.createAuditLog(
        req.session.userId!,
        user.name,
        "send_email",
        "quote",
        quoteId,
        quote.docNumber || `Quote #${quoteId}`,
      );

      res.json({ success: true });
    } catch (e: any) {
      console.error("Error sending email:", e);
      res.status(500).json({ error: e.message || "Failed to send email" });
    }
  });

  // ── Dashboard ─────────────────────────────────────────────────────────────

  app.get("/api/dashboard/stats", async (req, res) => {
    try {
      const user = (req as any).currentUser;
      if (!user) return res.status(401).json({ error: "Not authenticated" });
      const cid: number = user.companyId ?? 1;
      const [allQuotes, lowStockProducts, pipelineStages, pipelineDeals, estimates] = await Promise.all([
        storage.getAllQuotes(cid),
        storage.getLowStockProducts(cid),
        storage.getAllPipelineStages(cid),
        storage.getAllPipelineDeals(cid),
        storage.getAllEstimates(cid),
      ]);
      // Apply per-type RBAC scope to docs so a Sales Rep doesn't see other
      // reps' rows on the dashboard (counts AND recent lists), and per-row
      // FLS so cost columns are masked for roles without unit_cost grant.
      const access = await viewAccessByType(user);
      const visibleQuotes = allQuotes.filter((q: any) => quoteRowAllowed(q, access));
      for (const q of visibleQuotes) {
        await applyFls(user, moduleForType(q.type), q);
      }

      // Recompute aggregate stats from the post-scope set so totals/counts
      // reflect ONLY rows the caller is allowed to see (fixes leakage of
      // peer reps' approved/pending volumes when scope is owner/team).
      const byStatus = (s: string) => visibleQuotes.filter((q: any) => q.status === s);
      const sumVal = (arr: any[]) => arr.reduce((s: number, q: any) => s + Number(q.total || 0), 0);
      const draft = byStatus("draft");
      const sent = byStatus("sent");
      const viewed = byStatus("viewed");
      const approved = byStatus("approved");
      const rejected = byStatus("rejected");
      const total = visibleQuotes.length;
      const pending = draft.length + sent.length + viewed.length;
      const decided = approved.length + rejected.length;
      const approvalRate = decided > 0 ? Math.round((approved.length / decided) * 100) : 0;
      const stats = {
        total,
        pending,
        approved: approved.length,
        rejected: rejected.length,
        approvalRate,
        draftCount: draft.length,
        sentCount: sent.length,
        viewedCount: viewed.length,
        approvedCount: approved.length,
        rejectedCount: rejected.length,
        approvedValue: sumVal(approved),
        pendingValue: sumVal([...draft, ...sent, ...viewed]),
      };

      const recentQuotes = visibleQuotes.slice(0, 8);
      const recentApproved = approved.slice(0, 5);
      const now = new Date();
      const in7days = new Date(now.getTime() + 7 * 86400000);
      const expiringEstimates = estimates.filter(e =>
        e.validUntil && e.status !== "expired" && e.status !== "accepted" &&
        new Date(e.validUntil) >= now && new Date(e.validUntil) <= in7days
      ).length;
      res.json({ ...stats, recentQuotes, recentApproved, lowStockProducts, pipelineStages, pipelineDeals, expiringEstimates });
    } catch (error) {
      console.error("Error fetching stats:", error);
      res.status(500).json({ error: "Failed to fetch dashboard stats" });
    }
  });

  // ── Transactions ──────────────────────────────────────────────────────────

  app.get("/api/transactions", requirePermission("finance", "view"), async (req, res) => {
    try {
      const user = (req as any).currentUser;
      if (!user?.companyId) return res.status(403).json({ error: "No company associated with user" });
      const cid: number = user.companyId;
      const rawLimit = parseInt(String(req.query.limit ?? "50"), 10);
      const offset = parseInt(String(req.query.offset ?? "0"), 10);
      if (isNaN(rawLimit) || rawLimit < 1) return res.status(400).json({ error: "Invalid limit parameter" });
      if (isNaN(offset) || offset < 0) return res.status(400).json({ error: "Invalid offset parameter" });
      const limit = Math.min(rawLimit, 200);
      const txs = await storage.getTransactionsByCompany(cid, limit, offset);
      res.json(txs);
    } catch (error) {
      console.error("Error fetching transactions:", error);
      res.status(500).json({ error: "Failed to fetch transactions" });
    }
  });

  app.get("/api/customers/:id/transactions", requirePermission("finance", "view"), async (req, res) => {
    try {
      const user = (req as any).currentUser;
      if (!user?.companyId) return res.status(403).json({ error: "No company associated with user" });
      const cid: number = user.companyId;
      const customerId = parseInt(req.params.id, 10);
      if (isNaN(customerId) || customerId < 1) return res.status(400).json({ error: "Invalid customer id" });
      const txs = await storage.getTransactionsByCustomer(customerId, cid);
      res.json(txs);
    } catch (error) {
      console.error("Error fetching customer transactions:", error);
      res.status(500).json({ error: "Failed to fetch customer transactions" });
    }
  });

  const paymentBodySchema = z.object({
    customerId: z.number(),
    amount: z.number().positive(),
    currency: z.string().length(3),
    bankAccountId: z.number(),
    documentId: z.number().optional(),
    notes: z.string().optional(),
    date: z.string().optional().refine(v => !v || !isNaN(new Date(v).getTime()), { message: "Invalid date" }),
  });

  app.post("/api/transactions/payment", requirePermission("finance", "create"), async (req, res) => {
    try {
      const user = (req as any).currentUser;
      if (!user?.companyId) return res.status(403).json({ error: "No company associated with user" });
      const cid: number = user.companyId;
      const parsed = paymentBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid payment data", details: parsed.error.flatten() });
      }
      const { customerId, amount, currency, bankAccountId, documentId, notes, date } = parsed.data;
      const tx = await storage.processPayment({
        companyId: cid,
        customerId,
        amount,
        currency,
        bankAccountId,
        documentId,
        notes,
        date: date ? new Date(date) : undefined,
      });
      res.status(201).json(tx);
    } catch (error: any) {
      console.error("Error processing payment:", error);
      if (error.message?.includes("not found for company")) {
        return res.status(403).json({ error: error.message });
      }
      res.status(500).json({ error: "Failed to process payment" });
    }
  });

  const refundBodySchema = z.object({
    customerId: z.number(),
    amount: z.number().positive(),
    currency: z.string().length(3),
    bankAccountId: z.number(),
    documentId: z.number().optional(),
    notes: z.string().optional(),
    date: z.string().optional().refine(v => !v || !isNaN(new Date(v).getTime()), { message: "Invalid date" }),
  });

  app.post("/api/transactions/refund", requirePermission("finance", "create"), async (req, res) => {
    try {
      const user = (req as any).currentUser;
      if (!user?.companyId) return res.status(403).json({ error: "No company associated with user" });
      const cid: number = user.companyId;
      const parsed = refundBodySchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid refund data", details: parsed.error.flatten() });
      }
      const { customerId, amount, currency, bankAccountId, documentId, notes, date } = parsed.data;
      const tx = await storage.processRefund({
        companyId: cid,
        customerId,
        amount,
        currency,
        bankAccountId,
        documentId,
        notes,
        date: date ? new Date(date) : undefined,
      });
      res.status(201).json(tx);
    } catch (error: any) {
      console.error("Error processing refund:", error);
      if (error.message?.includes("not found for company")) {
        return res.status(403).json({ error: error.message });
      }
      res.status(500).json({ error: "Failed to process refund" });
    }
  });

  app.delete("/api/transactions/:id", requirePermission("finance", "delete"), async (req, res) => {
    try {
      const user = (req as any).currentUser;
      if (!user?.companyId) return res.status(403).json({ error: "No company associated with user" });
      const cid: number = user.companyId;
      const id = parseInt(req.params.id, 10);
      if (isNaN(id) || id < 1) return res.status(400).json({ error: "Invalid transaction id" });
      await storage.deleteTransaction(id, cid);
      res.json({ ok: true });
    } catch (error: any) {
      console.error("Error deleting transaction:", error);
      if (error.message === "Transaction not found") {
        return res.status(404).json({ error: error.message });
      }
      if (error.message?.includes("Only PAYMENT_RECEIVED")) {
        return res.status(400).json({ error: error.message });
      }
      res.status(500).json({ error: "Failed to delete transaction" });
    }
  });

  return httpServer;
}
