import test from "node:test";
import assert from "node:assert/strict";
import { createTestCompanyAndUser, authedFetch, shutdownTestApp } from "./aiTestHelpers";
import { storage } from "./storage";

test("POST /api/customers blocks near-duplicate without force, accepts with force", async () => {
  const app = await createTestCompanyAndUser();

  await storage.createCustomer({
    type: "corporate",
    name: "Europump Azerbaijan LLC",
    companyId: app.companyId,
  } as any);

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
  } as any);

  const res = await authedFetch(app, "/api/customers", {
    method: "POST",
    body: JSON.stringify({ type: "corporate", name: "Beta Foods" }),
  });
  assert.equal(res.status, 201);
});

test.after(async () => {
  await shutdownTestApp();
});
