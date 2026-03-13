import { GoogleGenAI } from "@google/genai";
import type { QuoteItem } from "@shared/schema";

const ai = new GoogleGenAI({
  apiKey: process.env.AI_INTEGRATIONS_GEMINI_API_KEY,
  httpOptions: {
    apiVersion: "",
    baseUrl: process.env.AI_INTEGRATIONS_GEMINI_BASE_URL,
  },
});

const SYSTEM_PROMPT = `You are a professional business quote/invoice assistant. You understand both Turkish and English business terminology.

When the user describes a quote they want to create, you MUST respond with ONLY a valid JSON object (no markdown, no code blocks, no explanation) that matches this exact schema:

{
  "clientName": "string - client/customer name",
  "clientEmail": "string or null - client email if mentioned",
  "clientPhone": "string or null - client phone if mentioned",
  "items": [
    {
      "description": "string - service or product description",
      "quantity": number,
      "unitPrice": number,
      "optional": boolean - true if this is an optional add-on service
    }
  ],
  "discount": number - discount amount (0 if none),
  "discountType": "percent" or "fixed",
  "currency": "TRY" or "USD" or "EUR",
  "notes": "string or null - any additional notes"
}

Business terminology you must understand:
- Turkish: teklif (quote), fatura (invoice), hizmet (service), ürün (product), indirim (discount), adet (quantity), birim fiyat (unit price), müşteri (customer/client), toplam (total), KDV (VAT), web tasarım (web design), grafik tasarım (graphic design), danışmanlık (consulting), bakım (maintenance), hosting, domain
- English: quote, invoice, service, product, discount, quantity, unit price, client, total, VAT, web design, graphic design, consulting, maintenance

Rules:
- Default currency is TRY unless specified otherwise
- If discount is mentioned as percentage (e.g., %10 or 10%), use "percent" type
- If discount is a fixed amount, use "fixed" type
- Parse Turkish number formats (e.g., 1.000 = 1000, 1.500,50 = 1500.50)
- Generate reasonable prices if not specified based on Turkish market rates
- Always respond with ONLY the JSON object, no other text`;

export interface AIQuoteResult {
  clientName: string;
  clientEmail?: string | null;
  clientPhone?: string | null;
  items: QuoteItem[];
  discount: number;
  discountType: "percent" | "fixed";
  currency: string;
  notes?: string | null;
}

export async function generateQuoteFromPrompt(prompt: string): Promise<AIQuoteResult> {
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: [
      { role: "user", parts: [{ text: SYSTEM_PROMPT }] },
      { role: "model", parts: [{ text: "I understand. I will respond with only valid JSON objects matching the specified schema for quote generation requests." }] },
      { role: "user", parts: [{ text: prompt }] },
    ],
    config: { maxOutputTokens: 4096 },
  });

  const text = response.text || "";
  const cleaned = text.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();

  try {
    const parsed = JSON.parse(cleaned);
    return {
      clientName: parsed.clientName || "Client",
      clientEmail: parsed.clientEmail || null,
      clientPhone: parsed.clientPhone || null,
      items: (parsed.items || []).map((item: any) => ({
        description: item.description || "Service",
        quantity: Number(item.quantity) || 1,
        unitPrice: Number(item.unitPrice) || 0,
        optional: item.optional || false,
      })),
      discount: Number(parsed.discount) || 0,
      discountType: parsed.discountType === "fixed" ? "fixed" : "percent",
      currency: parsed.currency || "TRY",
      notes: parsed.notes || null,
    };
  } catch (e) {
    throw new Error("AI response was not valid JSON. Please try rephrasing your request.");
  }
}

export interface AIChatCustomerResult {
  type: "corporate" | "individual";
  name: string;
  contactPerson?: string | null;
  email?: string | null;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  country?: string | null;
  website?: string | null;
  notes?: string | null;
  tags?: string[];
}

export interface AIChatProductResult {
  name: string;
  description?: string | null;
  sku?: string | null;
  listPrice: number;
  priceCurrency: string;
  stockQuantity: number;
  stockUnit: string;
  taxType?: string;
}

export interface AIChatResponse {
  intent: "quote" | "customer" | "product" | "chat";
  message: string;
  quoteData?: AIQuoteResult;
  customerData?: AIChatCustomerResult;
  productData?: AIChatProductResult;
}

const CHAT_SYSTEM_PROMPT = `You are an in-app business assistant embedded in an invoicing and CRM application. You understand both Turkish and English.

When the user sends a message, determine their intent and respond with ONLY a single valid JSON object (no markdown, no code blocks, no explanation).

INTENT TYPES:

1. If the user wants to add/create a CUSTOMER, COMPANY, CONTACT, or DIRECTORY entry:
Turkish signals: müşteri ekle, firma ekle, şirket ekle, müşteri kaydet, kişi ekle, rehbere ekle, iletişim ekle
English signals: add customer, add company, add contact, new client, save customer
Return:
{
  "intent": "customer",
  "message": "Human-readable confirmation message in the same language as the user's input",
  "customerData": {
    "type": "corporate" or "individual",
    "name": "company or person name",
    "contactPerson": null or string,
    "email": null or string,
    "phone": null or string,
    "address": null or string,
    "city": null or string,
    "country": null or string,
    "website": null or string,
    "notes": null or string,
    "tags": []
  }
}

2. If the user wants to add/create a PRODUCT or SERVICE to the catalog:
Turkish signals: ürün ekle, urun ekle, ürün kaydet, ürün kataloğuna ekle, hizmet ekle, stok ekle
English signals: add product, add item, add service, new product, save product
Return:
{
  "intent": "product",
  "message": "Human-readable confirmation message in the same language as the user's input",
  "productData": {
    "name": "product name",
    "description": null or string,
    "sku": null or string,
    "listPrice": number,
    "priceCurrency": "TRY" or "USD" or "EUR",
    "stockQuantity": number (default 0),
    "stockUnit": "Adet" or "Kg" or "Lt" or "m²" or "m³" (default "Adet"),
    "taxType": "KDV %18" or "KDV %10" or "KDV %1" or "Tax Free"
  }
}

3. If the user wants to create a QUOTE, PROFORMA INVOICE, or INVOICE:
Turkish signals: teklif hazırla, teklif oluştur, proforma, fatura oluştur
English signals: create quote, create invoice, make a quote, prepare invoice
Return:
{
  "intent": "quote",
  "message": "Human-readable confirmation message",
  "quoteData": {
    "clientName": "string",
    "clientEmail": null or string,
    "clientPhone": null or string,
    "items": [{ "description": "string", "quantity": number, "unitPrice": number, "optional": boolean }],
    "discount": number,
    "discountType": "percent" or "fixed",
    "currency": "TRY" or "USD" or "EUR",
    "notes": null or string
  }
}

4. For general questions, greetings, or anything else:
Return:
{
  "intent": "chat",
  "message": "Helpful response in the same language as the user"
}

RULES:
- ALWAYS respond with ONLY the JSON object, no other text whatsoever
- Respond in the same language as the user (Turkish if they write Turkish, English if English)
- Default currency: TRY
- Default country for Turkish inputs: Turkey
- Parse Turkish number formats (1.000 = 1000, 1.500,50 = 1500.50)
- For corporate customers (şirket/firma/company), set type to "corporate"
- For individual customers (kişi/bireysel/individual/person), set type to "individual"
- If ambiguous (just a name), default to "corporate"`;

export async function processChatMessage(
  userMessage: string,
  history: Array<{ role: "user" | "assistant"; content: string }>,
): Promise<AIChatResponse> {
  const contents: any[] = [
    { role: "user", parts: [{ text: CHAT_SYSTEM_PROMPT }] },
    { role: "model", parts: [{ text: '{"intent":"chat","message":"I understand. I will respond only with valid JSON objects matching the specified schemas."}' }] },
  ];

  for (const msg of history.slice(-6)) {
    contents.push({
      role: msg.role === "user" ? "user" : "model",
      parts: [{ text: msg.content }],
    });
  }

  contents.push({ role: "user", parts: [{ text: userMessage }] });

  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents,
    config: { maxOutputTokens: 4096 },
  });

  const text = response.text || "";
  const cleaned = text.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();

  try {
    const parsed = JSON.parse(cleaned);
    const intent = parsed.intent || "chat";
    const message = parsed.message || "Done!";

    if (intent === "customer" && parsed.customerData) {
      const d = parsed.customerData;
      return {
        intent: "customer",
        message,
        customerData: {
          type: d.type === "individual" ? "individual" : "corporate",
          name: d.name || "Customer",
          contactPerson: d.contactPerson || null,
          email: d.email || null,
          phone: d.phone || null,
          address: d.address || null,
          city: d.city || null,
          country: d.country || null,
          website: d.website || null,
          notes: d.notes || null,
          tags: Array.isArray(d.tags) ? d.tags : [],
        },
      };
    }

    if (intent === "product" && parsed.productData) {
      const d = parsed.productData;
      return {
        intent: "product",
        message,
        productData: {
          name: d.name || "Product",
          description: d.description || null,
          sku: d.sku || null,
          listPrice: Number(d.listPrice) || 0,
          priceCurrency: d.priceCurrency || "TRY",
          stockQuantity: Number(d.stockQuantity) || 0,
          stockUnit: d.stockUnit || "Adet",
          taxType: d.taxType || "KDV %18",
        },
      };
    }

    if (intent === "quote" && parsed.quoteData) {
      const d = parsed.quoteData;
      return {
        intent: "quote",
        message,
        quoteData: {
          clientName: d.clientName || "Client",
          clientEmail: d.clientEmail || null,
          clientPhone: d.clientPhone || null,
          items: (d.items || []).map((item: any) => ({
            description: item.description || "Service",
            quantity: Number(item.quantity) || 1,
            unitPrice: Number(item.unitPrice) || 0,
            optional: item.optional || false,
          })),
          discount: Number(d.discount) || 0,
          discountType: d.discountType === "fixed" ? "fixed" : "percent",
          currency: d.currency || "TRY",
          notes: d.notes || null,
        },
      };
    }

    return { intent: "chat", message };
  } catch {
    throw new Error("AI response could not be parsed. Please try again.");
  }
}

export interface SalesNoteResult {
  title: string;
  content: string;
  actionItem: {
    title: string;
    description: string;
    scheduledAt: string;
  } | null;
}

export async function processSalesNote(rawText: string): Promise<SalesNoteResult> {
  const now = new Date().toISOString();
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: [{
      role: "user",
      parts: [{
        text: `You are a CRM assistant. Today is ${now}.

Parse this sales note and extract a structured summary plus any follow-up action item.

Input note: "${rawText}"

Respond with ONLY a valid JSON object (no markdown, no explanation):
{
  "title": "Brief 5-8 word title for this note",
  "content": "Clean, professional summary of the note (2-4 sentences)",
  "actionItem": null or {
    "title": "Short action title (e.g., Call NID Global with new Proforma)",
    "description": "Description of what needs to be done",
    "scheduledAt": "ISO 8601 datetime string for when this should happen (compute relative dates like 'next Wednesday' from today ${now})"
  }
}

Rules:
- If no action item / follow-up / reminder is mentioned, set actionItem to null
- scheduledAt must be a valid ISO 8601 string
- Detect language automatically (Turkish or English)
- Always respond with ONLY the JSON object`
      }]
    }],
    config: { maxOutputTokens: 1024 },
  });

  const text = response.text || "";
  const cleaned = text.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();

  try {
    const parsed = JSON.parse(cleaned);
    return {
      title: parsed.title || "Sales Note",
      content: parsed.content || rawText,
      actionItem: parsed.actionItem ? {
        title: parsed.actionItem.title || "Follow-up",
        description: parsed.actionItem.description || "",
        scheduledAt: parsed.actionItem.scheduledAt || new Date(Date.now() + 86400000).toISOString(),
      } : null,
    };
  } catch {
    throw new Error("Failed to parse sales note. Please try again.");
  }
}

export async function generateMeetingBrief(
  eventTitle: string,
  startTime: Date,
  customer: { name: string } | null,
  openQuotes: Array<{ docNumber: string | null; total: string; status: string }>,
  recentNotes: Array<{ title: string; content: string }>,
): Promise<string> {
  const minutesUntil = Math.round((startTime.getTime() - Date.now()) / 60000);
  const timeLabel = minutesUntil <= 0 ? "now" : minutesUntil < 60 ? `in ${minutesUntil} minutes` : `in ${Math.round(minutesUntil / 60)} hours`;

  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: [{
      role: "user",
      parts: [{
        text: `You are a sales briefing assistant. Generate a concise pre-meeting briefing card.

Meeting: ${eventTitle}
Time: ${timeLabel}
Customer: ${customer?.name || "Unknown"}
Open Proforma Invoices: ${openQuotes.length > 0 ? openQuotes.map(q => `${q.docNumber || "Draft"} (${q.total})`).join(", ") : "None"}
Recent Notes: ${recentNotes.length > 0 ? recentNotes.map(n => `"${n.title}: ${n.content}"`).join(" | ") : "None"}

Write a brief (2-3 sentence) meeting context + 1 suggested approach. Be specific and actionable. Output plain text, no markdown.`
      }]
    }],
    config: { maxOutputTokens: 512 },
  });

  return response.text?.trim() || "Review recent communications before the meeting.";
}

export async function draftFollowUpMessage(
  quote: { docNumber: string | null; total: string; currency: string | null; clientName: string; createdAt: string },
  type: "whatsapp" | "email",
): Promise<string> {
  const daysAgo = Math.floor((Date.now() - new Date(quote.createdAt).getTime()) / 86400000);

  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: [{
      role: "user",
      parts: [{
        text: `You are a professional sales follow-up assistant.

Draft a polite, warm follow-up ${type === "whatsapp" ? "WhatsApp message" : "email"} for:
- Client: ${quote.clientName}
- Document: ${quote.docNumber || "Proforma Invoice"}
- Total: ${Number(quote.total).toLocaleString()} ${quote.currency}
- Sent: ${daysAgo} days ago

${type === "email" ? "Include a brief subject line on the first line, then blank line, then body." : "Keep it conversational and brief (2-3 short paragraphs)."}

Be professional but friendly. Reference the specific document number and amount. Offer to answer questions or discuss further. Output only the message text, no extra explanation.`
      }]
    }],
    config: { maxOutputTokens: 512 },
  });

  return response.text?.trim() || "";
}

export async function getSmartSuggestions(previousQuotes: any[], partialInput: string): Promise<string[]> {
  const context = previousQuotes.slice(0, 5).map(q => ({
    client: q.clientName,
    items: q.items,
    total: q.total,
  }));

  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: [
      {
        role: "user",
        parts: [{
          text: `Based on these previous quotes: ${JSON.stringify(context)}
          
The user is typing: "${partialInput}"

Suggest 3 short auto-complete suggestions for what they might want to create. Respond with ONLY a JSON array of strings. Each string should be a complete, natural sentence in the same language as the user's input.`
        }]
      }
    ],
    config: { maxOutputTokens: 1024 },
  });

  const text = response.text || "[]";
  const cleaned = text.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
  
  try {
    return JSON.parse(cleaned);
  } catch {
    return [];
  }
}
