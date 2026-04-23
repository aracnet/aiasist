import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { processChatMessage, __setGenerateContentForTests } from "./ai";

afterEach(() => __setGenerateContentForTests(null));

function mock(payload: any) {
  __setGenerateContentForTests(async () => ({ text: JSON.stringify(payload) }));
}

test("processChatMessage parses a customer intent and preserves the confirmation message", async () => {
  mock({
    intent: "customer",
    message: "Eklemek üzereyim. Onaylıyor musunuz? (Evet / Hayır)",
    customerData: { type: "corporate", name: "Acme", email: "x@y.z", tags: [] },
  });
  const r = await processChatMessage("müşteri ekle: Acme", []);
  assert.equal(r.intent, "customer");
  assert.equal(r.customerData?.name, "Acme");
  assert.equal(r.customerData?.email, "x@y.z");
  assert.match(r.message, /(Evet|Yes)/);
});

test("processChatMessage parses a contact_create intent", async () => {
  mock({
    intent: "contact_create",
    message: "ACME firmasına Mahmut ekleyeyim mi? (Evet / Hayır)",
    contactCreateData: {
      parentCustomerName: "ACME",
      contact: { name: "Mahmut", title: "CFO", email: null, phone: null },
    },
  });
  const r = await processChatMessage("ACME firmasına Mahmut kişisini ekle", []);
  assert.equal(r.intent, "contact_create");
  assert.equal(r.contactCreateData?.parentCustomerName, "ACME");
  assert.equal(r.contactCreateData?.contact.name, "Mahmut");
  assert.equal(r.contactCreateData?.contact.title, "CFO");
});

test("processChatMessage parses field_merge and forwards the scope", async () => {
  mock({
    intent: "field_merge",
    message: "Bilgileri ekliyorum, onaylıyor musunuz?",
    fieldMergeData: { scope: "customer", fields: { email: "a@b.c", phone: "0212" } },
  });
  const r = await processChatMessage(
    "email a@b.c, tel 0212",
    [],
    { intent: "customer", data: { name: "Acme" } as any },
  );
  assert.equal(r.intent, "field_merge");
  assert.equal(r.fieldMergeData?.scope, "customer");
  assert.deepEqual(r.fieldMergeData?.fields, { email: "a@b.c", phone: "0212" });
});

test("processChatMessage falls back to chat intent when JSON omits a known intent", async () => {
  mock({ intent: "chat", message: "Merhaba!" });
  const r = await processChatMessage("selam", []);
  assert.equal(r.intent, "chat");
  assert.equal(r.message, "Merhaba!");
});
