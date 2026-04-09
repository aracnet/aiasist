import type { Express, Request, Response, NextFunction } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { generateQuoteFromPrompt, getSmartSuggestions, processChatMessage, processSalesNote, generateMeetingBrief, draftFollowUpMessage, extractCustomerFromImage } from "./ai";
import { randomBytes } from "crypto";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { insertProductSchema, insertBankAccountSchema, insertCustomerSchema, insertCompanyProfileSchema, insertAppSettingsSchema } from "@shared/schema";
import { sendQuoteByEmail, testSmtpConnection } from "./email";
import { generateQuotePdf } from "./pdf";

function requireAuth(req: Request, res: Response, next: NextFunction) {
  if (!req.session.userId) {
    return res.status(401).json({ error: "Not authenticated" });
  }
  next();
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

async function generateDocNumber(type: string): Promise<string> {
  const today = new Date();
  const dateStr = today.toISOString().slice(0, 10).replace(/-/g, "");
  const docType = type === "invoice" ? "INV" : "PRF";
  const prefix = type === "invoice" ? "I" : "PI";
  const seq = await storage.getNextDocumentSequence(docType, dateStr);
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

// ── Template variable parser ──────────────────────────────────────────────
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

  // Seed default email templates on startup
  await storage.seedEmailTemplates();

  // ── Auth ──

  const VALID_ROLES = ["owner", "sales_manager", "logistics", "viewer"];

  function requireAuth(req: any, res: any, next: any) {
    if (!req.session.userId) return res.status(401).json({ error: "Not authenticated" });
    next();
  }

  async function requireRole(roles: string[], req: any, res: any, next: any) {
    if (!req.session.userId) return res.status(401).json({ error: "Not authenticated" });
    const user = await storage.getUserById(req.session.userId);
    if (!user) return res.status(401).json({ error: "User not found" });
    const userRole = user.role ?? "user";
    if (!roles.includes(userRole)) return res.status(403).json({ error: "Insufficient permissions" });
    (req as any).currentUser = user;
    next();
  }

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

      let role = "viewer";
      const userCount = await storage.countUsers();
      if (userCount === 0) {
        role = "owner";
      } else if (inviteToken) {
        const invite = await storage.getInviteToken(inviteToken);
        if (invite && !invite.used && invite.expiresAt > new Date() && invite.email === email.toLowerCase()) {
          role = invite.role;
          await storage.markInviteTokenUsed(inviteToken);
        }
      }

      const hashedPassword = await bcrypt.hash(password, 10);
      const user = await storage.createUser({ email: email.toLowerCase(), password: hashedPassword, name, role });
      req.session.userId = user.id;
      res.status(201).json({ id: user.id, email: user.email, name: user.name, role: user.role });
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
      req.session.userId = user.id;
      res.json({ id: user.id, email: user.email, name: user.name, role: user.role });
    } catch (error) {
      console.error("Login error:", error);
      res.status(500).json({ error: "Login failed" });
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
    res.json({ id: user.id, email: user.email, name: user.name, role: user.role ?? "viewer" });
  });

  app.get("/api/auth/invite/:token", async (req, res) => {
    const invite = await storage.getInviteToken(req.params.token);
    if (!invite || invite.used || invite.expiresAt < new Date()) {
      return res.status(404).json({ error: "Invite link is invalid or has expired" });
    }
    res.json({ email: invite.email, role: invite.role });
  });

  // ── Admin Routes (owner only) ──

  app.get("/api/admin/users", (req, res, next) => requireRole(["owner"], req, res, next), async (req, res) => {
    const allUsers = await storage.getAllUsers();
    res.json(allUsers.map(u => ({ id: u.id, email: u.email, name: u.name, role: u.role ?? "viewer", createdAt: u.createdAt })));
  });

  app.patch("/api/admin/users/:id/role", (req, res, next) => requireRole(["owner"], req, res, next), async (req, res) => {
    const id = parseInt(req.params.id);
    const { role } = req.body;
    if (!VALID_ROLES.includes(role)) return res.status(400).json({ error: "Invalid role" });
    const currentUser = (req as any).currentUser;
    if (id === currentUser.id) return res.status(400).json({ error: "Cannot change your own role" });
    const updated = await storage.updateUserRole(id, role);
    if (!updated) return res.status(404).json({ error: "User not found" });
    await storage.createAuditLog(currentUser.id, currentUser.name, "role_changed", "user", id, updated.email);
    res.json({ id: updated.id, email: updated.email, name: updated.name, role: updated.role });
  });

  app.delete("/api/admin/users/:id", (req, res, next) => requireRole(["owner"], req, res, next), async (req, res) => {
    const id = parseInt(req.params.id);
    const currentUser = (req as any).currentUser;
    if (id === currentUser.id) return res.status(400).json({ error: "Cannot remove yourself" });
    const target = await storage.getUserById(id);
    if (!target) return res.status(404).json({ error: "User not found" });
    await storage.deleteUser(id);
    await storage.createAuditLog(currentUser.id, currentUser.name, "user_removed", "user", id, target.email);
    res.json({ ok: true });
  });

  app.post("/api/admin/invites", (req, res, next) => requireRole(["owner"], req, res, next), async (req, res) => {
    const { email, role } = req.body;
    if (!email) return res.status(400).json({ error: "Email is required" });
    if (!VALID_ROLES.includes(role)) return res.status(400).json({ error: "Invalid role" });
    const currentUser = (req as any).currentUser;
    const invite = await storage.createInviteToken(email, role, currentUser.id);
    await storage.createAuditLog(currentUser.id, currentUser.name, "invite_sent", "user", null, email);
    res.json({ token: invite.token, email: invite.email, role: invite.role, expiresAt: invite.expiresAt });
  });

  app.get("/api/admin/invites", (req, res, next) => requireRole(["owner"], req, res, next), async (req, res) => {
    const invites = await storage.getActiveInvites();
    res.json(invites);
  });

  app.get("/api/admin/audit-logs", (req, res, next) => requireRole(["owner"], req, res, next), async (req, res) => {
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

  // Protect all /api routes except auth and public quote endpoints
  app.use("/api", (req, res, next) => {
    if (req.path.startsWith("/auth/") || req.path.startsWith("/quotes/public/")) {
      return next();
    }
    requireAuth(req, res, next);
  });

  // ── App Settings ──

  app.get("/api/settings", async (_req, res) => {
    try {
      const settings = await storage.getAppSettings();
      res.json(settings || {
        taxTypes: ["KDV %1", "KDV %10", "KDV %18", "KDV %20", "Stopaj %10", "Stopaj %20", "Tax Free"],
        defaultCurrency: "TRY",
        productTags: [],
        customerTags: [],
      });
    } catch (error) {
      console.error("Error fetching settings:", error);
      res.status(500).json({ error: "Failed to fetch settings" });
    }
  });

  app.post("/api/settings", async (req, res) => {
    try {
      const parsed = insertAppSettingsSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid settings data", details: parsed.error.flatten() });
      }
      const settings = await storage.upsertAppSettings(parsed.data);
      res.json(settings);
    } catch (error) {
      console.error("Error saving settings:", error);
      res.status(500).json({ error: "Failed to save settings" });
    }
  });

  // ── Company Profile ──

  app.get("/api/profile", async (_req, res) => {
    try {
      const profile = await storage.getCompanyProfile();
      res.json(profile || null);
    } catch (error) {
      console.error("Error fetching profile:", error);
      res.status(500).json({ error: "Failed to fetch profile" });
    }
  });

  app.post("/api/profile", async (req, res) => {
    try {
      const parsed = insertCompanyProfileSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid profile data", details: parsed.error.flatten() });
      }
      const profile = await storage.upsertCompanyProfile(parsed.data);
      res.json(profile);
    } catch (error) {
      console.error("Error saving profile:", error);
      res.status(500).json({ error: "Failed to save profile" });
    }
  });

  // ── Customers ──

  app.get("/api/customers", async (_req, res) => {
    try {
      const all = await storage.getAllCustomers();
      res.json(all);
    } catch (error) {
      console.error("Error fetching customers:", error);
      res.status(500).json({ error: "Failed to fetch customers" });
    }
  });

  app.get("/api/customers/search", async (req, res) => {
    try {
      const q = (req.query.q as string) || "";
      const results = await storage.searchCustomers(q);
      res.json(results);
    } catch (error) {
      console.error("Error searching customers:", error);
      res.status(500).json({ error: "Failed to search customers" });
    }
  });

  app.get("/api/customers/document-counts", requireAuth, async (_req, res) => {
    try {
      const counts = await storage.getCustomerDocumentCounts();
      res.json(counts);
    } catch (error) {
      console.error("Error getting customer document counts:", error);
      res.status(500).json({ error: "Failed to get document counts" });
    }
  });

  app.post("/api/customers", async (req, res) => {
    try {
      const parsed = insertCustomerSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid customer data", details: parsed.error.flatten() });
      }
      const customer = await storage.createCustomer(parsed.data);
      res.status(201).json(customer);
    } catch (error) {
      console.error("Error creating customer:", error);
      res.status(500).json({ error: "Failed to create customer" });
    }
  });

  app.get("/api/customers/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const customer = await storage.getCustomer(id);
      if (!customer) return res.status(404).json({ error: "Customer not found" });
      res.json(customer);
    } catch (error) {
      console.error("Error fetching customer:", error);
      res.status(500).json({ error: "Failed to fetch customer" });
    }
  });

  app.patch("/api/customers/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const parsed = insertCustomerSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid customer data", details: parsed.error.flatten() });
      }
      const customer = await storage.updateCustomer(id, parsed.data);
      if (!customer) return res.status(404).json({ error: "Customer not found" });
      res.json(customer);
    } catch (error) {
      console.error("Error updating customer:", error);
      res.status(500).json({ error: "Failed to update customer" });
    }
  });

  app.delete("/api/customers/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      await storage.deleteCustomer(id);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting customer:", error);
      res.status(500).json({ error: "Failed to delete customer" });
    }
  });

  // ── Contact Persons ──

  app.get("/api/customers/:id/contacts", async (req, res) => {
    try {
      const customerId = parseInt(req.params.id);
      const contacts = await storage.getContactPersonsByCustomer(customerId);
      res.json(contacts);
    } catch (error) {
      console.error("Error fetching contacts:", error);
      res.status(500).json({ error: "Failed to fetch contacts" });
    }
  });

  app.post("/api/customers/:id/contacts", async (req, res) => {
    try {
      const customerId = parseInt(req.params.id);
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

  app.patch("/api/customers/:id/contacts/:cid", async (req, res) => {
    try {
      const contactId = parseInt(req.params.cid);
      const { name, title, email, phone } = req.body;
      const updates: any = {};
      if (name !== undefined) updates.name = name;
      if (title !== undefined) updates.title = title;
      if (email !== undefined) updates.email = email;
      if (phone !== undefined) updates.phone = phone;
      const contact = await storage.updateContactPerson(contactId, updates);
      if (!contact) return res.status(404).json({ error: "Contact not found" });
      res.json(contact);
    } catch (error) {
      console.error("Error updating contact:", error);
      res.status(500).json({ error: "Failed to update contact" });
    }
  });

  app.delete("/api/customers/:id/contacts/:cid", async (req, res) => {
    try {
      const contactId = parseInt(req.params.cid);
      await storage.deleteContactPerson(contactId);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting contact:", error);
      res.status(500).json({ error: "Failed to delete contact" });
    }
  });

  // ── Quotes ──

  app.get("/api/quotes", async (req, res) => {
    try {
      const sortBy = req.query.sortBy as string | undefined;
      const order = req.query.order as string | undefined;
      const customerIdFilter = req.query.customerId ? Number(req.query.customerId) : undefined;
      let allQuotes = await storage.getAllQuotes(sortBy, order);
      if (customerIdFilter) {
        allQuotes = allQuotes.filter((q: any) => q.customerId === customerIdFilter);
      }
      res.json(allQuotes);
    } catch (error) {
      console.error("Error fetching quotes:", error);
      res.status(500).json({ error: "Failed to fetch quotes" });
    }
  });

  app.post("/api/quotes", async (req, res) => {
    try {
      const parsed = createQuoteBody.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid quote data", details: parsed.error.flatten() });
      }
      const { clientName, clientEmail, clientPhone, customerId, billTo, shipTo, items, discount, discountType, currency, type, notes, status, bankAccountId, deliveryTerms, paymentTerms, deliveryDate, docNumber: reqDocNumber } = parsed.data;

      const { subtotal, taxTotal, total } = calculateQuoteTotals(items, discount, discountType);

      let resolvedBankId = bankAccountId;
      if (bankAccountId === undefined) {
        const defaultBank = await storage.getDefaultBankAccount();
        if (defaultBank) resolvedBankId = defaultBank.id;
      }

      const resolvedType = type || "proforma";
      const autoDocNumber = reqDocNumber || await generateDocNumber(resolvedType);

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
      });

      if (req.session.userId) {
        const actor = await storage.getUserById(req.session.userId);
        await storage.createAuditLog(actor?.id ?? null, actor?.name ?? null, "created", resolvedType, quote.id, `${autoDocNumber} — ${clientName}`);
      }

      // Auto-create pipeline deal in "Proposal Prepared" stage if it exists
      try {
        const allStages = await storage.getAllPipelineStages();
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
          });
        }
      } catch (_pipelineErr) {
        // Non-critical: don't fail quote creation if pipeline deal creation fails
      }

      res.status(201).json(quote);
    } catch (error) {
      console.error("Error creating quote:", error);
      res.status(500).json({ error: "Failed to create quote" });
    }
  });

  app.get("/api/quotes/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const quote = await storage.getQuote(id);
      if (!quote) return res.status(404).json({ error: "Quote not found" });

      const views = await storage.getQuoteViews(id);
      let bankAccount = null;
      if (quote.bankAccountId) {
        bankAccount = await storage.getBankAccount(quote.bankAccountId);
      }

      // Resolve customer for address enrichment (used in PDF/print views)
      let customer = null;
      if (quote.customerId) {
        customer = await storage.getCustomer(quote.customerId);
      } else if (quote.clientName) {
        const allCustomers = await storage.getAllCustomers();
        customer = allCustomers.find(
          c => c.name.trim().toLowerCase() === quote.clientName!.trim().toLowerCase()
        ) || null;
      }

      res.json({ ...quote, views, bankAccount, customer: customer || null });
    } catch (error) {
      console.error("Error fetching quote:", error);
      res.status(500).json({ error: "Failed to fetch quote" });
    }
  });

  app.patch("/api/quotes/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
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

      const quote = await storage.updateQuote(id, updateData);
      if (!quote) return res.status(404).json({ error: "Quote not found" });

      res.json(quote);
    } catch (error) {
      console.error("Error updating quote:", error);
      res.status(500).json({ error: "Failed to update quote" });
    }
  });

  app.delete("/api/quotes/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const toDelete = await storage.getQuote(id);
      await storage.deleteQuote(id);
      if (req.session.userId && toDelete) {
        const actor = await storage.getUserById(req.session.userId);
        await storage.createAuditLog(actor?.id ?? null, actor?.name ?? null, "deleted", toDelete.type, id, `${toDelete.docNumber} — ${toDelete.clientName}`);
      }
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting quote:", error);
      res.status(500).json({ error: "Failed to delete quote" });
    }
  });

  app.post("/api/quotes/:id/convert-to-invoice", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const quote = await storage.getQuote(id);
      if (!quote) return res.status(404).json({ error: "Document not found" });
      if (quote.type === "invoice") return res.status(400).json({ error: "Already an invoice" });
      const invoiceNumber = await generateDocNumber("invoice");
      const updated = await storage.updateQuote(id, { type: "invoice", docNumber: invoiceNumber });
      if (req.session.userId) {
        const actor = await storage.getUserById(req.session.userId);
        await storage.createAuditLog(actor?.id ?? null, actor?.name ?? null, "converted", "invoice", id, `${invoiceNumber} — ${quote.clientName}`);
      }
      res.json(updated);
    } catch (error) {
      console.error("Error converting to invoice:", error);
      res.status(500).json({ error: "Failed to convert to invoice" });
    }
  });

  app.post("/api/quotes/:id/duplicate", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const original = await storage.getQuote(id);
      if (!original) return res.status(404).json({ error: "Document not found" });
      const newPublicId = generatePublicId();
      const newDocNumber = await generateDocNumber(original.type);
      const duplicate = await storage.duplicateQuote(id, newPublicId, newDocNumber);
      res.status(201).json(duplicate);
    } catch (error) {
      console.error("Error duplicating quote:", error);
      res.status(500).json({ error: "Failed to duplicate document" });
    }
  });

  app.get("/api/quotes/:id/comments", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const search = req.query.search as string | undefined;
      const comments = await storage.getQuoteComments(id, search);
      res.json(comments);
    } catch (error) {
      console.error("Error fetching comments:", error);
      res.status(500).json({ error: "Failed to fetch comments" });
    }
  });

  app.post("/api/quotes/:id/comments", async (req, res) => {
    try {
      const quoteId = parseInt(req.params.id);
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

  app.delete("/api/quotes/:id/comments/:commentId", async (req, res) => {
    try {
      const quoteId = parseInt(req.params.id);
      const commentId = parseInt(req.params.commentId);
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

  app.get("/api/quotes/public/:publicId", async (req, res) => {
    try {
      const quote = await storage.getQuoteByPublicId(req.params.publicId);
      if (!quote) return res.status(404).json({ error: "Quote not found" });

      const ip = req.headers["x-forwarded-for"] as string || req.socket.remoteAddress || "";
      const ua = req.headers["user-agent"] || "";
      await storage.trackView(quote.id, ip, ua);

      let bankAccount = null;
      if (quote.bankAccountId) {
        bankAccount = await storage.getBankAccount(quote.bankAccountId);
      }

      const profile = await storage.getCompanyProfile();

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

      const updated = await storage.updateQuote(quote.id, updateData);
      res.json(updated);
    } catch (error) {
      console.error("Error approving quote:", error);
      res.status(500).json({ error: "Failed to approve quote" });
    }
  });

  // ── Products / Catalog ──

  app.get("/api/products", async (_req, res) => {
    try {
      const allProducts = await storage.getAllProducts();
      res.json(allProducts);
    } catch (error) {
      console.error("Error fetching products:", error);
      res.status(500).json({ error: "Failed to fetch products" });
    }
  });

  app.get("/api/products/search", async (req, res) => {
    try {
      const q = (req.query.q as string) || "";
      const results = await storage.searchProducts(q);
      res.json(results);
    } catch (error) {
      console.error("Error searching products:", error);
      res.status(500).json({ error: "Failed to search products" });
    }
  });

  app.get("/api/products/low-stock", async (_req, res) => {
    try {
      const lowStock = await storage.getLowStockProducts();
      res.json(lowStock);
    } catch (error) {
      console.error("Error fetching low stock:", error);
      res.status(500).json({ error: "Failed to fetch low stock products" });
    }
  });

  app.post("/api/products", async (req, res) => {
    try {
      const parsed = insertProductSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid product data", details: parsed.error.flatten() });
      }
      const product = await storage.createProduct(parsed.data);
      res.status(201).json(product);
    } catch (error) {
      console.error("Error creating product:", error);
      res.status(500).json({ error: "Failed to create product" });
    }
  });

  app.get("/api/products/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const product = await storage.getProduct(id);
      if (!product) return res.status(404).json({ error: "Product not found" });
      res.json(product);
    } catch (error) {
      console.error("Error fetching product:", error);
      res.status(500).json({ error: "Failed to fetch product" });
    }
  });

  app.patch("/api/products/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const parsed = insertProductSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid product data", details: parsed.error.flatten() });
      }
      const product = await storage.updateProduct(id, parsed.data);
      if (!product) return res.status(404).json({ error: "Product not found" });
      res.json(product);
    } catch (error) {
      console.error("Error updating product:", error);
      res.status(500).json({ error: "Failed to update product" });
    }
  });

  app.delete("/api/products/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      await storage.deleteProduct(id);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting product:", error);
      res.status(500).json({ error: "Failed to delete product" });
    }
  });

  // ── Bank Accounts ──

  app.get("/api/bank-accounts", async (_req, res) => {
    try {
      const accounts = await storage.getAllBankAccounts();
      res.json(accounts);
    } catch (error) {
      console.error("Error fetching bank accounts:", error);
      res.status(500).json({ error: "Failed to fetch bank accounts" });
    }
  });

  app.post("/api/bank-accounts", async (req, res) => {
    try {
      const parsed = insertBankAccountSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid bank account data", details: parsed.error.flatten() });
      }
      const account = await storage.createBankAccount(parsed.data);
      res.status(201).json(account);
    } catch (error) {
      console.error("Error creating bank account:", error);
      res.status(500).json({ error: "Failed to create bank account" });
    }
  });

  app.get("/api/bank-accounts/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const account = await storage.getBankAccount(id);
      if (!account) return res.status(404).json({ error: "Bank account not found" });
      res.json(account);
    } catch (error) {
      console.error("Error fetching bank account:", error);
      res.status(500).json({ error: "Failed to fetch bank account" });
    }
  });

  app.patch("/api/bank-accounts/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const parsed = insertBankAccountSchema.partial().safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: "Invalid bank account data", details: parsed.error.flatten() });
      }
      const account = await storage.updateBankAccount(id, parsed.data);
      if (!account) return res.status(404).json({ error: "Bank account not found" });
      res.json(account);
    } catch (error) {
      console.error("Error updating bank account:", error);
      res.status(500).json({ error: "Failed to update bank account" });
    }
  });

  app.delete("/api/bank-accounts/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      await storage.deleteBankAccount(id);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting bank account:", error);
      res.status(500).json({ error: "Failed to delete bank account" });
    }
  });

  // ── AI ──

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
      const { input } = req.body;
      const allQuotes = await storage.getAllQuotes();
      const suggestions = await getSmartSuggestions(allQuotes, input || "");
      res.json(suggestions);
    } catch (error) {
      console.error("Error getting suggestions:", error);
      res.json([]);
    }
  });

  app.post("/api/ai/chat", requireAuth, async (req, res) => {
    try {
      const { message, history } = req.body;
      if (!message) return res.status(400).json({ error: "Message is required" });
      const result = await processChatMessage(message, history || []);
      res.json(result);
    } catch (error: any) {
      console.error("Error processing chat message:", error);
      res.status(500).json({ error: error.message || "Failed to process message" });
    }
  });

  app.post("/api/ai/extract-customer-image", requireAuth, async (req, res) => {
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

  // ── Note Tags ──

  app.get("/api/note-tags", requireAuth, async (_req, res) => {
    try {
      res.json(await storage.getAllNoteTags());
    } catch {
      res.status(500).json({ error: "Failed to fetch note tags" });
    }
  });

  app.post("/api/note-tags", requireAuth, async (req, res) => {
    try {
      const { name, colorCode } = req.body;
      if (!name?.trim()) return res.status(400).json({ error: "Name required" });
      const tag = await storage.createNoteTag({ name: name.trim(), colorCode: colorCode || "#6366f1" });
      res.status(201).json(tag);
    } catch (error: any) {
      res.status(500).json({ error: error.message || "Failed to create tag" });
    }
  });

  app.put("/api/note-tags/:id", requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const { name, colorCode } = req.body;
      const tag = await storage.updateNoteTag(id, { ...(name ? { name: name.trim() } : {}), ...(colorCode ? { colorCode } : {}) });
      if (!tag) return res.status(404).json({ error: "Tag not found" });
      res.json(tag);
    } catch (error: any) {
      res.status(500).json({ error: error.message || "Failed to update tag" });
    }
  });

  app.delete("/api/note-tags/:id", requireAuth, async (req, res) => {
    try {
      await storage.deleteNoteTag(Number(req.params.id));
      res.status(204).end();
    } catch {
      res.status(500).json({ error: "Failed to delete tag" });
    }
  });

  // ── Notes ──

  app.post("/api/notes", requireAuth, async (req, res) => {
    try {
      const { rawInput, customerId, reminderAt, tagIds } = req.body;
      if (!rawInput) return res.status(400).json({ error: "Note text is required" });

      const parsed = await processSalesNote(rawInput);

      const note = await storage.createNote({
        title: parsed.title,
        content: parsed.content,
        rawInput,
        customerId: customerId || null,
        reminderAt: reminderAt ? new Date(reminderAt) : null,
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
        });
      }

      if (reminderAt && !parsed.actionItem) {
        const customer = customerId ? await storage.getCustomer(customerId) : null;
        calendarEvent = await storage.createCalendarEvent({
          title: `Reminder: ${parsed.title}`,
          description: parsed.content,
          startTime: new Date(reminderAt),
          customerId: customerId || null,
          noteId: note.id,
          quoteId: null,
          endTime: null,
          briefing: customer ? `Note reminder linked to ${customer.name}` : null,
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
        });
      }

      res.status(201).json({ note, calendarEvent, parsed });
    } catch (error: any) {
      console.error("Error creating note:", error);
      res.status(500).json({ error: error.message || "Failed to create note" });
    }
  });

  app.put("/api/notes/:id", requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const { title, content, customerId, reminderAt, tagIds } = req.body;
      const note = await storage.updateNote(id, {
        ...(title !== undefined ? { title } : {}),
        ...(content !== undefined ? { content } : {}),
        ...(customerId !== undefined ? { customerId: customerId || null } : {}),
        ...(reminderAt !== undefined ? { reminderAt: reminderAt ? new Date(reminderAt) : null } : {}),
      }, Array.isArray(tagIds) ? tagIds.map(Number) : undefined);
      if (!note) return res.status(404).json({ error: "Note not found" });

      // Sync REMINDER calendar event when reminderAt changes
      if (reminderAt !== undefined) {
        const reminderEvent = await storage.getReminderEventByNoteId(id);
        if (reminderAt) {
          const newStart = new Date(reminderAt);
          const eventTitle = `Reminder: ${note.title}`;
          if (reminderEvent) {
            await storage.updateCalendarEvent(reminderEvent.id, {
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

  app.delete("/api/notes/:id", requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      await storage.deleteCalendarEventByNoteId(id);
      await storage.deleteNote(id);
      res.status(204).end();
    } catch {
      res.status(500).json({ error: "Failed to delete note" });
    }
  });

  app.get("/api/notes", requireAuth, async (req, res) => {
    try {
      const customerId = req.query.customerId ? Number(req.query.customerId) : null;
      if (customerId) {
        return res.json(await storage.getNotesByCustomer(customerId));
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
      res.json(await storage.getAllNotes(Object.keys(filters).length ? filters : undefined));
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch notes" });
    }
  });

  // ── Calendar Events ──

  app.get("/api/calendar-events", requireAuth, async (_req, res) => {
    try {
      const events = await storage.getAllCalendarEvents();
      res.json(events);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch calendar events" });
    }
  });

  app.get("/api/calendar-events/upcoming", requireAuth, async (req, res) => {
    try {
      const hours = req.query.hours ? Number(req.query.hours) : 24;
      const [events, notesWithReminders, estimatesWithDeadline] = await Promise.all([
        storage.getUpcomingCalendarEvents(hours),
        storage.getNotesWithUpcomingReminders(hours),
        storage.getEstimatesWithValidUntil(),
      ]);

      // Note IDs already covered by a real calendar event
      const coveredNoteIds = new Set(events.filter(e => e.noteId).map(e => e.noteId!));

      // Synthetic calendar event objects for notes with reminders not yet in calendar_events
      const syntheticEvents = notesWithReminders
        .filter(n => !coveredNoteIds.has(n.id))
        .map(n => ({
          id: -(n.id),  // negative ID signals synthetic (no DB row)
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

      // Synthetic events for estimate validUntil deadlines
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
          customer = await storage.getCustomer(event.customerId);
          const allQuotes = await storage.getAllQuotes();
          openQuotes = allQuotes.filter(q =>
            q.customerId === event.customerId &&
            q.type === "proforma" &&
            !["approved", "rejected"].includes(q.status)
          );
          recentNotes = await storage.getNotesByCustomer(event.customerId);
        }

        let briefing = event.briefing;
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

  // ── Follow-up Engine ──

  app.get("/api/dashboard/follow-ups", requireAuth, async (req, res) => {
    try {
      const days = req.query.days ? Number(req.query.days) : 3;
      const overdue = await storage.getOverdueProformas(days);
      res.json(overdue);
    } catch (error) {
      res.status(500).json({ error: "Failed to fetch follow-ups" });
    }
  });

  app.post("/api/ai/draft-followup", requireAuth, async (req, res) => {
    try {
      const { quoteId, type } = req.body;
      if (!quoteId) return res.status(400).json({ error: "quoteId is required" });

      const quote = await storage.getQuote(quoteId);
      if (!quote) return res.status(404).json({ error: "Quote not found" });

      // WhatsApp still uses AI; email now uses templates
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

      // Email: fetch template and fill variables
      const templateType = "document_send";
      const tpl = await storage.getEmailTemplate(templateType);
      if (!tpl) return res.status(404).json({ error: "Email template not found" });

      const user = await storage.getUserById(req.session.userId!);
      const companyProfile = await storage.getCompanyProfile();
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

  // ── Email Templates ──────────────────────────────────────────────────────

  app.get("/api/email-templates", requireAuth, async (_req, res) => {
    try {
      const templates = await storage.getAllEmailTemplates();
      res.json(templates);
    } catch {
      res.status(500).json({ error: "Failed to fetch email templates" });
    }
  });

  app.put("/api/email-templates/:type", requireAuth, async (req, res) => {
    try {
      const templateType = req.params.type;
      const { subject, body } = req.body;
      if (!subject || !body) return res.status(400).json({ error: "subject and body are required" });
      const tpl = await storage.upsertEmailTemplate({ templateType, subject, body });
      res.json(tpl);
    } catch {
      res.status(500).json({ error: "Failed to save email template" });
    }
  });

  // ── Estimates ──

  app.get("/api/estimates", requireAuth, async (_req, res) => {
    try {
      await storage.expireOverdueEstimates();
      const all = await storage.getAllEstimates();
      res.json(all);
    } catch { res.status(500).json({ error: "Failed to fetch estimates" }); }
  });

  app.post("/api/estimates", requireAuth, async (req, res) => {
    try {
      const { title, clientName, clientEmail, clientPhone, customerId, items, currency, validUntil, notes } = req.body;
      if (!title || !clientName) return res.status(400).json({ error: "Title and client name are required" });
      const itemsArr: { name: string; qty: number; price: number; unit?: string; note?: string }[] = Array.isArray(items) ? items : [];
      const subtotal = itemsArr.reduce((s, i) => s + (Number(i.price) || 0) * (Number(i.qty) || 0), 0);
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
      });
      res.status(201).json(est);
    } catch (e) { console.error(e); res.status(500).json({ error: "Failed to create estimate" }); }
  });

  app.get("/api/estimates/public/:publicId", async (req, res) => {
    const est = await storage.getEstimateByPublicId(req.params.publicId);
    if (!est) return res.status(404).json({ error: "Not found" });
    res.json(est);
  });

  app.get("/api/estimates/:id", requireAuth, async (req, res) => {
    const est = await storage.getEstimate(parseInt(req.params.id));
    if (!est) return res.status(404).json({ error: "Not found" });
    res.json(est);
  });

  app.patch("/api/estimates/:id", requireAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const { title, clientName, clientEmail, clientPhone, customerId, items, currency, status, validUntil, notes } = req.body;
      const itemsArr = Array.isArray(items) ? items : undefined;
      const subtotal = itemsArr ? itemsArr.reduce((s: number, i: any) => s + (Number(i.price) || 0) * (Number(i.qty) || 0), 0) : undefined;
      const updated = await storage.updateEstimate(id, {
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

  app.delete("/api/estimates/:id", requireAuth, async (req, res) => {
    await storage.deleteEstimate(parseInt(req.params.id));
    res.status(204).send();
  });

  // Convert estimate → quote/invoice: delete estimate + any linked pipeline deals
  app.post("/api/estimates/:id/convert", requireAuth, async (req, res) => {
    try {
      const estimateId = parseInt(req.params.id);
      // Remove any pipeline deals that reference this estimate
      const allDeals = await storage.getAllPipelineDeals();
      const linked = allDeals.filter(d => d.estimateId === estimateId);
      for (const deal of linked) {
        await storage.deletePipelineDeal(deal.id);
      }
      // Delete the estimate
      await storage.deleteEstimate(estimateId);
      res.json({ ok: true });
    } catch (err: any) {
      console.error("Error converting estimate:", err);
      res.status(500).json({ error: "Failed to convert estimate" });
    }
  });

  // ── Pipeline ──

  app.get("/api/pipeline/stages", requireAuth, async (_req, res) => {
    res.json(await storage.getAllPipelineStages());
  });

  app.post("/api/pipeline/stages", requireAuth, async (req, res) => {
    try {
      const { name, color, sortOrder } = req.body;
      if (!name || !name.trim()) return res.status(400).json({ error: "Stage name is required" });
      const stage = await storage.createPipelineStage({
        name: name.trim(),
        color: color || "blue",
        sortOrder: sortOrder ?? 0,
      });
      res.json(stage);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.patch("/api/pipeline/stages/:id", requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const { name, color, sortOrder } = req.body;
      const updates: Record<string, any> = {};
      if (name !== undefined) updates.name = name.trim();
      if (color !== undefined) updates.color = color;
      if (sortOrder !== undefined) updates.sortOrder = sortOrder;
      const stage = await storage.updatePipelineStage(id, updates);
      if (!stage) return res.status(404).json({ error: "Stage not found" });
      res.json(stage);
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.delete("/api/pipeline/stages/:id", requireAuth, async (req, res) => {
    try {
      const id = Number(req.params.id);
      const deals = await storage.getAllPipelineDeals();
      const hasDeals = deals.some((d) => d.stageId === id);
      if (hasDeals) return res.status(400).json({ error: "Cannot delete a stage that has active deals. Move or delete those deals first." });
      await storage.deletePipelineStage(id);
      res.json({ ok: true });
    } catch (err: any) {
      res.status(500).json({ error: err.message });
    }
  });

  app.get("/api/pipeline/deals", requireAuth, async (_req, res) => {
    res.json(await storage.getAllPipelineDeals());
  });

  app.post("/api/pipeline/deals", requireAuth, async (req, res) => {
    try {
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
      });
      res.status(201).json(deal);
    } catch (e) { console.error(e); res.status(500).json({ error: "Failed to create deal" }); }
  });

  app.patch("/api/pipeline/deals/:id", requireAuth, async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const { title, value, currency, stageId, customerId, contactName, expectedCloseDate, notes, status, quoteId, estimateId } = req.body;
      const updated = await storage.updatePipelineDeal(id, {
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

  app.delete("/api/pipeline/deals/:id", requireAuth, async (req, res) => {
    await storage.deletePipelineDeal(parseInt(req.params.id));
    res.status(204).send();
  });

  // ── SMTP Profile ──

  app.get("/api/profile/smtp", requireAuth, async (req, res) => {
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

  app.patch("/api/profile/smtp", requireAuth, async (req, res) => {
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

  app.post("/api/profile/smtp/test", requireAuth, async (req, res) => {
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

  // ── Send Quote by Email ──

  app.post("/api/quotes/:id/send-email", requireAuth, async (req, res) => {
    try {
      const quoteId = parseInt(req.params.id);
      const { recipientEmail, subject, htmlBody, bcc } = req.body;
      if (!recipientEmail || !subject || !htmlBody) {
        return res.status(400).json({ error: "recipientEmail, subject, and htmlBody are required" });
      }

      const user = await storage.getUserById(req.session.userId!);
      if (!user) return res.status(404).json({ error: "User not found" });

      const quote = await storage.getQuote(quoteId);
      if (!quote) return res.status(404).json({ error: "Quote not found" });

      const companyProfile = await storage.getCompanyProfile();
      let bankAccount = null;
      if (quote.bankAccountId) {
        bankAccount = await storage.getBankAccount(quote.bankAccountId);
      }
      if (!bankAccount) {
        const defaultBank = await storage.getDefaultBankAccount();
        bankAccount = defaultBank ?? null;
      }

      // Enrich billTo + shipTo from customer record when address fields are missing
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
        resolvedCustomer = await storage.getCustomer(quote.customerId);
      } else if (quote.clientName) {
        const allCustomers = await storage.getAllCustomers();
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

  // ── Dashboard ──

  app.get("/api/dashboard/stats", async (_req, res) => {
    try {
      const [stats, allQuotes, lowStockProducts, pipelineStages, pipelineDeals, estimates] = await Promise.all([
        storage.getDashboardStats(),
        storage.getAllQuotes(),
        storage.getLowStockProducts(),
        storage.getAllPipelineStages(),
        storage.getAllPipelineDeals(),
        storage.getAllEstimates(),
      ]);
      const recentQuotes = allQuotes.slice(0, 8);
      const recentApproved = allQuotes.filter(q => q.status === "approved").slice(0, 5);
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

  return httpServer;
}
