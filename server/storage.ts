import { db } from "./db";
import { quotes, quoteViews, conversations, messages, products, bankAccounts } from "@shared/schema";
import type {
  Quote, InsertQuote, QuoteView, InsertQuoteView,
  Conversation, Message,
  Product, InsertProduct,
  BankAccount, InsertBankAccount,
} from "@shared/schema";
import { eq, desc, lt, ilike } from "drizzle-orm";

export interface IStorage {
  createQuote(data: InsertQuote): Promise<Quote>;
  getQuote(id: number): Promise<Quote | undefined>;
  getQuoteByPublicId(publicId: string): Promise<Quote | undefined>;
  getAllQuotes(): Promise<Quote[]>;
  updateQuote(id: number, data: Partial<InsertQuote>): Promise<Quote | undefined>;
  deleteQuote(id: number): Promise<void>;
  trackView(quoteId: number, ipAddress?: string, userAgent?: string): Promise<QuoteView>;
  getQuoteViews(quoteId: number): Promise<QuoteView[]>;
  getDashboardStats(): Promise<{ total: number; pending: number; approved: number; rejected: number; approvalRate: number }>;

  createProduct(data: InsertProduct): Promise<Product>;
  getProduct(id: number): Promise<Product | undefined>;
  getAllProducts(): Promise<Product[]>;
  searchProducts(query: string): Promise<Product[]>;
  updateProduct(id: number, data: Partial<InsertProduct>): Promise<Product | undefined>;
  deleteProduct(id: number): Promise<void>;
  getLowStockProducts(): Promise<Product[]>;

  createBankAccount(data: InsertBankAccount): Promise<BankAccount>;
  getBankAccount(id: number): Promise<BankAccount | undefined>;
  getAllBankAccounts(): Promise<BankAccount[]>;
  getDefaultBankAccount(): Promise<BankAccount | undefined>;
  updateBankAccount(id: number, data: Partial<InsertBankAccount>): Promise<BankAccount | undefined>;
  deleteBankAccount(id: number): Promise<void>;

  getConversation(id: number): Promise<Conversation | undefined>;
  getAllConversations(): Promise<Conversation[]>;
  createConversation(title: string): Promise<Conversation>;
  deleteConversation(id: number): Promise<void>;
  getMessagesByConversation(conversationId: number): Promise<Message[]>;
  createMessage(conversationId: number, role: string, content: string): Promise<Message>;
}

export class DatabaseStorage implements IStorage {
  async createQuote(data: InsertQuote): Promise<Quote> {
    const [quote] = await db.insert(quotes).values(data).returning();
    return quote;
  }

  async getQuote(id: number): Promise<Quote | undefined> {
    const [quote] = await db.select().from(quotes).where(eq(quotes.id, id));
    return quote;
  }

  async getQuoteByPublicId(publicId: string): Promise<Quote | undefined> {
    const [quote] = await db.select().from(quotes).where(eq(quotes.publicId, publicId));
    return quote;
  }

  async getAllQuotes(): Promise<Quote[]> {
    return db.select().from(quotes).orderBy(desc(quotes.createdAt));
  }

  async updateQuote(id: number, data: Partial<InsertQuote>): Promise<Quote | undefined> {
    const [quote] = await db.update(quotes).set(data).where(eq(quotes.id, id)).returning();
    return quote;
  }

  async deleteQuote(id: number): Promise<void> {
    await db.delete(quoteViews).where(eq(quoteViews.quoteId, id));
    await db.delete(quotes).where(eq(quotes.id, id));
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

  async getDashboardStats() {
    const allQuotes = await db.select().from(quotes);
    const total = allQuotes.length;
    const pending = allQuotes.filter(q => q.status === "draft" || q.status === "sent" || q.status === "viewed").length;
    const approved = allQuotes.filter(q => q.status === "approved").length;
    const rejected = allQuotes.filter(q => q.status === "rejected").length;
    const decided = approved + rejected;
    const approvalRate = decided > 0 ? Math.round((approved / decided) * 100) : 0;
    return { total, pending, approved, rejected, approvalRate };
  }

  async createProduct(data: InsertProduct): Promise<Product> {
    const [product] = await db.insert(products).values(data).returning();
    return product;
  }

  async getProduct(id: number): Promise<Product | undefined> {
    const [product] = await db.select().from(products).where(eq(products.id, id));
    return product;
  }

  async getAllProducts(): Promise<Product[]> {
    return db.select().from(products).orderBy(desc(products.createdAt));
  }

  async searchProducts(query: string): Promise<Product[]> {
    if (!query.trim()) return this.getAllProducts();
    return db.select().from(products).where(ilike(products.name, `%${query}%`)).orderBy(products.name);
  }

  async updateProduct(id: number, data: Partial<InsertProduct>): Promise<Product | undefined> {
    const [product] = await db.update(products).set(data).where(eq(products.id, id)).returning();
    return product;
  }

  async deleteProduct(id: number): Promise<void> {
    await db.delete(products).where(eq(products.id, id));
  }

  async getLowStockProducts(): Promise<Product[]> {
    const allProducts = await db.select().from(products);
    return allProducts.filter(p => p.minStockQuantity > 0 && p.stockQuantity <= p.minStockQuantity);
  }

  async createBankAccount(data: InsertBankAccount): Promise<BankAccount> {
    if (data.isDefault) {
      await db.update(bankAccounts).set({ isDefault: false });
    }
    const [account] = await db.insert(bankAccounts).values(data).returning();
    return account;
  }

  async getBankAccount(id: number): Promise<BankAccount | undefined> {
    const [account] = await db.select().from(bankAccounts).where(eq(bankAccounts.id, id));
    return account;
  }

  async getAllBankAccounts(): Promise<BankAccount[]> {
    return db.select().from(bankAccounts).orderBy(desc(bankAccounts.isDefault), bankAccounts.bankName);
  }

  async getDefaultBankAccount(): Promise<BankAccount | undefined> {
    const [account] = await db.select().from(bankAccounts).where(eq(bankAccounts.isDefault, true));
    return account;
  }

  async updateBankAccount(id: number, data: Partial<InsertBankAccount>): Promise<BankAccount | undefined> {
    if (data.isDefault) {
      await db.update(bankAccounts).set({ isDefault: false });
    }
    const [account] = await db.update(bankAccounts).set(data).where(eq(bankAccounts.id, id)).returning();
    return account;
  }

  async deleteBankAccount(id: number): Promise<void> {
    await db.delete(bankAccounts).where(eq(bankAccounts.id, id));
  }

  async getConversation(id: number): Promise<Conversation | undefined> {
    const [conversation] = await db.select().from(conversations).where(eq(conversations.id, id));
    return conversation;
  }

  async getAllConversations(): Promise<Conversation[]> {
    return db.select().from(conversations).orderBy(desc(conversations.createdAt));
  }

  async createConversation(title: string): Promise<Conversation> {
    const [conversation] = await db.insert(conversations).values({ title }).returning();
    return conversation;
  }

  async deleteConversation(id: number): Promise<void> {
    await db.delete(messages).where(eq(messages.conversationId, id));
    await db.delete(conversations).where(eq(conversations.id, id));
  }

  async getMessagesByConversation(conversationId: number): Promise<Message[]> {
    return db.select().from(messages).where(eq(messages.conversationId, conversationId)).orderBy(messages.createdAt);
  }

  async createMessage(conversationId: number, role: string, content: string): Promise<Message> {
    const [message] = await db.insert(messages).values({ conversationId, role, content }).returning();
    return message;
  }
}

export const storage = new DatabaseStorage();
