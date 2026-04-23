import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { __setGenerateContentForTests } from "./ai";
import { storage } from "./storage";
import {
  createTestCompanyAndUser,
  authedFetch,
  shutdownTestApp,
  type TestApp,
} from "./aiTestHelpers";

let app: TestApp;

before(async () => {
  app = await createTestCompanyAndUser();
});

after(async () => {
  __setGenerateContentForTests(null);
  await app.close();
  await shutdownTestApp();
});

function mockChatJson(payload: any) {
  __setGenerateContentForTests(async () => ({ text: JSON.stringify(payload) }));
}

// ─── (a) "evet" path → confirms a customer create ──────────────────────────────
test("evet flow: chat returns customer draft and apply-customer-create with confirmed:true persists it", async () => {
  const stamp = `${Date.now()}-evet-${Math.random().toString(36).slice(2, 6)}`;
  mockChatJson({
    intent: "customer",
    message: "Şirketi eklemek üzereyim. Onaylıyor musunuz? (Evet / Hayır)",
    customerData: {
      type: "corporate",
      name: `Evet Co ${stamp}`,
      email: `info+${stamp}@evet.test`,
      phone: null,
      address: null,
      city: "İstanbul",
      country: "Turkey",
      website: null,
      notes: null,
      tags: [],
    },
  });

  const chatRes = await authedFetch(app, "/api/ai/chat", {
    method: "POST",
    body: JSON.stringify({ message: `müşteri ekle: Evet Co ${stamp}` }),
  });
  const chat = await chatRes.json();
  assert.equal(chatRes.status, 200);
  assert.equal(chat.intent, "customer");
  assert.equal(chat.customerData.name, `Evet Co ${stamp}`);
  assert.match(chat.message, /(Evet|Yes)/);

  // Simulate the user typing "evet" → client triggers POST with confirmed:true
  const applyRes = await authedFetch(app, "/api/ai/apply-customer-create", {
    method: "POST",
    body: JSON.stringify({ confirmed: true, ...chat.customerData }),
  });
  assert.equal(applyRes.status, 201);
  const created = await applyRes.json();
  assert.equal(created.name, `Evet Co ${stamp}`);
  assert.equal(created.companyId, app.companyId);

  const all = await storage.getAllCustomers(app.companyId);
  assert.ok(all.some((c) => c.id === created.id), "customer should be persisted");
});

// ─── (b) "hayır" path → discards (no save) ────────────────────────────────────
test("hayır flow: apply-customer-create without confirmed:true is rejected and nothing is created", async () => {
  const stamp = `${Date.now()}-hayir-${Math.random().toString(36).slice(2, 6)}`;
  mockChatJson({
    intent: "customer",
    message: "Eklemek üzereyim, onaylıyor musunuz?",
    customerData: {
      type: "corporate",
      name: `Hayir Co ${stamp}`,
      email: null,
      phone: null,
      address: null,
      city: null,
      country: null,
      website: null,
      notes: null,
      tags: [],
    },
  });

  const chatRes = await authedFetch(app, "/api/ai/chat", {
    method: "POST",
    body: JSON.stringify({ message: `müşteri ekle: Hayir Co ${stamp}` }),
  });
  const chat = await chatRes.json();
  assert.equal(chat.intent, "customer");

  // Confirmation gate: missing confirmed:true (or false) MUST be refused server-side.
  const refusedFalse = await authedFetch(app, "/api/ai/apply-customer-create", {
    method: "POST",
    body: JSON.stringify({ confirmed: false, ...chat.customerData }),
  });
  assert.equal(refusedFalse.status, 400);

  const refusedMissing = await authedFetch(app, "/api/ai/apply-customer-create", {
    method: "POST",
    body: JSON.stringify({ ...chat.customerData }),
  });
  assert.equal(refusedMissing.status, 400);

  const all = await storage.getAllCustomers(app.companyId);
  assert.ok(
    !all.some((c) => c.name === `Hayir Co ${stamp}`),
    "no customer should be persisted when not confirmed",
  );
});

// ─── (c) duplicate picker → switches the draft to update mode ─────────────────
test("duplicate detection: chat surfaces matching customers, and picking one routes through apply-customer-update/by-id", async () => {
  const stamp = `${Date.now()}-dup-${Math.random().toString(36).slice(2, 6)}`;
  const baseName = `Acme Dup ${stamp}`;

  // Pre-seed an existing customer for this company
  const existing = await storage.createCustomer({
    type: "corporate",
    name: baseName,
    email: `existing+${stamp}@acme.test`,
    phone: "0000",
    companyId: app.companyId,
  } as any);

  // AI proposes a near-duplicate (just lacks the suffix)
  mockChatJson({
    intent: "customer",
    message: "Yeni şirket eklemek üzereyim, onaylıyor musunuz?",
    customerData: {
      type: "corporate",
      name: baseName, // identical → guaranteed duplicate match
      email: `new+${stamp}@acme.test`,
      phone: "1111",
      address: null,
      city: null,
      country: null,
      website: null,
      notes: null,
      tags: [],
    },
  });

  const chatRes = await authedFetch(app, "/api/ai/chat", {
    method: "POST",
    body: JSON.stringify({ message: `müşteri ekle: ${baseName}` }),
  });
  const chat = await chatRes.json();
  assert.equal(chat.intent, "customer");
  assert.ok(Array.isArray(chat.duplicateCandidates), "should expose duplicateCandidates");
  assert.ok(chat.duplicateCandidates.length > 0, "expected at least one duplicate candidate");
  const picked = chat.duplicateCandidates.find((d: any) => d.id === existing.id);
  assert.ok(picked, "the seeded customer should appear among duplicate candidates");

  // Client switches the draft to "update_existing": apply the proposed fields onto picked.id
  const updateRes = await authedFetch(app, "/api/ai/apply-customer-update/by-id", {
    method: "POST",
    body: JSON.stringify({
      confirmed: true,
      kind: "customer",
      id: picked.id,
      updates: {
        email: chat.customerData.email,
        phone: chat.customerData.phone,
      },
    }),
  });
  assert.equal(updateRes.status, 200);
  const updated = await updateRes.json();
  assert.equal(updated.kind, "customer");
  assert.equal(updated.record.email, chat.customerData.email);
  assert.equal(updated.record.phone, chat.customerData.phone);

  // No new customer was created; the existing one is mutated
  const all = await storage.getAllCustomers(app.companyId);
  const sameName = all.filter((c) => c.name === baseName);
  assert.equal(sameName.length, 1, "duplicate must be merged, not duplicated");
});

// ─── contact-create confirmation gate ────────────────────────────────────────
test("contact_create flow: chat returns contact draft and apply-contact-create with confirmed:true persists under a parent customer; not-confirmed is rejected", async () => {
  const stamp = `${Date.now()}-cc-${Math.random().toString(36).slice(2, 6)}`;
  const parentName = `Acme Parent ${stamp}`;
  const parent = await storage.createCustomer({
    type: "corporate",
    name: parentName,
    companyId: app.companyId,
  } as any);

  mockChatJson({
    intent: "contact_create",
    message: `${parentName} firmasına Mahmut ekleyeyim mi? (Evet / Hayır)`,
    contactCreateData: {
      parentCustomerName: parentName,
      contact: { name: `Mahmut ${stamp}`, title: "CFO", email: null, phone: null },
    },
  });

  const chatRes = await authedFetch(app, "/api/ai/chat", {
    method: "POST",
    body: JSON.stringify({ message: `${parentName} firmasına Mahmut ekle` }),
  });
  const chat = await chatRes.json();
  assert.equal(chat.intent, "contact_create");
  assert.equal(chat.contactCreateData.parentCustomerName, parentName);

  // Gate: missing confirmed:true is refused server-side
  const refused = await authedFetch(app, "/api/ai/apply-contact-create", {
    method: "POST",
    body: JSON.stringify({
      parentCustomerName: parentName,
      contact: chat.contactCreateData.contact,
    }),
  });
  assert.equal(refused.status, 400);

  // Confirmed save persists and links to the seeded parent
  const applyRes = await authedFetch(app, "/api/ai/apply-contact-create", {
    method: "POST",
    body: JSON.stringify({
      confirmed: true,
      parentCustomerName: parentName,
      contact: chat.contactCreateData.contact,
    }),
  });
  assert.equal(applyRes.status, 201);
  const created = await applyRes.json();
  assert.equal(created.customerId, parent.id);
  assert.equal(created.customerName, parentName);
  assert.equal(created.contact.name, `Mahmut ${stamp}`);
  assert.equal(created.contact.title, "CFO");
});

// ─── (d) field_merge → follow-up message merges into pending draft ─────────────
test("field_merge: a follow-up message after a pending customer draft yields field_merge intent with new fields", async () => {
  // 1) First chat returns a customer draft (the pending draft)
  mockChatJson({
    intent: "customer",
    message: "Eklemek üzereyim, onaylıyor musunuz?",
    customerData: {
      type: "corporate",
      name: "Merge Co",
      email: null,
      phone: null,
      address: null,
      city: null,
      country: null,
      website: null,
      notes: null,
      tags: [],
    },
  });
  const firstRes = await authedFetch(app, "/api/ai/chat", {
    method: "POST",
    body: JSON.stringify({ message: "müşteri ekle: Merge Co" }),
  });
  const first = await firstRes.json();
  assert.equal(first.intent, "customer");

  // 2) Second chat (follow-up) — server is given pendingDraft; AI responds with field_merge
  mockChatJson({
    intent: "field_merge",
    message: "Bilgileri taslağa ekliyorum. Onaylıyor musunuz? (Evet / Hayır)",
    fieldMergeData: {
      scope: "customer",
      fields: { email: "info@merge.test", phone: "0212 555 11 22" },
    },
  });
  const secondRes = await authedFetch(app, "/api/ai/chat", {
    method: "POST",
    body: JSON.stringify({
      message: "email info@merge.test, tel 0212 555 11 22",
      pendingDraft: { intent: "customer", data: first.customerData },
    }),
  });
  const second = await secondRes.json();
  assert.equal(secondRes.status, 200);
  assert.equal(second.intent, "field_merge");
  assert.equal(second.fieldMergeData.scope, "customer");
  assert.equal(second.fieldMergeData.fields.email, "info@merge.test");
  assert.equal(second.fieldMergeData.fields.phone, "0212 555 11 22");

  // 3) Simulate the client merging fields into the draft and confirming
  const merged = { ...first.customerData, ...second.fieldMergeData.fields };
  const stamp = `${Date.now()}-merge-${Math.random().toString(36).slice(2, 6)}`;
  merged.name = `Merge Co ${stamp}`; // unique to avoid colliding across runs
  const applyRes = await authedFetch(app, "/api/ai/apply-customer-create", {
    method: "POST",
    body: JSON.stringify({ confirmed: true, ...merged }),
  });
  assert.equal(applyRes.status, 201);
  const created = await applyRes.json();
  assert.equal(created.email, "info@merge.test");
  assert.equal(created.phone, "0212 555 11 22");
});
