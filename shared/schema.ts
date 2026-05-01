import { sql } from "drizzle-orm";
import { pgTable, serial, integer, text, varchar, timestamp, numeric, jsonb, boolean, real, primaryKey, uniqueIndex, check } from "drizzle-orm/pg-core";
import { createInsertSchema } from "drizzle-zod";
import { z } from "zod";

export const companies = pgTable("companies", {
  id: serial("id").primaryKey(),
  name: varchar("name", { length: 255 }).notNull(),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  email: varchar("email", { length: 255 }).notNull().unique(),
  password: text("password").notNull(),
  name: varchar("name", { length: 255 }).notNull(),
  role: varchar("role", { length: 30 }).default("user").notNull(),
  companyId: integer("company_id").references(() => companies.id),
  managerId: integer("manager_id"),
  verificationToken: text("verification_token"),
  verifiedAt: timestamp("verified_at"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
  smtpHost: varchar("smtp_host", { length: 255 }),
  smtpPort: integer("smtp_port"),
  smtpUser: varchar("smtp_user", { length: 255 }),
  smtpPass: text("smtp_pass"),
  smtpFrom: varchar("smtp_from", { length: 255 }),
  emailSignature: text("email_signature"),
});

export const appSettings = pgTable("app_settings", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  taxTypes: jsonb("tax_types").$type<string[]>().default(["KDV %1", "KDV %10", "KDV %18", "KDV %20", "Stopaj %10", "Stopaj %20", "Tax Free"]).notNull(),
  defaultCurrency: varchar("default_currency", { length: 3 }).default("TRY").notNull(),
  customerTags: jsonb("customer_tags").$type<string[]>().default([]).notNull(),
  productTags: jsonb("product_tags").$type<string[]>().default([]).notNull(),
  priceDecimals: integer("price_decimals").default(2).notNull(),
  exchangeRates: jsonb("exchange_rates").$type<Record<string, number>>().default({}).notNull(),
  exchangeRatesUpdatedAt: timestamp("exchange_rates_updated_at"),
  autoRefreshRates: boolean("auto_refresh_rates").default(false).notNull(),
  autoRefreshRatesInterval: integer("auto_refresh_rates_interval").default(24).notNull(),
  updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const companyProfile = pgTable("company_profile", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  companyName: text("company_name").notNull(),
  address: text("address"),
  city: text("city"),
  country: text("country"),
  postalCode: varchar("postal_code", { length: 20 }),
  phone: text("phone"),
  email: text("email"),
  website: text("website"),
  taxId: varchar("tax_id", { length: 30 }),
  logoUrl: text("logo_url"),
  updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const customers = pgTable("customers", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  type: varchar("type", { length: 20 }).default("corporate").notNull(),
  name: text("name").notNull(),
  contactPerson: text("contact_person"),
  email: text("email"),
  phone: text("phone"),
  fax: text("fax"),
  address: text("address"),
  city: text("city"),
  country: text("country"),
  postalCode: varchar("postal_code", { length: 20 }),
  taxId: varchar("tax_id", { length: 30 }),
  website: text("website"),
  linkedin: text("linkedin"),
  instagram: text("instagram"),
  facebook: text("facebook"),
  tags: jsonb("tags").$type<string[]>().default([]),
  notes: text("notes"),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const contactPersons = pgTable("contact_persons", {
  id: serial("id").primaryKey(),
  customerId: integer("customer_id").notNull().references(() => customers.id, { onDelete: "cascade" }),
  name: text("name").notNull(),
  title: text("title"),
  email: text("email"),
  phone: text("phone"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const products = pgTable("products", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  name: text("name").notNull(),
  description: text("description"),
  sku: varchar("sku", { length: 50 }),
  hsCode: varchar("hs_code", { length: 20 }),
  imageUrl: text("image_url"),
  productUrl: text("product_url"),
  listPrice: numeric("list_price", { precision: 12, scale: 3 }).notNull(),
  priceCurrency: varchar("price_currency", { length: 3 }).default("TRY").notNull(),
  taxType: varchar("tax_type", { length: 30 }).default("KDV %18"),
  stockQuantity: integer("stock_quantity").default(0).notNull(),
  minStockQuantity: integer("min_stock_quantity").default(0).notNull(),
  stockUnit: varchar("stock_unit", { length: 20 }).default("Adet").notNull(),
  width: real("width"),
  height: real("height"),
  depth: real("depth"),
  dimensionUnit: varchar("dimension_unit", { length: 5 }).default("cm"),
  netWeight: real("net_weight"),
  grossWeight: real("gross_weight"),
  weightUnit: varchar("weight_unit", { length: 5 }).default("kg"),
  originCountry: varchar("origin_country", { length: 60 }),
  tags: text("tags").array().default([]).notNull(),
  costPrice: numeric("cost_price", { precision: 12, scale: 3 }),
  landingCost: numeric("landing_cost", { precision: 12, scale: 3 }),
  costCurrency: varchar("cost_currency", { length: 3 }).default("TRY"),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const bankAccounts = pgTable("bank_accounts", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  nickname: text("nickname"),
  bankName: text("bank_name").notNull(),
  branchName: text("branch_name"),
  iban: varchar("iban", { length: 34 }).notNull(),
  swiftCode: varchar("swift_code", { length: 11 }),
  accountNumber: varchar("account_number", { length: 30 }),
  currency: varchar("currency", { length: 3 }).default("TRY").notNull(),
  isDefault: boolean("is_default").default(false).notNull(),
  currentBalance: numeric("current_balance", { precision: 14, scale: 4 }).default("0").notNull(),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export interface QuoteAddress {
  name?: string;
  contactPerson?: string;
  address?: string;
  city?: string;
  country?: string;
  postalCode?: string;
  phone?: string;
  email?: string;
}

export const documentSequences = pgTable("document_sequences", {
  docType: varchar("doc_type", { length: 20 }).notNull(),
  date: varchar("date", { length: 8 }).notNull(),
  sequence: integer("sequence").default(1).notNull(),
}, (t) => ({
  pk: primaryKey({ columns: [t.docType, t.date] }),
}));

export const quotes = pgTable("quotes", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  publicId: varchar("public_id", { length: 12 }).notNull().unique(),
  docNumber: varchar("doc_number", { length: 16 }).unique(),
  type: varchar("type", { length: 20 }).default("proforma").notNull(),
  clientName: text("client_name").notNull(),
  clientEmail: text("client_email"),
  clientPhone: text("client_phone"),
  customerId: integer("customer_id"),
  billTo: jsonb("bill_to").$type<QuoteAddress>(),
  shipTo: jsonb("ship_to").$type<QuoteAddress>(),
  items: jsonb("items").notNull().$type<QuoteItem[]>(),
  subtotal: numeric("subtotal", { precision: 12, scale: 2 }).notNull(),
  taxTotal: numeric("tax_total", { precision: 12, scale: 2 }).default("0"),
  discount: numeric("discount", { precision: 12, scale: 2 }).default("0"),
  discountType: varchar("discount_type", { length: 10 }).default("percent"),
  total: numeric("total", { precision: 12, scale: 2 }).notNull(),
  currency: varchar("currency", { length: 3 }).default("TRY"),
  status: varchar("status", { length: 20 }).default("draft").notNull(),
  notes: text("notes"),
  deliveryTerms: varchar("delivery_terms", { length: 30 }),
  paymentTerms: text("payment_terms"),
  deliveryDate: text("delivery_date"),
  bankAccountId: integer("bank_account_id"),
  paymentStatus: varchar("payment_status", { length: 20 }),
  viewedAt: timestamp("viewed_at"),
  approvedAt: timestamp("approved_at"),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const quoteViews = pgTable("quote_views", {
  id: serial("id").primaryKey(),
  quoteId: integer("quote_id").notNull().references(() => quotes.id, { onDelete: "cascade" }),
  viewedAt: timestamp("viewed_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
  ipAddress: text("ip_address"),
  userAgent: text("user_agent"),
});

export const quoteComments = pgTable("quote_comments", {
  id: serial("id").primaryKey(),
  quoteId: integer("quote_id").notNull().references(() => quotes.id, { onDelete: "cascade" }),
  content: text("content").notNull(),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: serial("id").primaryKey(),
  userId: integer("user_id").notNull(),
  token: varchar("token", { length: 8 }).notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  used: boolean("used").default(false).notNull(),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const noteTags = pgTable("note_tags", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  name: varchar("name", { length: 50 }).notNull(),
  colorCode: varchar("color_code", { length: 7 }).default("#6366f1").notNull(),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const notes = pgTable("notes", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  customerId: integer("customer_id").references(() => customers.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  content: text("content").notNull(),
  rawInput: text("raw_input"),
  reminderAt: timestamp("reminder_at"),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const notesToNoteTags = pgTable("notes_to_note_tags", {
  noteId: integer("note_id").notNull().references(() => notes.id, { onDelete: "cascade" }),
  noteTagId: integer("note_tag_id").notNull().references(() => noteTags.id, { onDelete: "cascade" }),
});

export const calendarEvents = pgTable("calendar_events", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  customerId: integer("customer_id").references(() => customers.id, { onDelete: "set null" }),
  quoteId: integer("quote_id").references(() => quotes.id, { onDelete: "set null" }),
  noteId: integer("note_id").references(() => notes.id, { onDelete: "set null" }),
  title: text("title").notNull(),
  description: text("description"),
  startTime: timestamp("start_time").notNull(),
  endTime: timestamp("end_time"),
  briefing: text("briefing"),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export type EstimateItem = {
  name: string;
  qty: number;
  price: number;
  unit?: string;
  note?: string;
};

export const estimates = pgTable("estimates", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  publicId: varchar("public_id", { length: 12 }).notNull().unique(),
  title: text("title").notNull(),
  clientName: text("client_name").notNull(),
  clientEmail: text("client_email"),
  clientPhone: text("client_phone"),
  customerId: integer("customer_id"),
  items: jsonb("items").$type<EstimateItem[]>().notNull().default([]),
  subtotal: numeric("subtotal", { precision: 12, scale: 2 }).notNull().default("0"),
  total: numeric("total", { precision: 12, scale: 2 }).notNull().default("0"),
  currency: varchar("currency", { length: 3 }).default("TRY").notNull(),
  status: varchar("status", { length: 20 }).default("draft").notNull(),
  validUntil: timestamp("valid_until"),
  notes: text("notes"),
  createdBy: integer("created_by"),
  createdByName: text("created_by_name"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const pipelineStages = pgTable("pipeline_stages", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  name: varchar("name", { length: 100 }).notNull(),
  color: varchar("color", { length: 30 }).default("blue").notNull(),
  sortOrder: integer("sort_order").notNull().default(0),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const pipelineDeals = pgTable("pipeline_deals", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  title: text("title").notNull(),
  value: numeric("value", { precision: 12, scale: 2 }).default("0"),
  currency: varchar("currency", { length: 3 }).default("TRY").notNull(),
  stageId: integer("stage_id").notNull(),
  customerId: integer("customer_id"),
  contactName: text("contact_name"),
  expectedCloseDate: timestamp("expected_close_date"),
  notes: text("notes"),
  status: varchar("status", { length: 20 }).default("open").notNull(),
  sortOrder: integer("sort_order").default(0).notNull(),
  quoteId: integer("quote_id").references(() => quotes.id, { onDelete: "set null" }),
  estimateId: integer("estimate_id").references(() => estimates.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const insertEstimateSchema = createInsertSchema(estimates).omit({ id: true, createdAt: true });
export const insertPipelineStageSchema = createInsertSchema(pipelineStages).omit({ id: true, createdAt: true });
export const insertPipelineDealSchema = createInsertSchema(pipelineDeals).omit({ id: true, createdAt: true });

export type Estimate = typeof estimates.$inferSelect;
export type InsertEstimate = z.infer<typeof insertEstimateSchema>;
export type PipelineStage = typeof pipelineStages.$inferSelect;
export type InsertPipelineStage = z.infer<typeof insertPipelineStageSchema>;
export type PipelineDeal = typeof pipelineDeals.$inferSelect;
export type InsertPipelineDeal = z.infer<typeof insertPipelineDealSchema>;

export const inviteTokens = pgTable("invite_tokens", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  email: varchar("email", { length: 255 }).notNull(),
  role: varchar("role", { length: 30 }).notNull().default("viewer"),
  token: varchar("token", { length: 64 }).notNull().unique(),
  expiresAt: timestamp("expires_at").notNull(),
  used: boolean("used").default(false).notNull(),
  createdBy: integer("created_by").notNull(),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const auditLogs = pgTable("audit_logs", {
  id: serial("id").primaryKey(),
  userId: integer("user_id"),
  userName: varchar("user_name", { length: 255 }),
  action: varchar("action", { length: 30 }).notNull(),
  entityType: varchar("entity_type", { length: 30 }).notNull(),
  entityId: integer("entity_id"),
  entityLabel: text("entity_label"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const conversations = pgTable("conversations", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  title: text("title").notNull(),
  createdBy: integer("created_by"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export const messages = pgTable("messages", {
  id: serial("id").primaryKey(),
  conversationId: integer("conversation_id").notNull().references(() => conversations.id, { onDelete: "cascade" }),
  role: text("role").notNull(),
  content: text("content").notNull(),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
});

export interface QuoteItem {
  description: string;
  quantity: number;
  unitPrice: number;
  unit?: string;
  optional?: boolean;
  selected?: boolean;
  productId?: number;
  hsCode?: string;
  width?: number;
  height?: number;
  depth?: number;
  dimensionUnit?: string;
  netWeight?: number;
  grossWeight?: number;
  weightUnit?: string;
  originCountry?: string;
  discount?: number;
  discountType?: string;
  taxRate?: number;
  taxLabel?: string;
}

export const insertCompanySchema = createInsertSchema(companies).omit({ id: true, createdAt: true });

export const insertUserSchema = createInsertSchema(users).omit({
  id: true,
  createdAt: true,
  companyId: true,
  verificationToken: true,
  verifiedAt: true,
});

export const insertContactPersonSchema = createInsertSchema(contactPersons).omit({
  id: true,
  createdAt: true,
});

export const insertAppSettingsSchema = createInsertSchema(appSettings).omit({
  id: true,
  updatedAt: true,
  exchangeRatesUpdatedAt: true,
});

export const insertCompanyProfileSchema = createInsertSchema(companyProfile).omit({
  id: true,
  updatedAt: true,
});

export const insertCustomerSchema = createInsertSchema(customers).omit({
  id: true,
  createdAt: true,
});

export const insertProductSchema = createInsertSchema(products).omit({
  id: true,
  createdAt: true,
});

export const insertBankAccountSchema = createInsertSchema(bankAccounts).omit({
  id: true,
  createdAt: true,
});

export const insertQuoteSchema = createInsertSchema(quotes).omit({
  id: true,
  createdAt: true,
  viewedAt: true,
  approvedAt: true,
});

export const insertQuoteViewSchema = createInsertSchema(quoteViews).omit({
  id: true,
  viewedAt: true,
});

export const insertQuoteCommentSchema = createInsertSchema(quoteComments).omit({
  id: true,
  createdAt: true,
});

export const insertNoteTagSchema = createInsertSchema(noteTags).omit({ id: true, createdAt: true });
export const insertNoteSchema = createInsertSchema(notes).omit({
  id: true,
  createdAt: true,
});

export const insertCalendarEventSchema = createInsertSchema(calendarEvents).omit({
  id: true,
  createdAt: true,
});

export const insertConversationSchema = createInsertSchema(conversations).omit({
  id: true,
  createdAt: true,
});

export const insertMessageSchema = createInsertSchema(messages).omit({
  id: true,
  createdAt: true,
});

export type Company = typeof companies.$inferSelect;
export type InsertCompany = z.infer<typeof insertCompanySchema>;
export type User = typeof users.$inferSelect;
export type InsertUser = z.infer<typeof insertUserSchema>;
export type ContactPerson = typeof contactPersons.$inferSelect;
export type InsertContactPerson = z.infer<typeof insertContactPersonSchema>;
export type AppSettings = typeof appSettings.$inferSelect;
export type InsertAppSettings = z.infer<typeof insertAppSettingsSchema>;
export type CompanyProfile = typeof companyProfile.$inferSelect;
export type InsertCompanyProfile = z.infer<typeof insertCompanyProfileSchema>;
export type Customer = typeof customers.$inferSelect;
export type InsertCustomer = z.infer<typeof insertCustomerSchema>;
export type Product = typeof products.$inferSelect;
export type InsertProduct = z.infer<typeof insertProductSchema>;
export type BankAccount = typeof bankAccounts.$inferSelect;
export type InsertBankAccount = z.infer<typeof insertBankAccountSchema>;
export type Quote = typeof quotes.$inferSelect;
export type QuoteWithCreator = Quote & { createdByName: string | null };
export type InsertQuote = z.infer<typeof insertQuoteSchema>;
export type QuoteView = typeof quoteViews.$inferSelect;
export type InsertQuoteView = z.infer<typeof insertQuoteViewSchema>;
export type QuoteComment = typeof quoteComments.$inferSelect;
export type InsertQuoteComment = z.infer<typeof insertQuoteCommentSchema>;
export type PasswordResetToken = typeof passwordResetTokens.$inferSelect;
export type DocumentSequence = typeof documentSequences.$inferSelect;
export type NoteTag = typeof noteTags.$inferSelect;
export type InsertNoteTag = z.infer<typeof insertNoteTagSchema>;
export type Note = typeof notes.$inferSelect;
export type InsertNote = z.infer<typeof insertNoteSchema>;
export type NoteWithTags = Note & { tags: NoteTag[] };
export type CalendarEvent = typeof calendarEvents.$inferSelect;
export type InsertCalendarEvent = z.infer<typeof insertCalendarEventSchema>;
export type Conversation = typeof conversations.$inferSelect;
export type InsertConversation = z.infer<typeof insertConversationSchema>;
export type Message = typeof messages.$inferSelect;
export type InsertMessage = z.infer<typeof insertMessageSchema>;

export const insertInviteTokenSchema = createInsertSchema(inviteTokens).omit({ id: true, createdAt: true });
export const insertAuditLogSchema = createInsertSchema(auditLogs).omit({ id: true, createdAt: true });

export type InviteToken = typeof inviteTokens.$inferSelect;
export type InsertInviteToken = z.infer<typeof insertInviteTokenSchema>;
export type AuditLog = typeof auditLogs.$inferSelect;
export type InsertAuditLog = z.infer<typeof insertAuditLogSchema>;

// ── RBAC: Roles, Permissions, Role-Permission grants ───────────────────────
export const roles = pgTable("roles", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  key: varchar("key", { length: 40 }).notNull(),
  name: text("name").notNull(),
  isSystem: boolean("is_system").default(false).notNull(),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (t) => [uniqueIndex("roles_company_key_unique").on(t.companyId, t.key)]);

export const permissions = pgTable("permissions", {
  id: serial("id").primaryKey(),
  module: varchar("module", { length: 40 }).notNull(),
  action: varchar("action", { length: 30 }).notNull(),
  field: varchar("field", { length: 60 }),
}, (t) => [
  // NULL-safe uniqueness: Postgres treats NULL as distinct under a plain
  // UNIQUE constraint, so a column-level uniqueIndex on (module, action,
  // field) lets non-field rows (field IS NULL) get inserted repeatedly.
  // Split into two partial unique indexes so the catalog stays canonical:
  //   - one row per (module, action) where field IS NULL  (action-level grants)
  //   - one row per (module, action, field) otherwise     (field-level grants)
  uniqueIndex("permissions_mod_act_unique_when_field_null")
    .on(t.module, t.action)
    .where(sql`field IS NULL`),
  uniqueIndex("permissions_mod_act_field_unique_when_field_set")
    .on(t.module, t.action, t.field)
    .where(sql`field IS NOT NULL`),
]);

export const rolePermissions = pgTable("role_permissions", {
  id: serial("id").primaryKey(),
  roleId: integer("role_id").notNull().references(() => roles.id, { onDelete: "cascade" }),
  permissionId: integer("permission_id").notNull().references(() => permissions.id, { onDelete: "cascade" }),
  scope: varchar("scope", { length: 10 }).notNull().default("global"),
}, (t) => [
  uniqueIndex("role_permissions_role_perm_unique").on(t.roleId, t.permissionId),
  check("role_permissions_scope_check", sql`${t.scope} IN ('global', 'team', 'owner')`),
]);

export const insertRoleSchema = createInsertSchema(roles).omit({ id: true, createdAt: true });
export const insertPermissionSchema = createInsertSchema(permissions).omit({ id: true });
export const insertRolePermissionSchema = createInsertSchema(rolePermissions).omit({ id: true });

export type Role = typeof roles.$inferSelect;
export type InsertRole = z.infer<typeof insertRoleSchema>;
export type Permission = typeof permissions.$inferSelect;
export type InsertPermission = z.infer<typeof insertPermissionSchema>;
export type RolePermission = typeof rolePermissions.$inferSelect;
export type InsertRolePermission = z.infer<typeof insertRolePermissionSchema>;

export const PERMISSION_SCOPES = ["global", "team", "owner"] as const;
export type PermissionScope = (typeof PERMISSION_SCOPES)[number];

// ── Email Templates ──────────────────────────────────────────────────────────
export const emailTemplates = pgTable("email_templates", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id"),
  templateType: varchar("template_type", { length: 30 }).notNull(),
  subject: text("subject").notNull(),
  body: text("body").notNull(),
  updatedAt: timestamp("updated_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (t) => [uniqueIndex("email_templates_company_template_unique").on(t.companyId, t.templateType)]);

export const insertEmailTemplateSchema = createInsertSchema(emailTemplates).omit({
  id: true,
  updatedAt: true,
});
export type EmailTemplate = typeof emailTemplates.$inferSelect;
export type InsertEmailTemplate = z.infer<typeof insertEmailTemplateSchema>;

// ── Transactions ──────────────────────────────────────────────────────────────
export const transactions = pgTable("transactions", {
  id: serial("id").primaryKey(),
  companyId: integer("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  customerId: integer("customer_id").notNull().references(() => customers.id, { onDelete: "restrict" }),
  date: timestamp("date").notNull(),
  type: varchar("type", { length: 30 }).notNull(),
  amount: numeric("amount", { precision: 14, scale: 4 }).notNull(),
  currency: varchar("currency", { length: 3 }).notNull(),
  documentId: integer("document_id").references(() => quotes.id, { onDelete: "set null" }),
  bankAccountId: integer("bank_account_id").references(() => bankAccounts.id, { onDelete: "set null" }),
  notes: text("notes"),
  createdAt: timestamp("created_at").default(sql`CURRENT_TIMESTAMP`).notNull(),
}, (t) => [
  uniqueIndex("transactions_invoice_issued_unique")
    .on(t.companyId, t.documentId)
    .where(sql`${t.type} = 'INVOICE_ISSUED' AND ${t.documentId} IS NOT NULL`),
  check("transactions_type_check", sql`${t.type} IN ('INVOICE_ISSUED', 'PAYMENT_RECEIVED', 'REFUND_ISSUED')`),
]);

export const insertTransactionSchema = createInsertSchema(transactions).omit({ id: true, createdAt: true });
export type Transaction = typeof transactions.$inferSelect;
export type InsertTransaction = z.infer<typeof insertTransactionSchema>;
