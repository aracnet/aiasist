import type { Express } from "express";
import { createServer, type Server } from "http";
import { storage } from "./storage";
import { generateQuoteFromPrompt, getSmartSuggestions } from "./ai";
import { randomBytes } from "crypto";
import { z } from "zod";
import { insertProductSchema, insertBankAccountSchema } from "@shared/schema";

const quoteItemSchema = z.object({
  description: z.string().min(1),
  quantity: z.number().min(1),
  unitPrice: z.number().min(0),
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
});

const createQuoteBody = z.object({
  clientName: z.string().min(1),
  clientEmail: z.string().email().nullable().optional(),
  clientPhone: z.string().nullable().optional(),
  items: z.array(quoteItemSchema).min(1),
  discount: z.number().min(0).optional().default(0),
  discountType: z.enum(["percent", "fixed"]).optional().default("percent"),
  currency: z.enum(["TRY", "USD", "EUR", "GBP"]).optional().default("TRY"),
  notes: z.string().nullable().optional(),
  status: z.enum(["draft", "sent"]).optional().default("draft"),
  bankAccountId: z.number().nullable().optional(),
});

function generatePublicId(): string {
  return randomBytes(6).toString("hex");
}

export async function registerRoutes(
  httpServer: Server,
  app: Express
): Promise<Server> {

  // ── Quotes ──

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
      const { clientName, clientEmail, clientPhone, items, discount, discountType, currency, notes, status, bankAccountId } = parsed.data;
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

      let resolvedBankId = bankAccountId;
      if (bankAccountId === undefined) {
        const defaultBank = await storage.getDefaultBankAccount();
        if (defaultBank) resolvedBankId = defaultBank.id;
      }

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
        bankAccountId: resolvedBankId || null,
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
      let bankAccount = null;
      if (quote.bankAccountId) {
        bankAccount = await storage.getBankAccount(quote.bankAccountId);
      }
      res.json({ ...quote, views, bankAccount });
    } catch (error) {
      console.error("Error fetching quote:", error);
      res.status(500).json({ error: "Failed to fetch quote" });
    }
  });

  app.patch("/api/quotes/:id", async (req, res) => {
    try {
      const id = parseInt(req.params.id);
      const { clientName, clientEmail, clientPhone, items, discount, discountType, currency, notes, status, bankAccountId } = req.body;

      const updateData: any = {};
      if (clientName !== undefined) updateData.clientName = clientName;
      if (clientEmail !== undefined) updateData.clientEmail = clientEmail;
      if (clientPhone !== undefined) updateData.clientPhone = clientPhone;
      if (notes !== undefined) updateData.notes = notes;
      if (currency !== undefined) updateData.currency = currency;
      if (status !== undefined) updateData.status = status;
      if (bankAccountId !== undefined) updateData.bankAccountId = bankAccountId;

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

      let bankAccount = null;
      if (quote.bankAccountId) {
        bankAccount = await storage.getBankAccount(quote.bankAccountId);
      }

      res.json({ ...quote, bankAccount });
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

  // ── Dashboard ──

  app.get("/api/dashboard/stats", async (_req, res) => {
    try {
      const stats = await storage.getDashboardStats();
      const recentQuotes = (await storage.getAllQuotes()).slice(0, 5);
      const lowStockProducts = await storage.getLowStockProducts();
      res.json({ ...stats, recentQuotes, lowStockProducts });
    } catch (error) {
      console.error("Error fetching stats:", error);
      res.status(500).json({ error: "Failed to fetch dashboard stats" });
    }
  });

  return httpServer;
}
