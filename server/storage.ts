import { db } from "./db";
import { quotes, quoteViews, conversations, messages } from "@shared/schema";
import type { Quote, InsertQuote, QuoteView, InsertQuoteView, Conversation, Message } from "@shared/schema";
import { eq, desc, sql, count } from "drizzle-orm";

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
