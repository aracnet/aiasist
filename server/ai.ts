import { GoogleGenAI } from "@google/genai";
import type { QuoteItem } from "@shared/schema";

const ai = new GoogleGenAI({
  apiKey: process.env.AI_INTEGRATIONS_GEMINI_API_KEY,
  httpOptions: {
    apiVersion: "",
    baseUrl: process.env.AI_INTEGRATIONS_GEMINI_BASE_URL,
  },
});

// Test seam: allows tests to override Gemini calls deterministically.
type GenerateContentFn = (req: any) => Promise<{ text?: string }>;
let _generateContent: GenerateContentFn = (req) => ai.models.generateContent(req) as any;
export function __setGenerateContentForTests(fn: GenerateContentFn | null) {
  _generateContent = fn ?? ((req) => ai.models.generateContent(req) as any);
}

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
  fax?: string | null;
  address?: string | null;
  city?: string | null;
  country?: string | null;
  postalCode?: string | null;
  taxId?: string | null;
  website?: string | null;
  linkedin?: string | null;
  notes?: string | null;
  tags?: string[];
}

const BUSINESS_CARD_PROMPT = `You are a business card OCR assistant. You understand both Turkish and English.

Analyze this business card image and extract all available contact information. Return ONLY a valid JSON object (no markdown, no code blocks, no explanation) with this exact schema:

{
  "type": "corporate" or "individual",
  "name": "company name if corporate, or full person name if individual",
  "contactPerson": "person's full name (if type is corporate)",
  "email": "email address or null",
  "phone": "primary phone number or null",
  "fax": "fax number or null",
  "address": "street address or null",
  "city": "city or null",
  "country": "country or null",
  "postalCode": "postal/zip code or null",
  "taxId": "tax ID / VKN / vergi numarası or null",
  "website": "website URL or null",
  "linkedin": "LinkedIn URL or profile or null",
  "notes": "any other relevant info found on the card or null"
}

Rules:
- If the card belongs to a company/corporation, set type to "corporate" and put the company name in "name" and the person's name in "contactPerson"
- If the card belongs to an individual with no company, set type to "individual" and put the person's full name in "name"
- Include country code in phone numbers if visible
- Return null for any field not found on the card
- ALWAYS respond with ONLY the JSON object, no other text`;

export async function extractCustomerFromImage(
  imageBase64: string,
  mimeType: string,
): Promise<AIChatCustomerResult> {
  const response = await ai.models.generateContent({
    model: "gemini-2.5-flash",
    contents: [
      {
        role: "user",
        parts: [
          {
            inlineData: {
              mimeType,
              data: imageBase64,
            },
          },
          { text: BUSINESS_CARD_PROMPT },
        ],
      },
    ],
    config: { maxOutputTokens: 1024 },
  });

  const text = response.text || "";
  const cleaned = text.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();

  let parsed: any = null;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    const match = text.match(/\{[\s\S]*\}/);
    if (match) {
      try { parsed = JSON.parse(match[0]); } catch {}
    }
  }

  if (!parsed || !parsed.name) {
    throw new Error("No useful data could be extracted from the image.");
  }

  return {
    type: parsed.type === "individual" ? "individual" : "corporate",
    name: parsed.name || "",
    contactPerson: parsed.contactPerson || null,
    email: parsed.email || null,
    phone: parsed.phone || null,
    fax: parsed.fax || null,
    address: parsed.address || null,
    city: parsed.city || null,
    country: parsed.country || null,
    postalCode: parsed.postalCode || null,
    taxId: parsed.taxId || null,
    website: parsed.website || null,
    linkedin: parsed.linkedin || null,
    notes: parsed.notes || null,
    tags: [],
  };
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

export interface AIChatCustomerUpdateResult {
  target: {
    kind: "customer" | "contact";
    name: string;
    disambiguator?: {
      email?: string | null;
      phone?: string | null;
      company?: string | null;
    };
  };
  updates: {
    name?: string | null;
    contactPerson?: string | null;
    email?: string | null;
    phone?: string | null;
    fax?: string | null;
    address?: string | null;
    city?: string | null;
    country?: string | null;
    postalCode?: string | null;
    taxId?: string | null;
    website?: string | null;
    linkedin?: string | null;
    notes?: string | null;
    title?: string | null;
  };
}

export interface AIChatContactCreateResult {
  parentCustomerName: string;
  disambiguator?: { email?: string | null; phone?: string | null; city?: string | null };
  contact: {
    name: string;
    title?: string | null;
    email?: string | null;
    phone?: string | null;
  };
}

export interface AIChatFieldMergeResult {
  scope: "customer" | "contact" | "product" | "quote" | "customer_update";
  fields: Record<string, any>;
}

export interface AIChatResponse {
  intent: "quote" | "customer" | "customer_update" | "product" | "contact_create" | "field_merge" | "chat";
  message: string;
  quoteData?: AIQuoteResult;
  customerData?: AIChatCustomerResult;
  customerUpdateData?: AIChatCustomerUpdateResult;
  productData?: AIChatProductResult;
  contactCreateData?: AIChatContactCreateResult;
  fieldMergeData?: AIChatFieldMergeResult;
}

export interface PendingDraftSnapshot {
  intent: "customer" | "customer_update" | "product" | "quote" | "contact_create";
  data: any;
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

3. If the user wants to UPDATE / CHANGE / MODIFY an EXISTING customer, company, or contact person:
Turkish signals: güncelle, değiştir, yenile, ayarla, "olarak yap", "olarak değiştir", "telefonunu ... yap", "email adresini ... olarak değiştir", "adresini güncelle"
English signals: update, change, modify, set, edit, "change ... to", "update ... to", "set ... to"
- Use kind="customer" for corporate companies or for an individual that was saved as a customer.
- Use kind="contact" only when the user clearly references a contact person of a company (e.g. "ACME'deki Ali'nin telefonunu", "John from ACME's email").
- "name" inside target is the existing record's name to look up (NOT the new value).
- "updates" contains ONLY the fields the user wants to change. New name goes into updates.name. For contacts, a new job title goes into updates.title.
- Put any disambiguator the user mentions (an existing email/phone, or parent company name for a contact) in target.disambiguator.
Return:
{
  "intent": "customer_update",
  "message": "Human-readable confirmation message in the same language as the user's input",
  "customerUpdateData": {
    "target": {
      "kind": "customer" or "contact",
      "name": "existing record name to find",
      "disambiguator": { "email": null or string, "phone": null or string, "company": null or string }
    },
    "updates": {
      "name": null or string,
      "contactPerson": null or string,
      "email": null or string,
      "phone": null or string,
      "fax": null or string,
      "address": null or string,
      "city": null or string,
      "country": null or string,
      "postalCode": null or string,
      "taxId": null or string,
      "website": null or string,
      "linkedin": null or string,
      "notes": null or string,
      "title": null or string
    }
  }
}
Example user: "ACME Ltd'in telefonunu 0212 555 11 22 yap" →
{ "intent":"customer_update", "message":"ACME Ltd'in telefon numarasını güncellemek üzereyim, onaylar mısınız?", "customerUpdateData":{ "target":{"kind":"customer","name":"ACME Ltd"}, "updates":{"phone":"0212 555 11 22"} } }
Example user: "Ali Yılmaz'ın pozisyonunu ACME'de Satış Müdürü olarak değiştir" →
{ "intent":"customer_update", "message":"ACME'deki Ali Yılmaz'ın pozisyonunu güncelleyeceğim.", "customerUpdateData":{ "target":{"kind":"contact","name":"Ali Yılmaz","disambiguator":{"company":"ACME"}}, "updates":{"title":"Satış Müdürü"} } }

4. If the user wants to ADD a CONTACT PERSON to an EXISTING corporate customer (e.g. "ACME firmasına Mahmut kişisini ekle", "Add John as a contact to ACME"):
Turkish signals: "X firmasına Y ekle", "X şirketine Y kişisini ekle", "X'e yetkili ekle", "X'e iletişim kişisi ekle"
English signals: "add X as a contact to Y", "add contact X to company Y", "new contact for COMPANY"
Use this when the user names BOTH a parent company and a new person to attach to it. The parent company already exists.
Return:
{
  "intent": "contact_create",
  "message": "Human-readable confirmation in user's language ENDING with yes/no question",
  "contactCreateData": {
    "parentCustomerName": "company name to look up",
    "disambiguator": { "email": null or string, "phone": null or string, "city": null or string },
    "contact": {
      "name": "person name",
      "title": null or string,
      "email": null or string,
      "phone": null or string
    }
  }
}
Example user: "ACME firmasına Mahmut kişisini ekle" →
{ "intent":"contact_create", "message":"ACME firmasına Mahmut adında yeni bir kişi eklemek üzereyim. Onaylıyor musunuz? (Evet / Hayır)", "contactCreateData":{ "parentCustomerName":"ACME", "contact":{"name":"Mahmut"} } }
Example user: "Add John Smith (CFO, john@acme.com) as a contact to ACME Ltd" →
{ "intent":"contact_create", "message":"I will add John Smith as a new contact under ACME Ltd. Shall I save it? (Yes / No)", "contactCreateData":{ "parentCustomerName":"ACME Ltd", "contact":{"name":"John Smith","title":"CFO","email":"john@acme.com"} } }

5. If the user is providing ADDITIONAL FIELDS for the most recent unconfirmed draft (a follow-up message that adds email, phone, address, title etc. to the pending preview without changing intent), and a pending draft is provided in context:
Turkish signals: bare follow-ups like "email mahmut@acme.com, tel 0212 555 11 22", "şehir İstanbul", "pozisyonu CFO"
English signals: "email john@x.com", "phone 555-1234", "title Sales Manager"
Return:
{
  "intent": "field_merge",
  "message": "Acknowledgement that fields will be merged into the pending draft, ENDING with yes/no question",
  "fieldMergeData": {
    "scope": same as pending draft intent ("customer" | "contact" | "product" | "quote" | "customer_update"),
    "fields": { only the new/changed fields, e.g. { "email":"x@y.com", "phone":"0212..." } }
  }
}
Only emit field_merge when a pending draft is given in the conversation context AND the user's message is clearly a continuation (no new entity name, no verb like "ekle/add/create/güncelle"). Otherwise treat the message as a fresh intent.

6. If the user wants to create a QUOTE, PROFORMA INVOICE, or INVOICE:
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

7. For general questions, greetings, or anything else:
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
- If ambiguous (just a name), default to "corporate"
- CONFIRMATION GATE — for EVERY write intent (customer, customer_update, product, quote, contact_create, field_merge), the "message" string MUST end with an explicit yes/no question so the user can confirm. Use Turkish "Onaylıyor musunuz? (Evet / Hayır)" for Turkish inputs and "Shall I save it? (Yes / No)" for English inputs. Do NOT add the question to plain "chat" intents.`;

export async function processChatMessage(
  userMessage: string,
  history: Array<{ role: "user" | "assistant"; content: string }>,
  pendingDraft?: PendingDraftSnapshot | null,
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

  if (pendingDraft) {
    contents.push({
      role: "user",
      parts: [{ text: `SYSTEM CONTEXT — there is a pending unconfirmed draft awaiting yes/no confirmation. If the next user message is a continuation that adds or changes fields for this draft (e.g. providing email/phone after a name), reply with intent "field_merge" containing only the new fields, scope="${pendingDraft.intent}". If it is a clearly new instruction, return a fresh intent. Pending draft: ${JSON.stringify(pendingDraft)}` }],
    });
    contents.push({
      role: "model",
      parts: [{ text: '{"intent":"chat","message":"Acknowledged."}' }],
    });
  }

  contents.push({ role: "user", parts: [{ text: userMessage }] });

  const response = await _generateContent({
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

    if (intent === "customer_update" && parsed.customerUpdateData) {
      const d = parsed.customerUpdateData;
      const t = d.target || {};
      const u = d.updates || {};
      const dis = t.disambiguator || {};
      const cleanStr = (v: any): string | null | undefined => {
        if (v === undefined) return undefined;
        if (v === null) return null;
        const s = String(v).trim();
        return s.length === 0 ? null : s;
      };
      const updates: AIChatCustomerUpdateResult["updates"] = {};
      for (const f of ["name","contactPerson","email","phone","fax","address","city","country","postalCode","taxId","website","linkedin","notes","title"] as const) {
        const v = cleanStr(u[f]);
        if (v !== undefined) updates[f] = v;
      }
      return {
        intent: "customer_update",
        message,
        customerUpdateData: {
          target: {
            kind: t.kind === "contact" ? "contact" : "customer",
            name: String(t.name || "").trim(),
            disambiguator: {
              email: cleanStr(dis.email) ?? null,
              phone: cleanStr(dis.phone) ?? null,
              company: cleanStr(dis.company) ?? null,
            },
          },
          updates,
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

    if (intent === "contact_create" && parsed.contactCreateData) {
      const d = parsed.contactCreateData;
      const c = d.contact || {};
      const dis = d.disambiguator || {};
      const cleanStr = (v: any): string | null => {
        if (v === undefined || v === null) return null;
        const s = String(v).trim();
        return s.length === 0 ? null : s;
      };
      return {
        intent: "contact_create",
        message,
        contactCreateData: {
          parentCustomerName: String(d.parentCustomerName || "").trim(),
          disambiguator: {
            email: cleanStr(dis.email),
            phone: cleanStr(dis.phone),
            city: cleanStr(dis.city),
          },
          contact: {
            name: String(c.name || "").trim(),
            title: cleanStr(c.title),
            email: cleanStr(c.email),
            phone: cleanStr(c.phone),
          },
        },
      };
    }

    if (intent === "field_merge" && parsed.fieldMergeData) {
      const d = parsed.fieldMergeData;
      const fields: Record<string, any> = {};
      if (d.fields && typeof d.fields === "object") {
        for (const k of Object.keys(d.fields)) {
          const v = d.fields[k];
          if (v === undefined) continue;
          if (typeof v === "string") {
            const s = v.trim();
            fields[k] = s.length === 0 ? null : s;
          } else {
            fields[k] = v;
          }
        }
      }
      const validScopes = ["customer","contact","product","quote","customer_update"];
      const scope = validScopes.includes(d.scope) ? d.scope : (pendingDraft?.intent === "contact_create" ? "contact" : (pendingDraft?.intent || "customer"));
      return {
        intent: "field_merge",
        message,
        fieldMergeData: { scope, fields },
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

Parse this sales note and return a JSON object.

Input note: "${rawText}"

Step 1 — Detect if there is a follow-up action needed. Look for ANY of these signals:
- Words like: remind, follow up, call, email, meeting, schedule, send, contact, check in
- Any date/time reference: tomorrow, next Monday, Friday, next week, at 10am, by end of day
- Any task: "prepare a quote", "send pricing", "review contract"

Step 2 — Return ONLY this JSON (no markdown, no explanation, no extra text):

If there IS a follow-up action:
{"title":"<5-8 word title>","content":"<2-4 sentence professional summary>","hasAction":true,"actionItem":{"title":"<short action title>","description":"<what needs to be done>","scheduledAt":"<ISO 8601 datetime, compute relative dates from ${now}>"}}

If there is NO follow-up action:
{"title":"<5-8 word title>","content":"<2-4 sentence professional summary>","hasAction":false,"actionItem":null}

Important rules:
- scheduledAt must always be a future date and a valid ISO 8601 string
- If time is not specified, default to 09:00 local time
- If only a day is mentioned (e.g. "next Thursday"), set time to 09:00
- Detect language automatically (Turkish or English)
- Return ONLY the raw JSON object, nothing else`
      }]
    }],
    config: { maxOutputTokens: 1024 },
  });

  const text = response.text || "";

  // Try multiple extraction strategies
  let parsed: any = null;

  // Strategy 1: strip markdown fences and parse directly
  const stripped = text.replace(/```json\n?/g, "").replace(/```\n?/g, "").trim();
  try { parsed = JSON.parse(stripped); } catch {}

  // Strategy 2: extract first {...} block
  if (!parsed) {
    const match = text.match(/\{[\s\S]*\}/);
    if (match) {
      try { parsed = JSON.parse(match[0]); } catch {}
    }
  }

  // Strategy 3: fallback — build a safe default from raw text
  if (!parsed) {
    const firstLine = rawText.split(/[.\n]/)[0].trim();
    const title = firstLine.length > 60 ? firstLine.slice(0, 60) + "…" : firstLine || "Sales Note";
    parsed = { title, content: rawText, actionItem: null };
  }

  let actionItem = parsed.actionItem ? {
    title: parsed.actionItem.title || "Follow-up",
    description: parsed.actionItem.description || "",
    scheduledAt: parsed.actionItem.scheduledAt || new Date(Date.now() + 86400000).toISOString(),
  } : null;

  // Safety net: if AI missed an action item but text contains clear follow-up signals, build a basic one
  if (!actionItem) {
    const followUpKeywords = /\b(remind|follow.?up|call|email|meeting|schedule|kontrol|ara(y?|n)|hat.rlat|toplant|g.r.?m)\b/i;
    const dateKeywords = /\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|next week|pazartesi|salı|çarşamba|perşembe|cuma|cumartesi|pazar|yarın|gelecek hafta|\d{1,2}:\d{2})\b/i;

    if (followUpKeywords.test(rawText) && dateKeywords.test(rawText)) {
      const sevenDays = new Date(Date.now() + 7 * 86400000);
      sevenDays.setHours(9, 0, 0, 0);
      actionItem = {
        title: `Follow-up: ${parsed.title || "Sales Note"}`,
        description: rawText.slice(0, 200),
        scheduledAt: sevenDays.toISOString(),
      };
    }
  }

  return {
    title: parsed.title || "Sales Note",
    content: parsed.content || rawText,
    actionItem,
  };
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
