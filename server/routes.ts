import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { generateQuoteFromPrompt, getSmartSuggestions } from "./ai";
import { randomBytes } from "crypto";
import { z } from "zod";

const quoteItemSchema = z.object({
  description: z.string().min(1),
  quantity: z.number().min(1),
  unitPrice: z.number().min(0),
  optional: z.boolean().optional(),
  selected: z.boolean().optional(),
});

const createQuoteBody = z.object({
  clientName: z.string().min(1),
  clientEmail: z.string().email().nullable().optional(),
  clientPhone: z.string().nullable().optional(),
  items: z.array(quoteItemSchema).min(1),
  discount: z.number().min(0).optional().default(0),
  discountType: z.enum(["percent", "fixed"]).optional().default("percent"),
  currency: z.enum(["TRY", "USD", "EUR"]).optional().default("TRY"),
  notes: z.string().nullable().optional(),
  status: z.enum(["draft", "sent"]).optional().default("draft"),
});

function generatePublicId(): string {
  return randomBytes(6).toString("hex");
}

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {

  app.get("/api/quotes", async (_req, res) => {
    try {
      const allQuotes = await storage.getAllQuotes();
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
      const { clientName, clientEmail, clientPhone, items, discount, discountType, currency, notes, status } = parsed.data;
      const quoteItems = items;
      const subtotal = quoteItems.reduce((sum: number, item: any) => {
        if (item.optional && !item.selected) return sum;
        return sum + (item.quantity * item.unitPrice);
      }, 0);

      let discountAmount = 0;
      if (discount) {
        discountAmount = discountType === "percent" ? subtotal * (discount / 100) : discount;
      }
      const total = subtotal - discountAmount;

      const quote = await storage.createQuote({
        publicId: generatePublicId(),
        clientName,
        clientEmail: clientEmail || null,
        clientPhone: clientPhone || null,
        items: quoteItems,
        subtotal: subtotal.toFixed(2),
        discount: (discount || 0).toString(),
        discountType: discountType || "percent",
        total: total.toFixed(2),
        currency: currency || "TRY",
        status: status || "draft",
        notes: notes || null,
      });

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
      res.json({ ...quote, views });
    } catch (error) {
      console.error("Error fetching quote:", error);
      res.status(500).json({ error: "Failed to fetch quote" });
    }
  });

  app.patch("/api/quotes/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const { clientName, clientEmail, clientPhone, items, discount, discountType, currency, notes, status } = req.body;

      const updateData: any = {};
      if (clientName !== undefined) updateData.clientName = clientName;
      if (clientEmail !== undefined) updateData.clientEmail = clientEmail;
      if (clientPhone !== undefined) updateData.clientPhone = clientPhone;
      if (notes !== undefined) updateData.notes = notes;
      if (currency !== undefined) updateData.currency = currency;
      if (status !== undefined) updateData.status = status;

      if (items !== undefined) {
        updateData.items = items;
        const subtotal = items.reduce((sum: number, item: any) => {
          if (item.optional && !item.selected) return sum;
          return sum + (item.quantity * item.unitPrice);
        }, 0);
        updateData.subtotal = subtotal.toFixed(2);

        const disc = discount !== undefined ? discount : 0;
        const discType = discountType || "percent";
        updateData.discount = disc.toString();
        updateData.discountType = discType;

        let discountAmount = discType === "percent" ? subtotal * (disc / 100) : disc;
        updateData.total = (subtotal - discountAmount).toFixed(2);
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
      await storage.deleteQuote(id);
      res.status(204).send();
    } catch (error) {
      console.error("Error deleting quote:", error);
      res.status(500).json({ error: "Failed to delete quote" });
    }
  });

  app.get("/api/quotes/public/:publicId", async (req, res) => {
    try {
      const quote = await storage.getQuoteByPublicId(req.params.publicId);
      if (!quote) return res.status(404).json({ error: "Quote not found" });

      const ip = req.headers["x-forwarded-for"] as string || req.socket.remoteAddress || "";
      const ua = req.headers["user-agent"] || "";
      await storage.trackView(quote.id, ip, ua);

      res.json(quote);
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

        const subtotal = updatedItems.reduce((sum: number, item: any) => {
          if (item.optional && !item.selected) return sum;
          return sum + (item.quantity * item.unitPrice);
        }, 0);
        updateData.subtotal = subtotal.toFixed(2);

        const disc = Number(quote.discount) || 0;
        const discType = quote.discountType || "percent";
        let discountAmount = discType === "percent" ? subtotal * (disc / 100) : disc;
        updateData.total = (subtotal - discountAmount).toFixed(2);
      }

      const updated = await storage.updateQuote(quote.id, updateData);
      res.json(updated);
    } catch (error) {
      console.error("Error approving quote:", error);
      res.status(500).json({ error: "Failed to approve quote" });
    }
  });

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

  app.get("/api/dashboard/stats", async (_req, res) => {
    try {
      const stats = await storage.getDashboardStats();
      const recentQuotes = (await storage.getAllQuotes()).slice(0, 5);
      res.json({ ...stats, recentQuotes });
    } catch (error) {
      console.error("Error fetching stats:", error);
      res.status(500).json({ error: "Failed to fetch dashboard stats" });
    }
  });

  return httpServer;
}
