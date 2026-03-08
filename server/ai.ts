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
