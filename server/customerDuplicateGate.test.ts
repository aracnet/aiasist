import test from "node:test";
import assert from "node:assert/strict";
import { createTestCompanyAndUser, authedFetch, shutdownTestApp } from "./aiTestHelpers";
import { storage } from "./storage";
import type { InsertCustomer } from "@shared/schema";

test("POST /api/customers blocks near-duplicate without force, accepts with force", async () => {
  const app = await createTestCompanyAndUser();

  await storage.createCustomer({
    type: "corporate",
    name: "Europump Azerbaijan LLC",
    companyId: app.companyId,
  } satisfies Partial<InsertCustomer> as InsertCustomer);

  const res = await authedFetch(app, "/api/customers", {
    method: "POST",
    body: JSON.stringify({ type: "corporate", name: "EUROPUMP AZERBAIJAN" }),
  });
  assert.equal(res.status, 409);
  const body = await res.json();
  assert.ok(Array.isArray(body.duplicateCandidates));
  assert.ok(body.duplicateCandidates.length >= 1);
  assert.match(body.duplicateCandidates[0].name, /Europump/i);

  const forced = await authedFetch(app, "/api/customers", {
    method: "POST",
    body: JSON.stringify({ type: "corporate", name: "EUROPUMP AZERBAIJAN", force: true }),
  });
  assert.equal(forced.status, 201);
  const created = await forced.json();
  assert.equal(created.companyId, app.companyId);
});

test("POST /api/customers allows clearly distinct names without force", async () => {
  const app = await createTestCompanyAndUser();

  await storage.createCustomer({
    type: "corporate",
    name: "Acme Steel Ltd",
    companyId: app.companyId,
  } satisfies Partial<InsertCustomer> as InsertCustomer);

  const res = await authedFetch(app, "/api/customers", {
    method: "POST",
    body: JSON.stringify({ type: "corporate", name: "Beta Foods" }),
  });
  assert.equal(res.status, 201);
});

test("POST /api/quotes blocks 409 when clientName matches an existing customer (no customerId)", async () => {
  const app = await createTestCompanyAndUser();

  await storage.createCustomer({
    type: "corporate",
    name: "Europump Azerbaijan LLC",
    companyId: app.companyId,
  } satisfies Partial<InsertCustomer> as InsertCustomer);

  const payload = {
    clientName: "EUROPUMP AZERBAIJAN",
    items: [{ description: "Pump", quantity: 1, unitPrice: 100 }],
    docNumber: `T${Date.now().toString().slice(-10)}1`,
  };

  const res = await authedFetch(app, "/api/quotes", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  assert.equal(res.status, 409);
  const body = await res.json();
  assert.ok(Array.isArray(body.duplicateCandidates));
  assert.match(body.duplicateCandidates[0].name, /Europump/i);

  const forced = await authedFetch(app, "/api/quotes", {
    method: "POST",
    body: JSON.stringify({ ...payload, force: true, docNumber: `T${Date.now().toString().slice(-10)}2` }),
  });
  assert.equal(forced.status, 201);
  const quote = await forced.json();
  assert.equal(quote.companyId, app.companyId);
  assert.ok(quote.publicId);
  assert.ok(quote.docNumber);
});

test("POST /api/quotes (type=invoice) blocks 409 same as quote", async () => {
  const app = await createTestCompanyAndUser();

  await storage.createCustomer({
    type: "corporate",
    name: "Beta Industries A.Ş.",
    companyId: app.companyId,
  } satisfies Partial<InsertCustomer> as InsertCustomer);

  const payload = {
    type: "invoice",
    clientName: "BETA INDUSTRIES",
    items: [{ description: "Service", quantity: 1, unitPrice: 50 }],
    docNumber: `T${Date.now().toString().slice(-10)}4`,
  };

  const res = await authedFetch(app, "/api/quotes", {
    method: "POST",
    body: JSON.stringify(payload),
  });
  assert.equal(res.status, 409);
  const body = await res.json();
  assert.match(body.duplicateCandidates[0].name, /Beta/i);

  const forced = await authedFetch(app, "/api/quotes", {
    method: "POST",
    body: JSON.stringify({ ...payload, force: true, docNumber: `T${Date.now().toString().slice(-10)}5` }),
  });
  assert.equal(forced.status, 201);
  const created = await forced.json();
  assert.equal(created.type, "invoice");
});

test("POST /api/quotes skips duplicate gate when customerId is provided", async () => {
  const app = await createTestCompanyAndUser();

  const existing = await storage.createCustomer({
    type: "corporate",
    name: "Acme Pumps Ltd",
    companyId: app.companyId,
  } satisfies Partial<InsertCustomer> as InsertCustomer);

  const res = await authedFetch(app, "/api/quotes", {
    method: "POST",
    body: JSON.stringify({
      clientName: "ACME PUMPS",
      customerId: existing.id,
      items: [{ description: "Pump", quantity: 1, unitPrice: 100 }],
      docNumber: `T${Date.now().toString().slice(-10)}3`,
    }),
  });
  assert.equal(res.status, 201);
});

test.after(async () => {
  await shutdownTestApp();
});
