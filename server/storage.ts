import { db, pool } from "./db";
import { companies, quotes, quoteViews, quoteComments, conversations, messages, products, bankAccounts, companyProfile, customers, contactPersons, appSettings, users, passwordResetTokens, notes, noteTags, notesToNoteTags, calendarEvents, inviteTokens, auditLogs, estimates, pipelineStages, pipelineDeals, emailTemplates, transactions } from "@shared/schema";
import type {
  Company, InsertCompany,
  Quote, QuoteWithCreator, InsertQuote, QuoteView, InsertQuoteView,
  QuoteComment, InsertQuoteComment,
  Conversation, Message,
  Product, InsertProduct,
  BankAccount, InsertBankAccount,
  CompanyProfile, InsertCompanyProfile,
  Customer, InsertCustomer,
  ContactPerson, InsertContactPerson,
  AppSettings, InsertAppSettings,
  User, InsertUser,
  PasswordResetToken,
  Note, InsertNote, NoteTag, InsertNoteTag, NoteWithTags,
  CalendarEvent, InsertCalendarEvent,
  InviteToken, AuditLog,
  Estimate, InsertEstimate,
  PipelineStage, InsertPipelineStage, PipelineDeal, InsertPipelineDeal,
  EmailTemplate, InsertEmailTemplate,
  Transaction, InsertTransaction,
} from "@shared/schema";
import { eq, desc, asc, ilike, or, lt, gte, and, lte, inArray, isNotNull, sql as sqlExpr, getTableColumns } from "drizzle-orm";

export interface IStorage {
  // Companies
  createCompany(data: InsertCompany): Promise<Company>;
  getCompanyById(id: number): Promise<Company | undefined>;

  // Users
  createUser(data: InsertUser & { companyId?: number; verificationToken?: string | null; verifiedAt?: Date | null }): Promise<User>;
  getUserByEmail(email: string): Promise<User | undefined>;
  getUserById(id: number): Promise<User | undefined>;
  getUserByVerificationToken(token: string): Promise<User | undefined>;
  setUserVerified(userId: number): Promise<void>;
  updateUser(id: number, data: Partial<Pick<User, "name" | "email" | "password" | "smtpHost" | "smtpPort" | "smtpUser" | "smtpPass" | "smtpFrom" | "emailSignature" | "managerId">>): Promise<User>;
  getFirstOwnerWithSmtp(): Promise<User | undefined>;

  // Settings
  getAppSettings(companyId: number): Promise<AppSettings | undefined>;
  upsertAppSettings(companyId: number, data: InsertAppSettings, exchangeRatesUpdatedAt?: Date): Promise<AppSettings>;

  // Company Profile
  getCompanyProfile(companyId: number): Promise<CompanyProfile | undefined>;
  upsertCompanyProfile(companyId: number, data: InsertCompanyProfile): Promise<CompanyProfile>;

  // Customers
  createCustomer(data: InsertCustomer): Promise<Customer>;
  getCustomer(id: number, companyId: number): Promise<Customer | undefined>;
  getAllCustomers(companyId: number, accessibleUserIds?: number[] | null): Promise<Customer[]>;
  searchCustomers(query: string, companyId: number, accessibleUserIds?: number[] | null): Promise<Customer[]>;
  updateCustomer(id: number, companyId: number, data: Partial<InsertCustomer>): Promise<Customer | undefined>;
  deleteCustomer(id: number, companyId: number): Promise<void>;

  // Quotes
  createQuote(data: InsertQuote): Promise<QuoteWithCreator>;
  getQuote(id: number, companyId: number): Promise<QuoteWithCreator | undefined>;
  getQuoteByPublicId(publicId: string): Promise<QuoteWithCreator | undefined>;
  getAllQuotes(companyId: number, sortBy?: string, order?: string, accessibleUserIds?: number[] | null): Promise<QuoteWithCreator[]>;
  updateQuote(id: number, companyId: number, data: Partial<InsertQuote>): Promise<QuoteWithCreator | undefined>;
  deleteQuote(id: number, companyId: number): Promise<void>;
  duplicateQuote(id: number, companyId: number, newPublicId: string, newDocNumber: string, createdBy?: number | null): Promise<QuoteWithCreator>;
  trackView(quoteId: number, ipAddress?: string, userAgent?: string): Promise<QuoteView>;
  getQuoteViews(quoteId: number): Promise<QuoteView[]>;
  getQuoteComments(quoteId: number, search?: string): Promise<QuoteComment[]>;
  addQuoteComment(data: InsertQuoteComment): Promise<QuoteComment>;
  deleteQuoteComment(id: number): Promise<void>;
  getDashboardStats(companyId: number): Promise<{
    total: number; pending: number; approved: number; rejected: number; approvalRate: number;
    draftCount: number; sentCount: number; viewedCount: number; approvedCount: number; rejectedCount: number;
    approvedValue: number; pendingValue: number;
  }>;

  // Contact Persons
  createContactPerson(data: InsertContactPerson): Promise<ContactPerson>;
  getContactPersonsByCustomer(customerId: number): Promise<ContactPerson[]>;
  getContactPersonsByCompany(companyId: number): Promise<Array<ContactPerson & { customerName: string; customerCompanyId: number | null }>>;
  updateContactPerson(id: number, data: Partial<InsertContactPerson>): Promise<ContactPerson | undefined>;
  updateContactPersonForCompany(id: number, companyId: number, data: Partial<InsertContactPerson>): Promise<ContactPerson | undefined>;
  deleteContactPerson(id: number): Promise<void>;
  deleteContactPersonForCompany(id: number, companyId: number): Promise<boolean>;

  // Products
  createProduct(data: InsertProduct): Promise<Product>;
  getProduct(id: number, companyId: number): Promise<Product | undefined>;
  getAllProducts(companyId: number, accessibleUserIds?: number[] | null): Promise<Product[]>;
  searchProducts(query: string, companyId: number, accessibleUserIds?: number[] | null): Promise<Product[]>;
  updateProduct(id: number, companyId: number, data: Partial<InsertProduct>): Promise<Product | undefined>;
  deleteProduct(id: number, companyId: number): Promise<void>;
  getLowStockProducts(companyId: number, accessibleUserIds?: number[] | null): Promise<Product[]>;

  // Bank Accounts
  createBankAccount(data: InsertBankAccount): Promise<BankAccount>;
  getBankAccount(id: number, companyId: number): Promise<BankAccount | undefined>;
  getAllBankAccounts(companyId: number, accessibleUserIds?: number[] | null): Promise<BankAccount[]>;
  getDefaultBankAccount(companyId: number): Promise<BankAccount | undefined>;
  updateBankAccount(id: number, companyId: number, data: Partial<InsertBankAccount>): Promise<BankAccount | undefined>;
  deleteBankAccount(id: number, companyId: number): Promise<void>;

  // Notes
  createNote(data: InsertNote, tagIds?: number[]): Promise<NoteWithTags>;
  updateNote(id: number, companyId: number, data: Partial<InsertNote>, tagIds?: number[]): Promise<NoteWithTags | undefined>;
  deleteNote(id: number, companyId: number): Promise<void>;
  getNote(id: number, companyId: number): Promise<Note | undefined>;
  getNotesByCustomer(customerId: number, companyId: number, accessibleUserIds?: number[] | null): Promise<NoteWithTags[]>;
  getAllNotes(companyId: number, filters?: { startDate?: Date; endDate?: Date; tagIds?: number[] }, accessibleUserIds?: number[] | null): Promise<NoteWithTags[]>;

  // Note Tags
  getAllNoteTags(companyId: number): Promise<NoteTag[]>;
  createNoteTag(data: InsertNoteTag): Promise<NoteTag>;
  updateNoteTag(id: number, companyId: number, data: Partial<InsertNoteTag>): Promise<NoteTag | undefined>;
  deleteNoteTag(id: number, companyId: number): Promise<void>;

  // Calendar Events
  createCalendarEvent(data: InsertCalendarEvent): Promise<CalendarEvent>;
  updateCalendarEvent(id: number, companyId: number, data: Partial<InsertCalendarEvent>): Promise<CalendarEvent | undefined>;
  deleteCalendarEventByNoteId(noteId: number): Promise<void>;
  getCalendarEventByNoteId(noteId: number): Promise<CalendarEvent | undefined>;
  getReminderEventByNoteId(noteId: number): Promise<CalendarEvent | undefined>;
  deleteReminderEventByNoteId(noteId: number): Promise<void>;
  getUpcomingCalendarEvents(companyId: number, withinHours?: number, accessibleUserIds?: number[] | null): Promise<CalendarEvent[]>;
  getAllCalendarEvents(companyId: number, accessibleUserIds?: number[] | null): Promise<CalendarEvent[]>;
  getNotesWithUpcomingReminders(companyId: number, withinHours: number, accessibleUserIds?: number[] | null): Promise<NoteWithTags[]>;

  getOverdueProformas(companyId: number, olderThanDays: number): Promise<Quote[]>;

  // Conversations
  getConversation(id: number, companyId: number): Promise<Conversation | undefined>;
  getAllConversations(companyId: number, accessibleUserIds?: number[] | null): Promise<Conversation[]>;
  createConversation(companyId: number, title: string, createdBy?: number | null): Promise<Conversation>;
  deleteConversation(id: number, companyId: number): Promise<void>;
  getMessagesByConversation(conversationId: number): Promise<Message[]>;
  createMessage(conversationId: number, role: string, content: string): Promise<Message>;

  // Password Reset
  createPasswordResetToken(userId: number, token: string, expiresAt: Date): Promise<PasswordResetToken>;
  getPasswordResetToken(token: string): Promise<PasswordResetToken | undefined>;
  markPasswordResetTokenUsed(token: string): Promise<void>;
  deleteExpiredPasswordResetTokens(): Promise<void>;

  // Document Sequences
  getNextDocumentSequence(docType: string, date: string): Promise<number>;

  // Admin
  getAllUsers(companyId?: number): Promise<User[]>;
  updateUserRole(id: number, role: string): Promise<User | undefined>;
  deleteUser(id: number): Promise<void>;
  countUsers(): Promise<number>;

  // Invite Tokens
  createInviteToken(companyId: number, email: string, role: string, createdBy: number): Promise<InviteToken>;
  getInviteToken(token: string): Promise<InviteToken | undefined>;
  markInviteTokenUsed(token: string): Promise<void>;
  getActiveInvites(companyId: number): Promise<InviteToken[]>;

  // Audit
  createAuditLog(userId: number | null, userName: string | null, action: string, entityType: string, entityId?: number | null, entityLabel?: string | null): Promise<AuditLog>;
  getAuditLogs(limit?: number): Promise<AuditLog[]>;

  // Estimates
  createEstimate(data: InsertEstimate): Promise<Estimate>;
  getEstimate(id: number, companyId: number): Promise<Estimate | undefined>;
  getEstimateByPublicId(publicId: string): Promise<Estimate | undefined>;
  getAllEstimates(companyId: number, accessibleUserIds?: number[] | null): Promise<Estimate[]>;
  getEstimatesWithValidUntil(companyId: number): Promise<Estimate[]>;
  expireOverdueEstimates(companyId: number): Promise<number>;
  updateEstimate(id: number, companyId: number, data: Partial<InsertEstimate>): Promise<Estimate | undefined>;
  deleteEstimate(id: number, companyId: number): Promise<void>;

  getCustomerDocumentCounts(companyId: number): Promise<{ customerId: number; estimates: number; proformas: number; invoices: number }[]>;

  // Pipeline
  getAllPipelineStages(companyId: number): Promise<PipelineStage[]>;
  createPipelineStage(data: InsertPipelineStage): Promise<PipelineStage>;
  updatePipelineStage(id: number, companyId: number, data: Partial<InsertPipelineStage>): Promise<PipelineStage | undefined>;
  deletePipelineStage(id: number, companyId: number): Promise<void>;
  getAllPipelineDeals(companyId: number): Promise<PipelineDeal[]>;
  createPipelineDeal(data: InsertPipelineDeal): Promise<PipelineDeal>;
  getPipelineDeal(id: number, companyId: number): Promise<PipelineDeal | undefined>;
  updatePipelineDeal(id: number, companyId: number, data: Partial<InsertPipelineDeal>): Promise<PipelineDeal | undefined>;
  deletePipelineDeal(id: number, companyId: number): Promise<void>;

  // Email Templates
  getAllEmailTemplates(companyId: number): Promise<EmailTemplate[]>;
  getEmailTemplate(companyId: number, templateType: string): Promise<EmailTemplate | undefined>;
  upsertEmailTemplate(data: InsertEmailTemplate): Promise<EmailTemplate>;
  getEmailTemplateDefaults(): Record<string, { subject: string; body: string }>;
  seedEmailTemplates(companyId: number): Promise<void>;
  seedCompanyDefaults(companyId: number): Promise<void>;

  // Transactions
  createTransaction(data: InsertTransaction): Promise<Transaction>;
  createTransactionIdempotent(data: InsertTransaction): Promise<Transaction | null>;
  deleteInvoiceIssuedTransaction(documentId: number, companyId: number): Promise<void>;
  deleteTransaction(id: number, companyId: number): Promise<void>;
  getTransactionsByCustomer(customerId: number, companyId: number): Promise<Transaction[]>;
  getTransactionsByCompany(companyId: number, limit?: number, offset?: number): Promise<Transaction[]>;
  getTransactionsByDocument(documentId: number, companyId: number): Promise<Transaction[]>;
  getDocumentPaymentTotals(companyId: number): Promise<Map<number, number>>;
  processPayment(params: {
    companyId: number;
    customerId: number;
    amount: number;
    currency: string;
    bankAccountId: number;
    documentId?: number;
    notes?: string;
    date?: Date;
  }): Promise<Transaction>;
  processRefund(params: {
    companyId: number;
    customerId: number;
    amount: number;
    currency: string;
    bankAccountId: number;
    documentId?: number;
    notes?: string;
    date?: Date;
  }): Promise<Transaction>;
}

export class DatabaseStorage implements IStorage {
  // ── Companies ────────────────────────────────────────────────────────────
  async createCompany(data: InsertCompany): Promise<Company> {
    const [company] = await db.insert(companies).values(data).returning();
    return company;
  }

  async getCompanyById(id: number): Promise<Company | undefined> {
    const [company] = await db.select().from(companies).where(eq(companies.id, id));
    return company;
  }

  // ── Users ────────────────────────────────────────────────────────────────
  async createUser(data: InsertUser & { companyId?: number; verificationToken?: string | null; verifiedAt?: Date | null }): Promise<User> {
    const [user] = await db.insert(users).values(data as any).returning();
    return user;
  }

  async getUserByEmail(email: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.email, email.toLowerCase()));
    return user;
  }

  async getUserById(id: number): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.id, id));
    return user;
  }

  async getUserByVerificationToken(token: string): Promise<User | undefined> {
    const [user] = await db.select().from(users).where(eq(users.verificationToken, token));
    return user;
  }

  async setUserVerified(userId: number): Promise<void> {
    await db.update(users).set({ verifiedAt: new Date(), verificationToken: null }).where(eq(users.id, userId));
  }

  async updateUser(id: number, data: Partial<Pick<User, "name" | "email" | "password" | "smtpHost" | "smtpPort" | "smtpUser" | "smtpPass" | "smtpFrom" | "emailSignature" | "managerId">>): Promise<User> {
    const [user] = await db.update(users).set(data).where(eq(users.id, id)).returning();
    return user;
  }

  async getFirstOwnerWithSmtp(): Promise<User | undefined> {
    const allUsers = await db.select().from(users).where(eq(users.role, "super_admin")).orderBy(asc(users.id));
    return allUsers.find(u => u.smtpHost && u.smtpUser && u.smtpPass);
  }

  // ── App Settings ─────────────────────────────────────────────────────────
  async getAppSettings(companyId: number): Promise<AppSettings | undefined> {
    const [settings] = await db.select().from(appSettings).where(eq(appSettings.companyId, companyId));
    return settings;
  }

  async upsertAppSettings(companyId: number, data: InsertAppSettings, exchangeRatesUpdatedAt?: Date): Promise<AppSettings> {
    const existing = await this.getAppSettings(companyId);
    const extra = exchangeRatesUpdatedAt !== undefined ? { exchangeRatesUpdatedAt } : {};
    if (existing) {
      const [updated] = await db.update(appSettings).set({ ...data, ...extra, updatedAt: new Date() }).where(eq(appSettings.id, existing.id)).returning();
      return updated;
    }
    const [created] = await db.insert(appSettings).values({ ...data, ...extra, companyId }).returning();
    return created;
  }

  // ── Company Profile ───────────────────────────────────────────────────────
  async getCompanyProfile(companyId: number): Promise<CompanyProfile | undefined> {
    const [profile] = await db.select().from(companyProfile).where(eq(companyProfile.companyId, companyId));
    return profile;
  }

  async upsertCompanyProfile(companyId: number, data: InsertCompanyProfile): Promise<CompanyProfile> {
    const existing = await this.getCompanyProfile(companyId);
    if (existing) {
      const [updated] = await db.update(companyProfile).set({ ...data, updatedAt: new Date() }).where(eq(companyProfile.id, existing.id)).returning();
      return updated;
    }
    const [created] = await db.insert(companyProfile).values({ ...data, companyId }).returning();
    return created;
  }

  // ── Customers ────────────────────────────────────────────────────────────
  async createCustomer(data: InsertCustomer): Promise<Customer> {
    const [customer] = await db.insert(customers).values(data).returning();
    return customer;
  }

  async getCustomer(id: number, companyId: number): Promise<Customer | undefined> {
    const [customer] = await db.select().from(customers).where(and(eq(customers.id, id), eq(customers.companyId, companyId)));
    return customer;
  }

  async getAllCustomers(companyId: number, accessibleUserIds?: number[] | null): Promise<Customer[]> {
    // null/undefined = global (no ownership filter), [] = no access, non-empty = restrict to those creators.
    if (accessibleUserIds !== undefined && accessibleUserIds !== null) {
      if (accessibleUserIds.length === 0) return [];
      return db.select().from(customers)
        .where(and(eq(customers.companyId, companyId), inArray(customers.createdBy, accessibleUserIds)))
        .orderBy(desc(customers.createdAt));
    }
    return db.select().from(customers).where(eq(customers.companyId, companyId)).orderBy(desc(customers.createdAt));
  }

  async searchCustomers(query: string, companyId: number, accessibleUserIds?: number[] | null): Promise<Customer[]> {
    if (!query.trim()) return this.getAllCustomers(companyId, accessibleUserIds);
    const conds = [
      eq(customers.companyId, companyId),
      or(ilike(customers.name, `%${query}%`), ilike(customers.contactPerson, `%${query}%`))!,
    ];
    if (accessibleUserIds !== undefined && accessibleUserIds !== null) {
      if (accessibleUserIds.length === 0) return [];
      conds.push(inArray(customers.createdBy, accessibleUserIds));
    }
    return db.select().from(customers).where(and(...conds)).orderBy(customers.name);
  }

  async updateCustomer(id: number, companyId: number, data: Partial<InsertCustomer>): Promise<Customer | undefined> {
    const [customer] = await db.update(customers).set(data).where(and(eq(customers.id, id), eq(customers.companyId, companyId))).returning();
    return customer;
  }

  async deleteCustomer(id: number, companyId: number): Promise<void> {
    await db.delete(customers).where(and(eq(customers.id, id), eq(customers.companyId, companyId)));
  }

  // ── Quotes ───────────────────────────────────────────────────────────────
  async createQuote(data: InsertQuote): Promise<QuoteWithCreator> {
    const [quote] = await db.insert(quotes).values(data).returning();
    return (await this.getQuote(quote.id, quote.companyId!))!;
  }

  async getQuote(id: number, companyId: number): Promise<QuoteWithCreator | undefined> {
    const [quote] = await db
      .select({ ...getTableColumns(quotes), createdByName: users.name })
      .from(quotes)
      .leftJoin(users, eq(quotes.createdBy, users.id))
      .where(and(eq(quotes.id, id), eq(quotes.companyId, companyId)));
    return quote;
  }

  async getQuoteByPublicId(publicId: string): Promise<QuoteWithCreator | undefined> {
    const [quote] = await db
      .select({ ...getTableColumns(quotes), createdByName: users.name })
      .from(quotes)
      .leftJoin(users, eq(quotes.createdBy, users.id))
      .where(eq(quotes.publicId, publicId));
    return quote;
  }

  async getAllQuotes(
    companyId: number,
    sortBy?: string,
    order?: string,
    accessibleUserIds?: number[] | null,
  ): Promise<QuoteWithCreator[]> {
    const dir = order === "asc" ? asc : desc;
    const conds = [eq(quotes.companyId, companyId)];
    // RBAC scope pushdown — null = global; [] = no access; [...] = restrict to those creators.
    if (Array.isArray(accessibleUserIds)) {
      if (accessibleUserIds.length === 0) return [];
      conds.push(inArray(quotes.createdBy, accessibleUserIds));
    }
    const base = db
      .select({ ...getTableColumns(quotes), createdByName: users.name })
      .from(quotes)
      .leftJoin(users, eq(quotes.createdBy, users.id))
      .where(and(...conds));
    switch (sortBy) {
      case "amount": return base.orderBy(dir(quotes.total));
      case "status": return base.orderBy(dir(quotes.status));
      case "customer": return base.orderBy(dir(quotes.clientName));
      case "docNumber": return base.orderBy(dir(quotes.docNumber));
      case "type": return base.orderBy(dir(quotes.type));
      default: return base.orderBy(dir(quotes.createdAt));
    }
  }

  async updateQuote(id: number, companyId: number, data: Partial<InsertQuote>): Promise<QuoteWithCreator | undefined> {
    const [quote] = await db.update(quotes).set(data).where(and(eq(quotes.id, id), eq(quotes.companyId, companyId))).returning();
    if (!quote) return undefined;
    return await this.getQuote(quote.id, companyId);
  }

  async deleteQuote(id: number, companyId: number): Promise<void> {
    const [quote] = await db.select().from(quotes).where(and(eq(quotes.id, id), eq(quotes.companyId, companyId)));
    if (quote) {
      await db.delete(quoteViews).where(eq(quoteViews.quoteId, id));
      await db.delete(quotes).where(eq(quotes.id, id));
    }
  }

  async trackView(quoteId: number, ipAddress?: string, userAgent?: string): Promise<QuoteView> {
    const [view] = await db.insert(quoteViews).values({ quoteId, ipAddress, userAgent }).returning();
    const [quote] = await db.select().from(quotes).where(eq(quotes.id, quoteId));
    if (quote && (quote.status === "draft" || quote.status === "sent")) {
      await db.update(quotes).set({ status: "viewed", viewedAt: new Date() }).where(eq(quotes.id, quoteId));
    }
    return view;
  }

  async getQuoteViews(quoteId: number): Promise<QuoteView[]> {
    return db.select().from(quoteViews).where(eq(quoteViews.quoteId, quoteId)).orderBy(desc(quoteViews.viewedAt));
  }

  async getQuoteComments(quoteId: number, search?: string): Promise<QuoteComment[]> {
    if (search && search.trim()) {
      return db.select().from(quoteComments).where(
        and(eq(quoteComments.quoteId, quoteId), ilike(quoteComments.content, `%${search.trim()}%`))
      ).orderBy(desc(quoteComments.createdAt));
    }
    return db.select().from(quoteComments).where(eq(quoteComments.quoteId, quoteId)).orderBy(desc(quoteComments.createdAt));
  }

  async addQuoteComment(data: InsertQuoteComment): Promise<QuoteComment> {
    const [comment] = await db.insert(quoteComments).values(data).returning();
    return comment;
  }

  async deleteQuoteComment(id: number): Promise<void> {
    await db.delete(quoteComments).where(eq(quoteComments.id, id));
  }

  async duplicateQuote(id: number, companyId: number, newPublicId: string, newDocNumber: string, createdBy?: number | null): Promise<QuoteWithCreator> {
    const [original] = await db.select().from(quotes).where(and(eq(quotes.id, id), eq(quotes.companyId, companyId)));
    if (!original) throw new Error("Quote not found");
    const { id: _id, createdAt: _ca, viewedAt: _va, approvedAt: _aa, ...rest } = original;
    const [duplicate] = await db.insert(quotes).values({
      ...rest,
      publicId: newPublicId,
      docNumber: newDocNumber,
      status: "draft",
      viewedAt: null,
      approvedAt: null,
      createdBy: createdBy ?? null,
    }).returning();
    return (await this.getQuote(duplicate.id, companyId))!;
  }

  async getDashboardStats(companyId: number) {
    const allQuotes = await db.select().from(quotes).where(eq(quotes.companyId, companyId));
    const byStatus = (s: string) => allQuotes.filter(q => q.status === s);
    const sumVal = (arr: typeof allQuotes) => arr.reduce((s, q) => s + Number(q.total || 0), 0);
    const draft = byStatus("draft");
    const sent = byStatus("sent");
    const viewed = byStatus("viewed");
    const approved = byStatus("approved");
    const rejected = byStatus("rejected");
    const total = allQuotes.length;
    const pending = draft.length + sent.length + viewed.length;
    const decided = approved.length + rejected.length;
    const approvalRate = decided > 0 ? Math.round((approved.length / decided) * 100) : 0;
    return {
      total, pending, approved: approved.length, rejected: rejected.length, approvalRate,
      draftCount: draft.length, sentCount: sent.length, viewedCount: viewed.length,
      approvedCount: approved.length, rejectedCount: rejected.length,
      approvedValue: sumVal(approved), pendingValue: sumVal([...draft, ...sent, ...viewed]),
    };
  }

  // ── Contact Persons ───────────────────────────────────────────────────────
  async createContactPerson(data: InsertContactPerson): Promise<ContactPerson> {
    const [cp] = await db.insert(contactPersons).values(data).returning();
    return cp;
  }

  async getContactPersonsByCustomer(customerId: number): Promise<ContactPerson[]> {
    return db.select().from(contactPersons).where(eq(contactPersons.customerId, customerId)).orderBy(contactPersons.createdAt);
  }

  async getContactPersonsByCompany(companyId: number): Promise<Array<ContactPerson & { customerName: string; customerCompanyId: number | null }>> {
    const rows = await db
      .select({
        cp: contactPersons,
        customerName: customers.name,
        customerCompanyId: customers.companyId,
      })
      .from(contactPersons)
      .innerJoin(customers, eq(contactPersons.customerId, customers.id))
      .where(eq(customers.companyId, companyId))
      .orderBy(contactPersons.createdAt);
    return rows.map(r => ({ ...r.cp, customerName: r.customerName, customerCompanyId: r.customerCompanyId }));
  }

  async updateContactPerson(id: number, data: Partial<InsertContactPerson>): Promise<ContactPerson | undefined> {
    const [cp] = await db.update(contactPersons).set(data).where(eq(contactPersons.id, id)).returning();
    return cp;
  }

  async updateContactPersonForCompany(id: number, companyId: number, data: Partial<InsertContactPerson>): Promise<ContactPerson | undefined> {
    // Verify the contact person belongs to a customer in this company before updating
    const [existing] = await db
      .select({ cp: contactPersons })
      .from(contactPersons)
      .innerJoin(customers, eq(contactPersons.customerId, customers.id))
      .where(and(eq(contactPersons.id, id), eq(customers.companyId, companyId)));
    if (!existing) return undefined;
    const [cp] = await db.update(contactPersons).set(data).where(eq(contactPersons.id, id)).returning();
    return cp;
  }

  async deleteContactPerson(id: number): Promise<void> {
    await db.delete(contactPersons).where(eq(contactPersons.id, id));
  }

  async deleteContactPersonForCompany(id: number, companyId: number): Promise<boolean> {
    // Only delete if the contact's parent customer belongs to this company.
    const [existing] = await db
      .select({ cpId: contactPersons.id })
      .from(contactPersons)
      .innerJoin(customers, eq(contactPersons.customerId, customers.id))
      .where(and(eq(contactPersons.id, id), eq(customers.companyId, companyId)));
    if (!existing) return false;
    await db.delete(contactPersons).where(eq(contactPersons.id, id));
    return true;
  }

  // ── Products ─────────────────────────────────────────────────────────────
  async createProduct(data: InsertProduct): Promise<Product> {
    const [product] = await db.insert(products).values(data).returning();
    return product;
  }

  async getProduct(id: number, companyId: number): Promise<Product | undefined> {
    const [product] = await db.select().from(products).where(and(eq(products.id, id), eq(products.companyId, companyId)));
    return product;
  }

  async getAllProducts(companyId: number, accessibleUserIds?: number[] | null): Promise<Product[]> {
    if (accessibleUserIds !== undefined && accessibleUserIds !== null) {
      if (accessibleUserIds.length === 0) return [];
      return db.select().from(products)
        .where(and(eq(products.companyId, companyId), inArray(products.createdBy, accessibleUserIds)))
        .orderBy(desc(products.createdAt));
    }
    return db.select().from(products).where(eq(products.companyId, companyId)).orderBy(desc(products.createdAt));
  }

  async searchProducts(query: string, companyId: number, accessibleUserIds?: number[] | null): Promise<Product[]> {
    if (!query.trim()) return this.getAllProducts(companyId, accessibleUserIds);
    const conds = [
      eq(products.companyId, companyId),
      or(ilike(products.name, `%${query}%`), ilike(products.sku, `%${query}%`))!,
    ];
    if (accessibleUserIds !== undefined && accessibleUserIds !== null) {
      if (accessibleUserIds.length === 0) return [];
      conds.push(inArray(products.createdBy, accessibleUserIds));
    }
    return db.select().from(products).where(and(...conds)).orderBy(products.name);
  }

  async updateProduct(id: number, companyId: number, data: Partial<InsertProduct>): Promise<Product | undefined> {
    const [product] = await db.update(products).set(data).where(and(eq(products.id, id), eq(products.companyId, companyId))).returning();
    return product;
  }

  async deleteProduct(id: number, companyId: number): Promise<void> {
    await db.delete(products).where(and(eq(products.id, id), eq(products.companyId, companyId)));
  }

  async getLowStockProducts(companyId: number, accessibleUserIds?: number[] | null): Promise<Product[]> {
    if (accessibleUserIds !== undefined && accessibleUserIds !== null && accessibleUserIds.length === 0) return [];
    const conds = [eq(products.companyId, companyId)];
    if (accessibleUserIds !== undefined && accessibleUserIds !== null) {
      conds.push(inArray(products.createdBy, accessibleUserIds));
    }
    const allProducts = await db.select().from(products).where(and(...conds));
    return allProducts.filter(p => p.minStockQuantity > 0 && p.stockQuantity <= p.minStockQuantity);
  }

  // ── Bank Accounts ────────────────────────────────────────────────────────
  async createBankAccount(data: InsertBankAccount): Promise<BankAccount> {
    if (data.isDefault && data.companyId) {
      await db.update(bankAccounts).set({ isDefault: false }).where(eq(bankAccounts.companyId, data.companyId));
    }
    const [account] = await db.insert(bankAccounts).values(data).returning();
    return account;
  }

  async getBankAccount(id: number, companyId: number): Promise<BankAccount | undefined> {
    const [account] = await db.select().from(bankAccounts).where(and(eq(bankAccounts.id, id), eq(bankAccounts.companyId, companyId)));
    return account;
  }

  async getAllBankAccounts(companyId: number, accessibleUserIds?: number[] | null): Promise<BankAccount[]> {
    if (accessibleUserIds !== undefined && accessibleUserIds !== null) {
      if (accessibleUserIds.length === 0) return [];
      return db.select().from(bankAccounts)
        .where(and(eq(bankAccounts.companyId, companyId), inArray(bankAccounts.createdBy, accessibleUserIds)))
        .orderBy(desc(bankAccounts.isDefault), bankAccounts.bankName);
    }
    return db.select().from(bankAccounts).where(eq(bankAccounts.companyId, companyId)).orderBy(desc(bankAccounts.isDefault), bankAccounts.bankName);
  }

  async getDefaultBankAccount(companyId: number): Promise<BankAccount | undefined> {
    const [account] = await db.select().from(bankAccounts).where(and(eq(bankAccounts.companyId, companyId), eq(bankAccounts.isDefault, true)));
    return account;
  }

  async updateBankAccount(id: number, companyId: number, data: Partial<InsertBankAccount>): Promise<BankAccount | undefined> {
    if (data.isDefault) {
      await db.update(bankAccounts).set({ isDefault: false }).where(eq(bankAccounts.companyId, companyId));
    }
    const [account] = await db.update(bankAccounts).set(data).where(and(eq(bankAccounts.id, id), eq(bankAccounts.companyId, companyId))).returning();
    return account;
  }

  async deleteBankAccount(id: number, companyId: number): Promise<void> {
    await db.delete(bankAccounts).where(and(eq(bankAccounts.id, id), eq(bankAccounts.companyId, companyId)));
  }

  // ── Notes ────────────────────────────────────────────────────────────────
  private async getTagsForNotes(noteIds: number[]): Promise<Map<number, NoteTag[]>> {
    if (noteIds.length === 0) return new Map();
    const rows = await db
      .select({ noteId: notesToNoteTags.noteId, tag: noteTags })
      .from(notesToNoteTags)
      .innerJoin(noteTags, eq(notesToNoteTags.noteTagId, noteTags.id))
      .where(inArray(notesToNoteTags.noteId, noteIds));
    const map = new Map<number, NoteTag[]>();
    for (const row of rows) {
      if (!map.has(row.noteId)) map.set(row.noteId, []);
      map.get(row.noteId)!.push(row.tag);
    }
    return map;
  }

  private async setNoteTags(noteId: number, tagIds: number[]): Promise<void> {
    await db.delete(notesToNoteTags).where(eq(notesToNoteTags.noteId, noteId));
    if (tagIds.length > 0) {
      await db.insert(notesToNoteTags).values(tagIds.map(tid => ({ noteId, noteTagId: tid })));
    }
  }

  async createNote(data: InsertNote, tagIds: number[] = []): Promise<NoteWithTags> {
    const [note] = await db.insert(notes).values(data).returning();
    if (tagIds.length > 0) await this.setNoteTags(note.id, tagIds);
    const tagMap = await this.getTagsForNotes([note.id]);
    return { ...note, tags: tagMap.get(note.id) ?? [] };
  }

  async updateNote(id: number, companyId: number, data: Partial<InsertNote>, tagIds?: number[]): Promise<NoteWithTags | undefined> {
    const [note] = await db.update(notes).set(data).where(and(eq(notes.id, id), eq(notes.companyId, companyId))).returning();
    if (!note) return undefined;
    if (tagIds !== undefined) await this.setNoteTags(id, tagIds);
    const tagMap = await this.getTagsForNotes([id]);
    return { ...note, tags: tagMap.get(id) ?? [] };
  }

  async deleteNote(id: number, companyId: number): Promise<void> {
    await db.delete(notes).where(and(eq(notes.id, id), eq(notes.companyId, companyId)));
  }

  async getNote(id: number, companyId: number): Promise<Note | undefined> {
    const [note] = await db.select().from(notes).where(and(eq(notes.id, id), eq(notes.companyId, companyId)));
    return note;
  }

  async getNotesByCustomer(customerId: number, companyId: number, accessibleUserIds?: number[] | null): Promise<NoteWithTags[]> {
    const conds = [eq(notes.customerId, customerId), eq(notes.companyId, companyId)];
    if (accessibleUserIds !== undefined && accessibleUserIds !== null) {
      if (accessibleUserIds.length === 0) return [];
      conds.push(inArray(notes.createdBy, accessibleUserIds));
    }
    const rows = await db.select().from(notes).where(and(...conds)).orderBy(desc(notes.createdAt));
    const ids = rows.map(n => n.id);
    const tagMap = await this.getTagsForNotes(ids);
    return rows.map(n => ({ ...n, tags: tagMap.get(n.id) ?? [] }));
  }

  async getAllNotes(companyId: number, filters?: { startDate?: Date; endDate?: Date; tagIds?: number[] }, accessibleUserIds?: number[] | null): Promise<NoteWithTags[]> {
    if (accessibleUserIds !== undefined && accessibleUserIds !== null && accessibleUserIds.length === 0) return [];
    let conditions: any[] = [eq(notes.companyId, companyId)];
    if (filters?.startDate) conditions.push(gte(notes.createdAt, filters.startDate));
    if (filters?.endDate) conditions.push(lte(notes.createdAt, filters.endDate));
    if (accessibleUserIds !== undefined && accessibleUserIds !== null) {
      conditions.push(inArray(notes.createdBy, accessibleUserIds));
    }

    let rows: Note[];
    if (filters?.tagIds && filters.tagIds.length > 0) {
      const taggedNoteIds = await db
        .selectDistinct({ noteId: notesToNoteTags.noteId })
        .from(notesToNoteTags)
        .where(inArray(notesToNoteTags.noteTagId, filters.tagIds));
      const ids = taggedNoteIds.map(r => r.noteId);
      if (ids.length === 0) return [];
      conditions.push(inArray(notes.id, ids));
    }

    rows = await db.select().from(notes).where(and(...conditions)).orderBy(desc(notes.createdAt));

    const ids = rows.map(n => n.id);
    const tagMap = await this.getTagsForNotes(ids);
    return rows.map(n => ({ ...n, tags: tagMap.get(n.id) ?? [] }));
  }

  // ── Note Tags ────────────────────────────────────────────────────────────
  async getAllNoteTags(companyId: number): Promise<NoteTag[]> {
    return db.select().from(noteTags).where(eq(noteTags.companyId, companyId)).orderBy(asc(noteTags.name));
  }

  async createNoteTag(data: InsertNoteTag): Promise<NoteTag> {
    const [tag] = await db.insert(noteTags).values(data).returning();
    return tag;
  }

  async updateNoteTag(id: number, companyId: number, data: Partial<InsertNoteTag>): Promise<NoteTag | undefined> {
    const [tag] = await db.update(noteTags).set(data).where(and(eq(noteTags.id, id), eq(noteTags.companyId, companyId))).returning();
    return tag;
  }

  async deleteNoteTag(id: number, companyId: number): Promise<void> {
    await db.delete(noteTags).where(and(eq(noteTags.id, id), eq(noteTags.companyId, companyId)));
  }

  // ── Calendar Events ───────────────────────────────────────────────────────
  async createCalendarEvent(data: InsertCalendarEvent): Promise<CalendarEvent> {
    const [event] = await db.insert(calendarEvents).values(data).returning();
    return event;
  }

  async updateCalendarEvent(id: number, companyId: number, data: Partial<InsertCalendarEvent>): Promise<CalendarEvent | undefined> {
    const [event] = await db.update(calendarEvents).set(data).where(and(eq(calendarEvents.id, id), eq(calendarEvents.companyId, companyId))).returning();
    return event;
  }

  async deleteCalendarEventByNoteId(noteId: number): Promise<void> {
    await db.delete(calendarEvents).where(eq(calendarEvents.noteId, noteId));
  }

  async getCalendarEventByNoteId(noteId: number): Promise<CalendarEvent | undefined> {
    const [event] = await db.select().from(calendarEvents).where(eq(calendarEvents.noteId, noteId));
    return event;
  }

  async getReminderEventByNoteId(noteId: number): Promise<CalendarEvent | undefined> {
    const rows = await db.select().from(calendarEvents).where(eq(calendarEvents.noteId, noteId));
    return rows.find(e => e.title.startsWith("Reminder:") || e.title.startsWith("Hatırlatma:"));
  }

  async deleteReminderEventByNoteId(noteId: number): Promise<void> {
    const rows = await db.select().from(calendarEvents).where(eq(calendarEvents.noteId, noteId));
    const reminderEvents = rows.filter(e => e.title.startsWith("Reminder:") || e.title.startsWith("Hatırlatma:"));
    for (const ev of reminderEvents) {
      await db.delete(calendarEvents).where(eq(calendarEvents.id, ev.id));
    }
  }

  async getNotesWithUpcomingReminders(companyId: number, withinHours: number, accessibleUserIds?: number[] | null): Promise<NoteWithTags[]> {
    if (accessibleUserIds !== undefined && accessibleUserIds !== null && accessibleUserIds.length === 0) return [];
    const now = new Date();
    const cutoff = new Date(now.getTime() + withinHours * 60 * 60 * 1000);
    const conds = [
      eq(notes.companyId, companyId),
      gte(notes.reminderAt, now),
      lte(notes.reminderAt, cutoff),
    ];
    if (accessibleUserIds !== undefined && accessibleUserIds !== null) {
      conds.push(inArray(notes.createdBy, accessibleUserIds));
    }
    const rows = await db.select().from(notes).where(and(...conds)).orderBy(notes.reminderAt);
    if (rows.length === 0) return [];
    const tagMap = await this.getTagsForNotes(rows.map(n => n.id));
    return rows.map(n => ({ ...n, tags: tagMap.get(n.id) ?? [] }));
  }

  async getUpcomingCalendarEvents(companyId: number, withinHours: number = 24, accessibleUserIds?: number[] | null): Promise<CalendarEvent[]> {
    if (accessibleUserIds !== undefined && accessibleUserIds !== null && accessibleUserIds.length === 0) return [];
    const now = new Date();
    const cutoff = new Date(now.getTime() + withinHours * 60 * 60 * 1000);
    const conds = [
      eq(calendarEvents.companyId, companyId),
      gte(calendarEvents.startTime, now),
      lte(calendarEvents.startTime, cutoff),
    ];
    if (accessibleUserIds !== undefined && accessibleUserIds !== null) {
      conds.push(inArray(calendarEvents.createdBy, accessibleUserIds));
    }
    return db.select().from(calendarEvents).where(and(...conds)).orderBy(calendarEvents.startTime);
  }

  async getAllCalendarEvents(companyId: number, accessibleUserIds?: number[] | null): Promise<CalendarEvent[]> {
    if (accessibleUserIds !== undefined && accessibleUserIds !== null) {
      if (accessibleUserIds.length === 0) return [];
      return db.select().from(calendarEvents)
        .where(and(eq(calendarEvents.companyId, companyId), inArray(calendarEvents.createdBy, accessibleUserIds)))
        .orderBy(calendarEvents.startTime);
    }
    return db.select().from(calendarEvents).where(eq(calendarEvents.companyId, companyId)).orderBy(calendarEvents.startTime);
  }

  async getOverdueProformas(companyId: number, olderThanDays: number): Promise<Quote[]> {
    const cutoff = new Date(Date.now() - olderThanDays * 24 * 60 * 60 * 1000);
    return db.select().from(quotes)
      .where(and(
        eq(quotes.companyId, companyId),
        eq(quotes.type, "proforma"),
        lt(quotes.createdAt, cutoff),
        or(eq(quotes.status, "draft"), eq(quotes.status, "sent"), eq(quotes.status, "viewed"))!
      ))
      .orderBy(quotes.createdAt);
  }

  // ── Conversations ─────────────────────────────────────────────────────────
  async getConversation(id: number, companyId: number): Promise<Conversation | undefined> {
    const [conversation] = await db.select().from(conversations).where(and(eq(conversations.id, id), eq(conversations.companyId, companyId)));
    return conversation;
  }

  async getAllConversations(companyId: number, accessibleUserIds?: number[] | null): Promise<Conversation[]> {
    if (accessibleUserIds !== undefined && accessibleUserIds !== null) {
      if (accessibleUserIds.length === 0) return [];
      return db.select().from(conversations)
        .where(and(eq(conversations.companyId, companyId), inArray(conversations.createdBy, accessibleUserIds)))
        .orderBy(desc(conversations.createdAt));
    }
    return db.select().from(conversations).where(eq(conversations.companyId, companyId)).orderBy(desc(conversations.createdAt));
  }

  async createConversation(companyId: number, title: string, createdBy: number | null = null): Promise<Conversation> {
    const [conversation] = await db.insert(conversations).values({ companyId, title, createdBy }).returning();
    return conversation;
  }

  async deleteConversation(id: number, companyId: number): Promise<void> {
    const [conv] = await db.select().from(conversations).where(and(eq(conversations.id, id), eq(conversations.companyId, companyId)));
    if (conv) {
      await db.delete(messages).where(eq(messages.conversationId, id));
      await db.delete(conversations).where(eq(conversations.id, id));
    }
  }

  async getMessagesByConversation(conversationId: number): Promise<Message[]> {
    return db.select().from(messages).where(eq(messages.conversationId, conversationId)).orderBy(messages.createdAt);
  }

  async createMessage(conversationId: number, role: string, content: string): Promise<Message> {
    const [message] = await db.insert(messages).values({ conversationId, role, content }).returning();
    return message;
  }

  // ── Password Reset ────────────────────────────────────────────────────────
  async createPasswordResetToken(userId: number, token: string, expiresAt: Date): Promise<PasswordResetToken> {
    await db.delete(passwordResetTokens).where(eq(passwordResetTokens.userId, userId));
    const [record] = await db.insert(passwordResetTokens).values({ userId, token, expiresAt }).returning();
    return record;
  }

  async getPasswordResetToken(token: string): Promise<PasswordResetToken | undefined> {
    const [record] = await db.select().from(passwordResetTokens).where(eq(passwordResetTokens.token, token));
    return record;
  }

  async markPasswordResetTokenUsed(token: string): Promise<void> {
    await db.update(passwordResetTokens).set({ used: true }).where(eq(passwordResetTokens.token, token));
  }

  async deleteExpiredPasswordResetTokens(): Promise<void> {
    await db.delete(passwordResetTokens).where(lt(passwordResetTokens.expiresAt, new Date()));
  }

  // ── Document Sequences ────────────────────────────────────────────────────
  async getNextDocumentSequence(docType: string, date: string): Promise<number> {
    const result = await pool.query(
      `INSERT INTO document_sequences (doc_type, date, sequence)
       VALUES ($1, $2, 1)
       ON CONFLICT (doc_type, date)
       DO UPDATE SET sequence = document_sequences.sequence + 1
       RETURNING sequence`,
      [docType, date]
    );
    return result.rows[0].sequence;
  }

  // ── Admin ─────────────────────────────────────────────────────────────────
  async getAllUsers(companyId?: number): Promise<User[]> {
    if (companyId !== undefined) {
      return db.select().from(users).where(eq(users.companyId, companyId)).orderBy(asc(users.createdAt));
    }
    return db.select().from(users).orderBy(asc(users.createdAt));
  }

  async updateUserRole(id: number, role: string): Promise<User | undefined> {
    const [user] = await db.update(users).set({ role }).where(eq(users.id, id)).returning();
    return user;
  }

  async deleteUser(id: number): Promise<void> {
    await db.delete(users).where(eq(users.id, id));
  }

  async countUsers(): Promise<number> {
    const result = await pool.query("SELECT COUNT(*) FROM users");
    return parseInt(result.rows[0].count, 10);
  }

  // ── Invite Tokens ─────────────────────────────────────────────────────────
  async createInviteToken(companyId: number, email: string, role: string, createdBy: number): Promise<InviteToken> {
    const crypto = await import("crypto");
    const token = crypto.randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 7 * 24 * 60 * 60 * 1000);
    await db.delete(inviteTokens).where(and(eq(inviteTokens.email, email.toLowerCase()), eq(inviteTokens.used, false)));
    const [invite] = await db.insert(inviteTokens).values({ companyId, email: email.toLowerCase(), role, token, expiresAt, createdBy }).returning();
    return invite;
  }

  async getInviteToken(token: string): Promise<InviteToken | undefined> {
    const [invite] = await db.select().from(inviteTokens).where(eq(inviteTokens.token, token));
    return invite;
  }

  async markInviteTokenUsed(token: string): Promise<void> {
    await db.update(inviteTokens).set({ used: true }).where(eq(inviteTokens.token, token));
  }

  async getActiveInvites(companyId: number): Promise<InviteToken[]> {
    return db.select().from(inviteTokens).where(and(eq(inviteTokens.companyId, companyId), eq(inviteTokens.used, false), gte(inviteTokens.expiresAt, new Date()))).orderBy(desc(inviteTokens.createdAt));
  }

  // ── Audit Logs ────────────────────────────────────────────────────────────
  async createAuditLog(userId: number | null, userName: string | null, action: string, entityType: string, entityId?: number | null, entityLabel?: string | null): Promise<AuditLog> {
    const [log] = await db.insert(auditLogs).values({ userId, userName, action, entityType, entityId: entityId ?? null, entityLabel: entityLabel ?? null }).returning();
    return log;
  }

  async getAuditLogs(limit = 100): Promise<AuditLog[]> {
    return db.select().from(auditLogs).orderBy(desc(auditLogs.createdAt)).limit(limit);
  }

  // ── Estimates ─────────────────────────────────────────────────────────────
  async createEstimate(data: InsertEstimate): Promise<Estimate> {
    const [est] = await db.insert(estimates).values(data).returning();
    return est;
  }

  async getEstimate(id: number, companyId: number): Promise<Estimate | undefined> {
    const [est] = await db.select().from(estimates).where(and(eq(estimates.id, id), eq(estimates.companyId, companyId)));
    return est;
  }

  async getEstimateByPublicId(publicId: string): Promise<Estimate | undefined> {
    const [est] = await db.select().from(estimates).where(eq(estimates.publicId, publicId));
    return est;
  }

  async getAllEstimates(companyId: number, accessibleUserIds?: number[] | null): Promise<Estimate[]> {
    // null = global (no ownership filter), [] = no access, non-empty = restrict to those creators.
    if (accessibleUserIds !== undefined && accessibleUserIds !== null) {
      if (accessibleUserIds.length === 0) return [];
      return db.select().from(estimates)
        .where(and(eq(estimates.companyId, companyId), inArray(estimates.createdBy, accessibleUserIds)))
        .orderBy(desc(estimates.createdAt));
    }
    return db.select().from(estimates).where(eq(estimates.companyId, companyId)).orderBy(desc(estimates.createdAt));
  }

  async getEstimatesWithValidUntil(companyId: number): Promise<Estimate[]> {
    return db.select().from(estimates)
      .where(and(eq(estimates.companyId, companyId), isNotNull(estimates.validUntil)))
      .orderBy(asc(estimates.validUntil));
  }

  async expireOverdueEstimates(companyId: number): Promise<number> {
    const now = new Date();
    const result = await db.update(estimates)
      .set({ status: "expired" })
      .where(
        and(
          eq(estimates.companyId, companyId),
          lt(estimates.validUntil, now),
          inArray(estimates.status, ["draft", "sent"])
        )
      )
      .returning({ id: estimates.id });
    return result.length;
  }

  async updateEstimate(id: number, companyId: number, data: Partial<InsertEstimate>): Promise<Estimate | undefined> {
    const [est] = await db.update(estimates).set(data).where(and(eq(estimates.id, id), eq(estimates.companyId, companyId))).returning();
    return est;
  }

  async deleteEstimate(id: number, companyId: number): Promise<void> {
    await db.delete(estimates).where(and(eq(estimates.id, id), eq(estimates.companyId, companyId)));
  }

  async getCustomerDocumentCounts(companyId: number): Promise<{ customerId: number; estimates: number; proformas: number; invoices: number }[]> {
    const result = await pool.query(`
      SELECT
        customer_id AS "customerId",
        SUM(est_count) AS estimates,
        SUM(proforma_count) AS proformas,
        SUM(invoice_count) AS invoices
      FROM (
        SELECT customer_id, COUNT(*) AS est_count, 0 AS proforma_count, 0 AS invoice_count
        FROM estimates
        WHERE customer_id IS NOT NULL AND company_id = $1
        GROUP BY customer_id
        UNION ALL
        SELECT customer_id, 0 AS est_count,
          COUNT(CASE WHEN type = 'proforma' THEN 1 END) AS proforma_count,
          COUNT(CASE WHEN type = 'invoice' THEN 1 END) AS invoice_count
        FROM quotes
        WHERE customer_id IS NOT NULL AND company_id = $1
        GROUP BY customer_id
      ) sub
      GROUP BY customer_id
    `, [companyId]);
    return result.rows.map((r: any) => ({
      customerId: Number(r.customerId),
      estimates: Number(r.estimates),
      proformas: Number(r.proformas),
      invoices: Number(r.invoices),
    }));
  }

  // ── Pipeline ──────────────────────────────────────────────────────────────
  async getAllPipelineStages(companyId: number): Promise<PipelineStage[]> {
    return db.select().from(pipelineStages).where(eq(pipelineStages.companyId, companyId)).orderBy(asc(pipelineStages.sortOrder));
  }

  async createPipelineStage(data: InsertPipelineStage): Promise<PipelineStage> {
    const [stage] = await db.insert(pipelineStages).values(data).returning();
    return stage;
  }

  async updatePipelineStage(id: number, companyId: number, data: Partial<InsertPipelineStage>): Promise<PipelineStage | undefined> {
    const [stage] = await db.update(pipelineStages).set(data).where(and(eq(pipelineStages.id, id), eq(pipelineStages.companyId, companyId))).returning();
    return stage;
  }

  async deletePipelineStage(id: number, companyId: number): Promise<void> {
    await db.delete(pipelineStages).where(and(eq(pipelineStages.id, id), eq(pipelineStages.companyId, companyId)));
  }

  async getAllPipelineDeals(companyId: number): Promise<PipelineDeal[]> {
    return db.select().from(pipelineDeals).where(eq(pipelineDeals.companyId, companyId)).orderBy(asc(pipelineDeals.sortOrder), desc(pipelineDeals.createdAt));
  }

  async createPipelineDeal(data: InsertPipelineDeal): Promise<PipelineDeal> {
    const [deal] = await db.insert(pipelineDeals).values(data).returning();
    return deal;
  }

  async getPipelineDeal(id: number, companyId: number): Promise<PipelineDeal | undefined> {
    const [deal] = await db.select().from(pipelineDeals).where(and(eq(pipelineDeals.id, id), eq(pipelineDeals.companyId, companyId)));
    return deal;
  }

  async updatePipelineDeal(id: number, companyId: number, data: Partial<InsertPipelineDeal>): Promise<PipelineDeal | undefined> {
    const [deal] = await db.update(pipelineDeals).set(data).where(and(eq(pipelineDeals.id, id), eq(pipelineDeals.companyId, companyId))).returning();
    return deal;
  }

  async deletePipelineDeal(id: number, companyId: number): Promise<void> {
    await db.delete(pipelineDeals).where(and(eq(pipelineDeals.id, id), eq(pipelineDeals.companyId, companyId)));
  }

  // ── Email Templates ───────────────────────────────────────────────────────
  async getAllEmailTemplates(companyId: number): Promise<EmailTemplate[]> {
    return db.select().from(emailTemplates).where(eq(emailTemplates.companyId, companyId)).orderBy(asc(emailTemplates.templateType));
  }

  async getEmailTemplate(companyId: number, templateType: string): Promise<EmailTemplate | undefined> {
    const [row] = await db.select().from(emailTemplates).where(and(eq(emailTemplates.companyId, companyId), eq(emailTemplates.templateType, templateType)));
    return row;
  }

  async upsertEmailTemplate(data: InsertEmailTemplate): Promise<EmailTemplate> {
    if (!data.companyId) throw new Error("companyId required for email template");
    const existing = await this.getEmailTemplate(data.companyId, data.templateType);
    if (existing) {
      const [row] = await db
        .update(emailTemplates)
        .set({ subject: data.subject, body: data.body, updatedAt: new Date() })
        .where(and(eq(emailTemplates.companyId, data.companyId), eq(emailTemplates.templateType, data.templateType)))
        .returning();
      return row;
    }
    const [row] = await db.insert(emailTemplates).values(data).returning();
    return row;
  }

  getEmailTemplateDefaults(): Record<string, { subject: string; body: string }> {
    return {
      document_send: {
        subject: "Your [DocumentType] from [CompanyName]",
        body: "Dear [ClientName],\n\nThank you for your interest in our company, products, and services. Please find your [DocumentType] ([DocumentNumber]) attached to this email.\n\nIf you have any further questions, please do not hesitate to contact us.\n\nBest Regards,\n[SenderName]",
      },
      payment_reminder: {
        subject: "Reminder: Pending [DocumentType] - [DocumentNumber]",
        body: "Dear [ClientName],\n\nThis is a gentle reminder regarding your pending [DocumentType] ([DocumentNumber]) for the amount of [TotalAmount]. Please find the document attached for your reference.\n\nIf you have already processed the payment or have any questions, please let us know.\n\nBest Regards,\n[SenderName]",
      },
    };
  }

  async seedEmailTemplates(companyId: number): Promise<void> {
    const existing = await this.getAllEmailTemplates(companyId);
    if (existing.length > 0) return;

    const defaultsMap = this.getEmailTemplateDefaults();
    const defaults: InsertEmailTemplate[] = Object.entries(defaultsMap).map(([templateType, { subject, body }]) => ({
      companyId,
      templateType,
      subject,
      body,
    }));

    for (const tpl of defaults) {
      await db.insert(emailTemplates).values(tpl).onConflictDoNothing();
    }
  }

  async seedCompanyDefaults(companyId: number): Promise<void> {
    // Seed pipeline stages
    const existingStages = await this.getAllPipelineStages(companyId);
    if (existingStages.length === 0) {
      const defaultStages = [
        { companyId, name: "Lead",              color: "blue",   sortOrder: 0 },
        { companyId, name: "Qualified",         color: "violet", sortOrder: 1 },
        { companyId, name: "Proposal Sent",     color: "yellow", sortOrder: 2 },
        { companyId, name: "Negotiation",       color: "orange", sortOrder: 3 },
        { companyId, name: "Won",               color: "green",  sortOrder: 4 },
        { companyId, name: "Lost",              color: "red",    sortOrder: 5 },
        { companyId, name: "Archived",          color: "slate",  sortOrder: 6 },
      ];
      for (const stage of defaultStages) {
        await db.insert(pipelineStages).values(stage).onConflictDoNothing();
      }
    }

    // Seed note tags
    const existingTags = await db.select().from(noteTags).where(eq(noteTags.companyId, companyId));
    if (existingTags.length === 0) {
      const defaultNoteTags = [
        { companyId, name: "Follow-up", colorCode: "#f97316" },
        { companyId, name: "Important", colorCode: "#ef4444" },
        { companyId, name: "Call",      colorCode: "#3b82f6" },
        { companyId, name: "Meeting",   colorCode: "#8b5cf6" },
        { companyId, name: "Task",      colorCode: "#22c55e" },
        { companyId, name: "Idea",      colorCode: "#eab308" },
      ];
      for (const tag of defaultNoteTags) {
        await db.insert(noteTags).values(tag).onConflictDoNothing();
      }
    }
  }

  // ── Transactions ──────────────────────────────────────────────────────────
  async createTransaction(data: InsertTransaction): Promise<Transaction> {
    const [tx] = await db.insert(transactions).values(data).returning();
    return tx;
  }

  async createTransactionIdempotent(data: InsertTransaction): Promise<Transaction | null> {
    const [tx] = await db.insert(transactions).values(data).onConflictDoNothing().returning();
    return tx ?? null;
  }

  async deleteInvoiceIssuedTransaction(documentId: number, companyId: number): Promise<void> {
    await db.delete(transactions).where(
      and(
        eq(transactions.documentId, documentId),
        eq(transactions.companyId, companyId),
        eq(transactions.type, "INVOICE_ISSUED")
      )
    );
  }

  async deleteTransaction(id: number, companyId: number): Promise<void> {
    await db.transaction(async (trx) => {
      const [tx] = await trx.select().from(transactions)
        .where(and(eq(transactions.id, id), eq(transactions.companyId, companyId)));
      if (!tx) throw new Error("Transaction not found");
      if (tx.type !== "PAYMENT_RECEIVED" && tx.type !== "REFUND_ISSUED") {
        throw new Error("Only PAYMENT_RECEIVED and REFUND_ISSUED transactions can be deleted");
      }

      // Reverse the bank balance effect
      if (tx.bankAccountId) {
        const delta = tx.type === "PAYMENT_RECEIVED"
          ? `-${tx.amount}`
          : `${tx.amount}`;
        await trx.update(bankAccounts)
          .set({ currentBalance: sqlExpr`current_balance + ${delta}` })
          .where(and(eq(bankAccounts.id, tx.bankAccountId), eq(bankAccounts.companyId, companyId)));
      }

      // Delete the transaction
      await trx.delete(transactions).where(eq(transactions.id, id));

      // If linked to a document, recalculate its payment status using net paid (payments minus refunds)
      if (tx.documentId) {
        const remaining = await trx.select().from(transactions)
          .where(and(
            eq(transactions.documentId, tx.documentId),
            eq(transactions.companyId, companyId),
            or(eq(transactions.type, "PAYMENT_RECEIVED"), eq(transactions.type, "REFUND_ISSUED")),
          ));
        const netPaid = remaining.reduce((sum, t) => {
          const amt = Number(t.amount);
          return t.type === "PAYMENT_RECEIVED" ? sum + amt : sum - amt;
        }, 0);
        const [doc] = await trx.select().from(quotes)
          .where(and(eq(quotes.id, tx.documentId), eq(quotes.companyId, companyId)));
        if (doc) {
          const newStatus = netPaid <= 0 ? "unpaid" : netPaid >= Number(doc.total) ? "paid" : "partial";
          await trx.update(quotes).set({ paymentStatus: newStatus })
            .where(and(eq(quotes.id, tx.documentId), eq(quotes.companyId, companyId)));
        }
      }
    });
  }

  async getTransactionsByCustomer(customerId: number, companyId: number): Promise<Transaction[]> {
    return db.select().from(transactions)
      .where(and(eq(transactions.customerId, customerId), eq(transactions.companyId, companyId)))
      .orderBy(desc(transactions.date));
  }

  async getTransactionsByCompany(companyId: number, limit = 50, offset = 0): Promise<Transaction[]> {
    return db.select().from(transactions)
      .where(eq(transactions.companyId, companyId))
      .orderBy(desc(transactions.date))
      .limit(limit)
      .offset(offset);
  }

  async getTransactionsByDocument(documentId: number, companyId: number): Promise<Transaction[]> {
    return db.select().from(transactions)
      .where(and(eq(transactions.documentId, documentId), eq(transactions.companyId, companyId)))
      .orderBy(desc(transactions.date));
  }

  async getDocumentPaymentTotals(companyId: number): Promise<Map<number, number>> {
    const results = await db
      .select({
        documentId: transactions.documentId,
        netPaid: sqlExpr<string>`
          SUM(CASE WHEN ${transactions.type} = 'PAYMENT_RECEIVED' THEN ${transactions.amount}
                   WHEN ${transactions.type} = 'REFUND_ISSUED' THEN -${transactions.amount}
                   ELSE 0 END)
        `,
      })
      .from(transactions)
      .where(
        and(
          eq(transactions.companyId, companyId),
          isNotNull(transactions.documentId)
        )
      )
      .groupBy(transactions.documentId);

    const map = new Map<number, number>();
    for (const r of results) {
      if (r.documentId !== null) {
        map.set(r.documentId, Number(r.netPaid));
      }
    }
    return map;
  }

  async processPayment(params: {
    companyId: number;
    customerId: number;
    amount: number;
    currency: string;
    bankAccountId: number;
    documentId?: number;
    notes?: string;
    date?: Date;
  }): Promise<Transaction> {
    const { companyId, customerId, amount, currency, bankAccountId, documentId, notes, date } = params;
    return await db.transaction(async (trx) => {
      // Verify bank account exists and belongs to this company before any mutations
      const [account] = await trx.select().from(bankAccounts)
        .where(and(eq(bankAccounts.id, bankAccountId), eq(bankAccounts.companyId, companyId)));
      if (!account) throw new Error(`Bank account ${bankAccountId} not found for company ${companyId}`);

      // Verify customer belongs to this company
      const [customer] = await trx.select().from(customers)
        .where(and(eq(customers.id, customerId), eq(customers.companyId, companyId)));
      if (!customer) throw new Error(`Customer ${customerId} not found for company ${companyId}`);

      // Verify document belongs to this company when provided
      if (documentId) {
        const [doc] = await trx.select().from(quotes)
          .where(and(eq(quotes.id, documentId), eq(quotes.companyId, companyId)));
        if (!doc) throw new Error(`Document ${documentId} not found for company ${companyId}`);
      }

      const [tx] = await trx.insert(transactions).values({
        companyId,
        customerId,
        date: date ?? new Date(),
        type: "PAYMENT_RECEIVED",
        amount: amount.toFixed(4),
        currency,
        bankAccountId,
        documentId: documentId ?? null,
        notes: notes ?? null,
      }).returning();

      const updated = await trx.update(bankAccounts)
        .set({ currentBalance: sqlExpr`current_balance + ${amount.toFixed(4)}` })
        .where(and(eq(bankAccounts.id, bankAccountId), eq(bankAccounts.companyId, companyId)))
        .returning();
      if (updated.length === 0) throw new Error("Failed to update bank account balance");

      if (documentId) {
        const payments = await trx.select().from(transactions)
          .where(and(
            eq(transactions.documentId, documentId),
            eq(transactions.type, "PAYMENT_RECEIVED"),
            eq(transactions.companyId, companyId),
          ));
        const totalPaid = payments.reduce((sum, t) => sum + Number(t.amount), 0);
        const [doc] = await trx.select().from(quotes)
          .where(and(eq(quotes.id, documentId), eq(quotes.companyId, companyId)));
        if (doc) {
          const newStatus = totalPaid >= Number(doc.total) ? "paid" : "partial";
          await trx.update(quotes).set({ paymentStatus: newStatus })
            .where(and(eq(quotes.id, documentId), eq(quotes.companyId, companyId)));
        }
      }

      return tx;
    });
  }

  async processRefund(params: {
    companyId: number;
    customerId: number;
    amount: number;
    currency: string;
    bankAccountId: number;
    documentId?: number;
    notes?: string;
    date?: Date;
  }): Promise<Transaction> {
    const { companyId, customerId, amount, currency, bankAccountId, documentId, notes, date } = params;
    return await db.transaction(async (trx) => {
      // Verify bank account exists and belongs to this company before any mutations
      const [account] = await trx.select().from(bankAccounts)
        .where(and(eq(bankAccounts.id, bankAccountId), eq(bankAccounts.companyId, companyId)));
      if (!account) throw new Error(`Bank account ${bankAccountId} not found for company ${companyId}`);

      // Verify customer belongs to this company
      const [customer] = await trx.select().from(customers)
        .where(and(eq(customers.id, customerId), eq(customers.companyId, companyId)));
      if (!customer) throw new Error(`Customer ${customerId} not found for company ${companyId}`);

      // Verify document belongs to this company when provided
      if (documentId) {
        const [doc] = await trx.select().from(quotes)
          .where(and(eq(quotes.id, documentId), eq(quotes.companyId, companyId)));
        if (!doc) throw new Error(`Document ${documentId} not found for company ${companyId}`);
      }

      const [tx] = await trx.insert(transactions).values({
        companyId,
        customerId,
        date: date ?? new Date(),
        type: "REFUND_ISSUED",
        amount: amount.toFixed(4),
        currency,
        bankAccountId,
        documentId: documentId ?? null,
        notes: notes ?? null,
      }).returning();

      const updated = await trx.update(bankAccounts)
        .set({ currentBalance: sqlExpr`current_balance - ${amount.toFixed(4)}` })
        .where(and(eq(bankAccounts.id, bankAccountId), eq(bankAccounts.companyId, companyId)))
        .returning();
      if (updated.length === 0) throw new Error("Failed to update bank account balance");

      return tx;
    });
  }
}

export const storage = new DatabaseStorage();
