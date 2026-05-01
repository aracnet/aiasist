import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import {
  createTestCompanyAndUser,
  authedFetch,
  shutdownTestApp,
  type TestApp,
} from "./aiTestHelpers";
import { storage } from "./storage";
import { invalidatePolicyCache } from "./lib/permissions";

interface Policy {
  role: { key: string; label: string };
  actions: Record<string, Record<string, string>>;
  fields: Record<string, string[]>;
}

interface SampleDeal {
  unitCost: number | null;
  landingCost: number | null;
  grossMargin: number | null;
  profit: number | null;
  items: Array<{ unitCost: number | null }>;
}

let app: TestApp;
let secondaryUserIds: Record<string, number> = {};

before(async () => {
  app = await createTestCompanyAndUser();
  // Seed one user per role within the same company so we can fetch their policies.
  for (const role of ["sales_manager", "sales_representative", "finance"] as const) {
    const u = await storage.createUser({
      email: `${role}-${app.companyId}@test.test`,
      password: "x",
      name: `${role} test`,
      role,
      companyId: app.companyId,
      verifiedAt: new Date(),
    });
    secondaryUserIds[role] = u.id;
  }
  invalidatePolicyCache();
});

after(async () => {
  await shutdownTestApp();
});

async function fetchPermissionsAs(userId: number): Promise<Policy> {
  const res = await fetch(`${app.baseUrl}/api/auth/permissions`, {
    headers: { "x-test-user-id": String(userId) },
  });
  assert.equal(res.status, 200, `permissions fetch should 200 (got ${res.status})`);
  return (await res.json()) as Policy;
}

async function fetchSampleDealAs(_userId: number, role: string): Promise<SampleDeal> {
  // Demo endpoints are super_admin-only by policy; the test owner (app.userId)
  // is a super_admin, so we always call as that user but ask for the synthetic
  // payload from the requested role's perspective. Other-role users are
  // intentionally denied (see "non-super-admin gets 403 on demo" test).
  const res = await fetch(`${app.baseUrl}/api/demo/sample-deal?role=${role}`, {
    headers: { "x-test-user-id": String(app.userId) },
  });
  assert.equal(res.status, 200);
  return (await res.json()) as SampleDeal;
}

test("super_admin: full access + all cost fields visible", async () => {
  const policy = await fetchPermissionsAs(app.userId);
  assert.equal(policy.role.key, "super_admin");
  assert.equal(policy.actions.deals?.view, "global");
  assert.equal(policy.actions.deals?.delete, "global");
  assert.equal(policy.actions.finance?.view, "global");
  assert.deepEqual(
    new Set(policy.fields.deals ?? []),
    new Set(["unit_cost", "landing_cost", "gross_margin", "profit"]),
  );

  const deal = await fetchSampleDealAs(app.userId, "super_admin");
  assert.equal(deal.unitCost, 6200);
  assert.equal(deal.landingCost, 7400);
  assert.equal(deal.profit, 3900);
  assert.equal(deal.items[0].unitCost, 420);
});

test("sales_manager: team-scoped deals + all costs visible", async () => {
  const uid = secondaryUserIds["sales_manager"];
  const policy = await fetchPermissionsAs(uid);
  assert.equal(policy.role.key, "sales_manager");
  assert.equal(policy.actions.deals?.view, "team");
  assert.equal(policy.actions.deals?.create, "team");
  assert.equal(policy.actions.deals?.delete, "team");
  // Sales manager has team-scoped FLS on every cost field for deals.
  const fields = new Set(policy.fields.deals ?? []);
  for (const f of ["unit_cost", "landing_cost", "gross_margin", "profit"]) {
    assert.ok(fields.has(f), `sales_manager should see ${f}`);
  }

  const deal = await fetchSampleDealAs(uid, "sales_manager");
  assert.equal(deal.unitCost, 6200);
  assert.equal(deal.grossMargin, 5100);
  assert.equal(deal.profit, 3900);
});

test("sales_representative: owner-scoped deals, all costs masked", async () => {
  const uid = secondaryUserIds["sales_representative"];
  const policy = await fetchPermissionsAs(uid);
  assert.equal(policy.role.key, "sales_representative");
  assert.equal(policy.actions.deals?.view, "owner");
  assert.equal(policy.actions.deals?.delete, undefined, "rep cannot delete deals");
  assert.equal(policy.actions.finance?.view, undefined, "rep cannot see finance");
  assert.deepEqual(policy.fields.deals ?? [], [], "rep gets no FLS field grants");

  const deal = await fetchSampleDealAs(uid, "sales_representative");
  assert.equal(deal.unitCost, null);
  assert.equal(deal.landingCost, null);
  assert.equal(deal.grossMargin, null);
  assert.equal(deal.profit, null);
  assert.equal(deal.items[0].unitCost, null, "line-item costs should also be masked");
});

test("finance: global finance + global costs, no edit on deals", async () => {
  const uid = secondaryUserIds["finance"];
  const policy = await fetchPermissionsAs(uid);
  assert.equal(policy.role.key, "finance");
  assert.equal(policy.actions.finance?.view, "global");
  assert.equal(policy.actions.deals?.view, "global");
  assert.equal(policy.actions.deals?.edit, undefined, "finance cannot edit deals");
  // Finance sees every cost field.
  assert.deepEqual(
    new Set(policy.fields.deals ?? []),
    new Set(["unit_cost", "landing_cost", "gross_margin", "profit"]),
  );

  const deal = await fetchSampleDealAs(uid, "finance");
  assert.equal(deal.profit, 3900);
  assert.equal(deal.landingCost, 7400);
});

test("sales_representative is forbidden from /api/quotes deletion + finance view", async () => {
  // Sales rep cannot delete *any* quote — middleware short-circuits before db.
  const repId = secondaryUserIds["sales_representative"];
  const del = await fetch(`${app.baseUrl}/api/quotes/999999`, {
    method: "DELETE",
    headers: { "x-test-user-id": String(repId) },
  });
  assert.equal(del.status, 403, "sales rep should be denied on delete");

  // Sales rep also cannot reach /api/finance equivalents — confirm policy lacks finance view.
  const policy = await fetchPermissionsAs(repId);
  assert.equal(policy.actions.finance?.view, undefined);
});

test("manager sees subordinate quote in list; rep does NOT see another rep's quote", async () => {
  const managerId = secondaryUserIds["sales_manager"];
  const repId = secondaryUserIds["sales_representative"];
  // Promote the rep to be a subordinate of the manager.
  await storage.updateUser(repId, { managerId });
  invalidatePolicyCache();
  // Create a brand-new rep in the same company — peer of the first rep.
  const otherRep = await storage.createUser({
    email: `other-rep-${app.companyId}@test.test`,
    password: "x",
    name: "Other Rep",
    role: "sales_representative",
    companyId: app.companyId,
    verifiedAt: new Date(),
  });

  const rand = () => Math.random().toString(36).slice(2, 12);
  // A quote owned by the subordinate rep:
  const sub_pub = rand();
  const peer_pub = rand();
  const subQuote = await storage.createQuote({
    companyId: app.companyId,
    publicId: sub_pub,
    docNumber: `T${sub_pub}`.slice(0, 16),
    type: "invoice",
    clientName: "Subordinate Client",
    items: [],
    subtotal: "100",
    total: "100",
    currency: "TRY",
    createdBy: repId,
  });
  // A quote owned by an unrelated peer rep (NOT in the manager's team):
  const peerQuote = await storage.createQuote({
    companyId: app.companyId,
    publicId: peer_pub,
    docNumber: `T${peer_pub}`.slice(0, 16),
    type: "invoice",
    clientName: "Peer Client",
    items: [],
    subtotal: "100",
    total: "100",
    currency: "TRY",
    createdBy: otherRep.id,
  });

  // Manager lists quotes — should see the subordinate's quote.
  const mgrList = await fetch(`${app.baseUrl}/api/quotes`, {
    headers: { "x-test-user-id": String(managerId) },
  });
  assert.equal(mgrList.status, 200);
  const mgrQuotes = (await mgrList.json()) as Array<{ id: number }>;
  const mgrIds = new Set(mgrQuotes.map((q) => q.id));
  assert.ok(mgrIds.has(subQuote.id), "manager should see subordinate's quote");
  assert.ok(!mgrIds.has(peerQuote.id), "manager should NOT see peer rep's quote (not on team)");

  // Rep lists quotes — owner scope, should only see their own.
  const repList = await fetch(`${app.baseUrl}/api/quotes`, {
    headers: { "x-test-user-id": String(repId) },
  });
  assert.equal(repList.status, 200);
  const repQuotes = (await repList.json()) as Array<{ id: number }>;
  const repIds = new Set(repQuotes.map((q) => q.id));
  assert.ok(repIds.has(subQuote.id), "rep should see their own quote");
  assert.ok(!repIds.has(peerQuote.id), "rep should NOT see peer rep's quote");
});

test("finance gets 403 on PATCH /api/quotes/:id (no deals.edit grant)", async () => {
  const financeId = secondaryUserIds["finance"];
  // The exact quote ID doesn't matter — requirePermission short-circuits.
  const res = await fetch(`${app.baseUrl}/api/quotes/999999`, {
    method: "PATCH",
    headers: {
      "x-test-user-id": String(financeId),
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ status: "approved" }),
  });
  assert.equal(res.status, 403, "finance lacks deals.edit and must be denied");
});

test("sales_rep gets 403 on /api/transactions and /api/bank-accounts (no finance grant)", async () => {
  const repId = secondaryUserIds["sales_representative"];
  const txs = await fetch(`${app.baseUrl}/api/transactions`, {
    headers: { "x-test-user-id": String(repId) },
  });
  assert.equal(txs.status, 403, "rep cannot view transactions");
  const banks = await fetch(`${app.baseUrl}/api/bank-accounts`, {
    headers: { "x-test-user-id": String(repId) },
  });
  assert.equal(banks.status, 403, "rep cannot view bank accounts");
});

test("finance is denied on deal mutation endpoints (convert/duplicate/comments/send-email)", async () => {
  const financeId = secondaryUserIds["finance"];
  const headers = { "x-test-user-id": String(financeId), "Content-Type": "application/json" };

  const convert = await fetch(`${app.baseUrl}/api/quotes/999999/convert-to-invoice`, { method: "POST", headers });
  assert.equal(convert.status, 403, "finance cannot convert quotes (deals.edit required)");

  const dup = await fetch(`${app.baseUrl}/api/quotes/999999/duplicate`, { method: "POST", headers });
  assert.equal(dup.status, 403, "finance cannot duplicate quotes (deals.create required)");

  const addComment = await fetch(`${app.baseUrl}/api/quotes/999999/comments`, {
    method: "POST", headers, body: JSON.stringify({ content: "x" }),
  });
  assert.equal(addComment.status, 403, "finance cannot add deal comments");

  const sendEmail = await fetch(`${app.baseUrl}/api/quotes/999999/send-email`, {
    method: "POST", headers,
    body: JSON.stringify({ recipientEmail: "x@x.test", subject: "s", htmlBody: "<p>x</p>" }),
  });
  assert.equal(sendEmail.status, 403, "finance cannot send deal emails");
});

test("non-super-admin gets 403 on /api/demo/role-policy + /api/demo/sample-deal", async () => {
  const repId = secondaryUserIds["sales_representative"];
  const policy = await fetch(`${app.baseUrl}/api/demo/role-policy?role=finance`, {
    headers: { "x-test-user-id": String(repId) },
  });
  assert.equal(policy.status, 403, "rep cannot impersonate roles via demo endpoint");
  const sample = await fetch(`${app.baseUrl}/api/demo/sample-deal?role=finance`, {
    headers: { "x-test-user-id": String(repId) },
  });
  assert.equal(sample.status, 403, "rep cannot inspect demo sample deal as another role");
});

test("rep cannot convert/duplicate/comment/email another rep's quote (IDOR within tenant)", async () => {
  const repId = secondaryUserIds["sales_representative"];
  const otherRep = await storage.createUser({
    email: `idor-rep-${app.companyId}@test.test`,
    password: "x",
    name: "Other Rep IDOR",
    role: "sales_representative",
    companyId: app.companyId,
    verifiedAt: new Date(),
  });
  const rand = () => Math.random().toString(36).slice(2, 12);
  // Quote owned by *otherRep*; rep should not touch it.
  const peerQuote = await storage.createQuote({
    companyId: app.companyId,
    publicId: rand(),
    docNumber: `T${rand()}`.slice(0, 16),
    type: "proforma",
    clientName: "IDOR Client",
    items: [],
    subtotal: "100",
    total: "100",
    currency: "TRY",
    createdBy: otherRep.id,
  });
  const headers = { "x-test-user-id": String(repId), "Content-Type": "application/json" };

  const get = await fetch(`${app.baseUrl}/api/quotes/${peerQuote.id}`, { headers });
  assert.equal(get.status, 403, "rep cannot GET peer's quote");

  const patch = await fetch(`${app.baseUrl}/api/quotes/${peerQuote.id}`, {
    method: "PATCH", headers, body: JSON.stringify({ status: "approved" }),
  });
  assert.equal(patch.status, 403, "rep cannot PATCH peer's quote");

  const convert = await fetch(`${app.baseUrl}/api/quotes/${peerQuote.id}/convert-to-invoice`, { method: "POST", headers });
  assert.equal(convert.status, 403, "rep cannot convert peer's quote");

  const dup = await fetch(`${app.baseUrl}/api/quotes/${peerQuote.id}/duplicate`, { method: "POST", headers });
  assert.equal(dup.status, 403, "rep cannot duplicate peer's quote");

  const getC = await fetch(`${app.baseUrl}/api/quotes/${peerQuote.id}/comments`, { headers });
  assert.equal(getC.status, 403, "rep cannot read peer's quote comments");

  const addC = await fetch(`${app.baseUrl}/api/quotes/${peerQuote.id}/comments`, {
    method: "POST", headers, body: JSON.stringify({ content: "x" }),
  });
  assert.equal(addC.status, 403, "rep cannot add peer's quote comment");

  const email = await fetch(`${app.baseUrl}/api/quotes/${peerQuote.id}/send-email`, {
    method: "POST", headers,
    body: JSON.stringify({ recipientEmail: "x@x.test", subject: "s", htmlBody: "<p>x</p>" }),
  });
  assert.equal(email.status, 403, "rep cannot send email for peer's quote");

  const del = await fetch(`${app.baseUrl}/api/quotes/${peerQuote.id}`, { method: "DELETE", headers });
  assert.equal(del.status, 403, "rep cannot delete peer's quote (also lacks delete grant)");
});

test("rep cannot GET/PATCH/DELETE/convert another rep's estimate (IDOR within tenant)", async () => {
  const repId = secondaryUserIds["sales_representative"];
  const otherRep = await storage.createUser({
    email: `idor-est-rep-${app.companyId}@test.test`,
    password: "x",
    name: "Other Rep Est IDOR",
    role: "sales_representative",
    companyId: app.companyId,
    verifiedAt: new Date(),
  });
  const rand = () => Math.random().toString(36).slice(2, 12);
  const peerEst = await storage.createEstimate({
    companyId: app.companyId,
    publicId: rand(),
    title: "IDOR estimate",
    clientName: "IDOR Client",
    items: [],
    subtotal: "0",
    total: "0",
    currency: "TRY",
    createdBy: otherRep.id,
  });
  const headers = { "x-test-user-id": String(repId), "Content-Type": "application/json" };

  const get = await fetch(`${app.baseUrl}/api/estimates/${peerEst.id}`, { headers });
  assert.equal(get.status, 403, "rep cannot GET peer's estimate");

  const patch = await fetch(`${app.baseUrl}/api/estimates/${peerEst.id}`, {
    method: "PATCH", headers, body: JSON.stringify({ title: "x" }),
  });
  assert.equal(patch.status, 403, "rep cannot PATCH peer's estimate");

  const del = await fetch(`${app.baseUrl}/api/estimates/${peerEst.id}`, { method: "DELETE", headers });
  assert.equal(del.status, 403, "rep cannot DELETE peer's estimate (also lacks delete grant)");

  const conv = await fetch(`${app.baseUrl}/api/estimates/${peerEst.id}/convert`, {
    method: "POST", headers, body: JSON.stringify({}),
  });
  assert.equal(conv.status, 403, "rep cannot convert peer's estimate to a quote");
});

test("sales_rep cannot read or write cost fields via POST/PATCH/duplicate responses", async () => {
  const repId = secondaryUserIds["sales_representative"];
  const headers = { "x-test-user-id": String(repId), "Content-Type": "application/json" };

  // Pre-clean: the quotes table has a *global* unique on doc_number, but the
  // generator's per-company sequence resets to 1 for each fresh test company,
  // so leftover rows from previous test runs of today would collide on
  // duplicate. Drop today's auto-generated doc numbers from any company that
  // is NOT this test's company so the test is hermetic.
  {
    const { db } = await import("./db");
    const { sql } = await import("drizzle-orm");
    const today = new Date().toISOString().slice(0, 10).replace(/-/g, "");
    await db.execute(sql`
      DELETE FROM quotes
       WHERE company_id <> ${app.companyId}
         AND (doc_number LIKE ${`PI${today}%`} OR doc_number LIKE ${`I${today}%`})
    `);
  }

  // Rep tries to set unitCost / grossMargin / profit / landingCost via POST.
  // Server should accept the create but the persisted record + response must
  // never contain those values (write-side strip + response-side mask).
  // Explicit randomized docNumber sidesteps the global quotes_doc_number_key
  // unique constraint, which would otherwise collide across repeated test
  // runs (per-company sequence resets to 1 but the unique key is global).
  const uniqDoc = `T${Date.now().toString(36)}${Math.floor(Math.random() * 36 ** 4).toString(36)}`.slice(0, 16);
  const createBody = {
    type: "proforma",
    docNumber: uniqDoc,
    clientName: "FLS Write Test Client",
    items: [
      { description: "Widget", quantity: 1, unitPrice: 100, taxRate: 0, unitCost: 99, grossMargin: 0.5 },
    ],
    currency: "TRY",
    unitCost: 50,
    landingCost: 60,
    grossMargin: 0.4,
    profit: 40,
  };
  const created = await fetch(`${app.baseUrl}/api/quotes`, {
    method: "POST", headers, body: JSON.stringify(createBody),
  });
  assert.equal(created.status, 201, "rep can create quote");
  const isMasked = (v: unknown) => v == null;
  const createdJson = await created.json();
  for (const f of ["unitCost", "landingCost", "grossMargin", "profit"]) {
    assert.ok(isMasked((createdJson as any)[f]), `${f} masked/absent in POST response for rep (got ${JSON.stringify((createdJson as any)[f])})`);
  }
  for (const it of createdJson.items ?? []) {
    assert.ok(isMasked((it as any).unitCost), "item.unitCost masked in POST response for rep");
    assert.ok(isMasked((it as any).grossMargin), "item.grossMargin masked in POST response for rep");
  }
  const newId = createdJson.id;

  // PATCH attempt to set sensitive fields should also be stripped + masked.
  const patched = await fetch(`${app.baseUrl}/api/quotes/${newId}`, {
    method: "PATCH", headers,
    body: JSON.stringify({
      items: [
        { description: "Widget v2", quantity: 2, unitPrice: 120, taxRate: 0, unitCost: 80 },
      ],
      unitCost: 70, grossMargin: 0.3, profit: 50, landingCost: 65,
    }),
  });
  assert.equal(patched.status, 200, "rep can patch own quote");
  const patchedJson = await patched.json();
  for (const f of ["unitCost", "landingCost", "grossMargin", "profit"]) {
    assert.ok(isMasked((patchedJson as any)[f]), `${f} masked in PATCH response for rep`);
  }
  for (const it of patchedJson.items ?? []) {
    assert.ok(isMasked((it as any).unitCost), "item.unitCost masked in PATCH response for rep");
  }

  // Persisted record should not have leaked sensitive values into the
  // jsonb items[] either — admin re-read should also see no cost data,
  // because stripFlsForWrite removed it before storage.
  const adminHeaders = { "x-test-user-id": String(app.userId) };
  const reread = await fetch(`${app.baseUrl}/api/quotes/${newId}`, { headers: adminHeaders });
  assert.equal(reread.status, 200, "admin can re-fetch the rep-created quote");
  const adminView = await reread.json();
  for (const it of adminView.items ?? []) {
    assert.ok((it as any).unitCost == null, `item.unitCost not persisted from rep write (got ${(it as any).unitCost})`);
  }

  // Duplicate response should also be masked.
  const dup = await fetch(`${app.baseUrl}/api/quotes/${newId}/duplicate`, { method: "POST", headers });
  assert.equal(dup.status, 201, "rep can duplicate own quote");
  const dupJson = await dup.json();
  for (const f of ["unitCost", "landingCost", "grossMargin", "profit"]) {
    assert.ok(isMasked((dupJson as any)[f]), `${f} masked in duplicate response for rep`);
  }
});

test("contact endpoints reject cross-tenant access (IDOR across companies)", async () => {
  // Build a *separate* tenant and create a customer + contact owned by it.
  const otherTenant = await createTestCompanyAndUser();
  const otherCustomer = await storage.createCustomer({
    companyId: otherTenant.companyId,
    name: "Other Tenant Customer",
  });
  const otherContact = await storage.createContactPerson({
    customerId: otherCustomer.id,
    name: "Other Tenant Contact",
    title: null,
    email: null,
    phone: null,
  });

  // Caller is super_admin of the original tenant — has every grant — but
  // must still not be able to touch another company's records.
  const headers = { "x-test-user-id": String(app.userId), "Content-Type": "application/json" };

  const list = await fetch(`${app.baseUrl}/api/customers/${otherCustomer.id}/contacts`, { headers });
  assert.equal(list.status, 404, "cannot list contacts of another tenant's customer");

  const create = await fetch(`${app.baseUrl}/api/customers/${otherCustomer.id}/contacts`, {
    method: "POST", headers, body: JSON.stringify({ name: "Injected" }),
  });
  assert.equal(create.status, 404, "cannot create contact under another tenant's customer");

  const patch = await fetch(`${app.baseUrl}/api/customers/${otherCustomer.id}/contacts/${otherContact.id}`, {
    method: "PATCH", headers, body: JSON.stringify({ name: "hijacked" }),
  });
  assert.equal(patch.status, 404, "cannot PATCH another tenant's contact");

  const del = await fetch(`${app.baseUrl}/api/customers/${otherCustomer.id}/contacts/${otherContact.id}`, {
    method: "DELETE", headers,
  });
  assert.equal(del.status, 404, "cannot DELETE another tenant's contact");

  // Confirm the contact still exists in its home tenant.
  const stillThere = await storage.getContactPersonsByCustomer(otherCustomer.id);
  assert.equal(stillThere.length, 1, "victim tenant's contact survived attack");
  assert.equal(stillThere[0].name, "Other Tenant Contact", "victim contact unchanged");
});

test("estimates scope: rep sees only their own estimate, manager sees subordinate's", async () => {
  const managerId = secondaryUserIds["sales_manager"];
  const repId = secondaryUserIds["sales_representative"];
  await storage.updateUser(repId, { managerId });
  invalidatePolicyCache();
  const otherRep = await storage.createUser({
    email: `other-rep-est-${app.companyId}@test.test`,
    password: "x",
    name: "Other Rep Est",
    role: "sales_representative",
    companyId: app.companyId,
    verifiedAt: new Date(),
  });
  const rand = () => Math.random().toString(36).slice(2, 12);
  const subEst = await storage.createEstimate({
    companyId: app.companyId,
    publicId: rand(),
    title: "Sub estimate",
    clientName: "Sub Client",
    items: [],
    subtotal: "0",
    total: "0",
    currency: "TRY",
    createdBy: repId,
  });
  const peerEst = await storage.createEstimate({
    companyId: app.companyId,
    publicId: rand(),
    title: "Peer estimate",
    clientName: "Peer Client",
    items: [],
    subtotal: "0",
    total: "0",
    currency: "TRY",
    createdBy: otherRep.id,
  });

  const repList = await fetch(`${app.baseUrl}/api/estimates`, {
    headers: { "x-test-user-id": String(repId) },
  });
  assert.equal(repList.status, 200);
  const repIds = new Set(((await repList.json()) as Array<{ id: number }>).map((e) => e.id));
  assert.ok(repIds.has(subEst.id), "rep sees own estimate");
  assert.ok(!repIds.has(peerEst.id), "rep does NOT see peer estimate");

  const mgrList = await fetch(`${app.baseUrl}/api/estimates`, {
    headers: { "x-test-user-id": String(managerId) },
  });
  assert.equal(mgrList.status, 200);
  const mgrIds = new Set(((await mgrList.json()) as Array<{ id: number }>).map((e) => e.id));
  assert.ok(mgrIds.has(subEst.id), "manager sees subordinate estimate");
  assert.ok(!mgrIds.has(peerEst.id), "manager does NOT see peer estimate (not on team)");
});

test("ensurePermissionCatalog is idempotent — running twice produces no duplicate rows", async () => {
  const { ensurePermissionCatalog, invalidatePermissionCatalogCache } = await import("./lib/permissions/seed");
  const { db } = await import("./db");
  const { sql } = await import("drizzle-orm");

  // Force a fresh run, then run a second time and assert the row count is stable.
  invalidatePermissionCatalogCache();
  await ensurePermissionCatalog();
  const before = await db.execute(sql`SELECT COUNT(*)::int AS n FROM permissions`);
  const beforeCount = ((before as any).rows ?? before)[0].n as number;

  invalidatePermissionCatalogCache();
  await ensurePermissionCatalog();
  const after = await db.execute(sql`SELECT COUNT(*)::int AS n FROM permissions`);
  const afterCount = ((after as any).rows ?? after)[0].n as number;

  assert.equal(afterCount, beforeCount, "permissions catalog row count must be stable across repeated boots");

  // And the catalog must contain no semantic duplicates.
  const dupes = await db.execute(sql`
    SELECT module, action, COALESCE(field, '') AS f, COUNT(*)::int AS n
      FROM permissions
     GROUP BY module, action, COALESCE(field, '')
    HAVING COUNT(*) > 1
  `);
  const dupRows = (dupes as any).rows ?? dupes;
  assert.equal(dupRows.length, 0, `expected zero duplicate (module,action,field) rows, got ${JSON.stringify(dupRows)}`);
});

test("sales_rep cannot read product cost fields via /api/products(GET, list, item) — costPrice masked", async () => {
  const repId = secondaryUserIds["sales_representative"];
  const adminId = app.userId;

  // Seed a product with all cost fields populated.
  const created = await storage.createProduct({
    companyId: app.companyId,
    sku: `FLS-PROD-${Date.now()}`,
    name: "FLS Product",
    listPrice: "200.00",
    costPrice: "120.00",
    landingCost: "150.00",
    stock: 10,
  } as any);

  // Admin can see costs.
  const adminItem = await fetch(`${app.baseUrl}/api/products/${created.id}`, {
    headers: { "x-test-user-id": String(adminId) },
  });
  assert.equal(adminItem.status, 200);
  const adminJson = await adminItem.json();
  assert.equal(adminJson.costPrice, "120.000", "admin sees raw costPrice");
  assert.equal(adminJson.landingCost, "150.000", "admin sees raw landingCost");

  // Sales Rep must see costPrice + landingCost masked to null on item endpoint.
  const repItem = await fetch(`${app.baseUrl}/api/products/${created.id}`, {
    headers: { "x-test-user-id": String(repId) },
  });
  assert.equal(repItem.status, 200);
  const repJson = await repItem.json();
  assert.equal(repJson.costPrice, null, "rep cannot see costPrice on /api/products/:id");
  assert.equal(repJson.landingCost, null, "rep cannot see landingCost on /api/products/:id");

  // Same on the list endpoint.
  const repList = await fetch(`${app.baseUrl}/api/products`, {
    headers: { "x-test-user-id": String(repId) },
  });
  assert.equal(repList.status, 200);
  const list = (await repList.json()) as Array<any>;
  const found = list.find((p) => p.id === created.id);
  assert.ok(found, "rep can list the product");
  assert.equal(found.costPrice, null, "rep cannot see costPrice on /api/products list");
  assert.equal(found.landingCost, null, "rep cannot see landingCost on /api/products list");

  // Search endpoint must also mask.
  const repSearch = await fetch(
    `${app.baseUrl}/api/products/search?q=${encodeURIComponent("FLS Product")}`,
    { headers: { "x-test-user-id": String(repId) } },
  );
  assert.equal(repSearch.status, 200);
  const searchList = (await repSearch.json()) as Array<any>;
  const sFound = searchList.find((p) => p.id === created.id);
  if (sFound) {
    assert.equal(sFound.costPrice, null, "rep cannot see costPrice on /api/products/search");
    assert.equal(sFound.landingCost, null, "rep cannot see landingCost on /api/products/search");
  }
});

test("finance CAN PATCH an invoice (invoices.edit) but is denied on a proforma (no deals.edit)", async () => {
  const financeId = secondaryUserIds["finance"];
  const rand = () => Math.random().toString(36).slice(2, 10);

  // Seed one invoice + one proforma in finance's company.
  const invPub = rand();
  const invoice = await storage.createQuote({
    companyId: app.companyId,
    publicId: invPub,
    docNumber: `IF${invPub}`.slice(0, 16),
    type: "invoice",
    clientName: "Finance Edit Test",
    items: [],
    subtotal: "200",
    total: "200",
    currency: "TRY",
    createdBy: financeId,
  });
  const proPub = rand();
  const proforma = await storage.createQuote({
    companyId: app.companyId,
    publicId: proPub,
    docNumber: `PF${proPub}`.slice(0, 16),
    type: "proforma",
    clientName: "Finance Proforma Test",
    items: [],
    subtotal: "100",
    total: "100",
    currency: "TRY",
    createdBy: financeId,
  });

  // Finance has invoices.edit (global) → PATCH invoice should succeed.
  const okRes = await fetch(`${app.baseUrl}/api/quotes/${invoice.id}`, {
    method: "PATCH",
    headers: { "x-test-user-id": String(financeId), "Content-Type": "application/json" },
    body: JSON.stringify({ status: "approved" }),
  });
  assert.equal(okRes.status, 200, "finance can edit invoice rows");

  // Finance lacks deals.edit → PATCH proforma must be denied even though they own it.
  const denyRes = await fetch(`${app.baseUrl}/api/quotes/${proforma.id}`, {
    method: "PATCH",
    headers: { "x-test-user-id": String(financeId), "Content-Type": "application/json" },
    body: JSON.stringify({ status: "approved" }),
  });
  assert.equal(denyRes.status, 403, "finance cannot edit proforma rows (deals.edit missing)");

  // Cleanup
  await storage.deleteQuote(invoice.id, app.companyId).catch(() => {});
  await storage.deleteQuote(proforma.id, app.companyId).catch(() => {});
});

test("/api/dashboard/stats scopes recentQuotes for sales_rep and masks cost fields", async () => {
  const repId = secondaryUserIds["sales_representative"];

  // Create a peer rep in the same company whose quote the first rep must NOT see.
  const peer = await storage.createUser({
    email: `dash-peer-${app.companyId}-${Date.now()}@test.test`,
    password: "x",
    name: "Dashboard Peer",
    role: "sales_representative",
    companyId: app.companyId,
    verifiedAt: new Date(),
  });
  invalidatePolicyCache();

  const rand = () => Math.random().toString(36).slice(2, 10);
  const ownPub = rand();
  const peerPub = rand();
  const ownQuote = await storage.createQuote({
    companyId: app.companyId,
    publicId: ownPub,
    docNumber: `DO${ownPub}`.slice(0, 16),
    type: "proforma",
    clientName: "Rep Own Dashboard Quote",
    items: [{ description: "x", quantity: 1, unitPrice: 100, unitCost: 40, taxRate: 0, total: 100 }],
    subtotal: "100",
    total: "100",
    currency: "TRY",
    createdBy: repId,
  });
  const peerQuote = await storage.createQuote({
    companyId: app.companyId,
    publicId: peerPub,
    docNumber: `DP${peerPub}`.slice(0, 16),
    type: "proforma",
    clientName: "Peer Dashboard Quote",
    items: [],
    subtotal: "100",
    total: "100",
    currency: "TRY",
    createdBy: peer.id,
  });

  // Approve the peer quote so it would otherwise inflate the rep's
  // approved/approvedValue counters if the aggregate weren't scoped.
  await storage.updateQuote(peerQuote.id, app.companyId, { status: "approved" });

  const res = await fetch(`${app.baseUrl}/api/dashboard/stats`, {
    headers: { "x-test-user-id": String(repId) },
  });
  assert.equal(res.status, 200);
  const data = (await res.json()) as {
    recentQuotes: Array<any>;
    approvedCount: number;
    approvedValue: number;
  };

  const seenIds = new Set(data.recentQuotes.map((q) => q.id));
  assert.ok(!seenIds.has(peerQuote.id), "rep must not see peer's quote in dashboard recentQuotes");

  // The rep owns 0 approved quotes → aggregate approvedCount must NOT
  // include the peer's approved row (which lives in the same tenant).
  const ownApproved = (await storage.getAllQuotes(app.companyId)).filter(
    (q) => q.createdBy === repId && q.status === "approved",
  );
  assert.equal(
    data.approvedCount,
    ownApproved.length,
    "dashboard approvedCount must reflect only rows visible to the rep",
  );
  const ownApprovedValue = ownApproved.reduce((s, q) => s + Number(q.total || 0), 0);
  assert.equal(
    Number(data.approvedValue),
    ownApprovedValue,
    "dashboard approvedValue must not leak peer reps' approved totals",
  );

  const myRow = data.recentQuotes.find((q) => q.id === ownQuote.id);
  if (myRow) {
    // FLS: rep has no unit_cost grant → cost-bearing fields stripped to null on the row.
    assert.equal(myRow.grossMargin ?? null, null, "grossMargin masked for rep on dashboard");
    assert.equal(myRow.profit ?? null, null, "profit masked for rep on dashboard");
    if (Array.isArray(myRow.items) && myRow.items.length) {
      for (const it of myRow.items) {
        assert.equal(it.unitCost ?? null, null, "items[].unitCost masked for rep on dashboard");
      }
    }
  }

  await storage.deleteQuote(ownQuote.id, app.companyId).catch(() => {});
  await storage.deleteQuote(peerQuote.id, app.companyId).catch(() => {});
});

test("AI apply endpoints honor RBAC — sales_rep cannot create products via /api/ai/apply-product-create", async () => {
  const repId = secondaryUserIds["sales_representative"];
  const headers = { "x-test-user-id": String(repId), "Content-Type": "application/json" };

  // sales_representative has products.view but NOT products.create.
  const prodCreate = await fetch(`${app.baseUrl}/api/ai/apply-product-create`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      confirmed: true,
      name: "AI Bypass Probe",
      listPrice: "100",
      stockQuantity: 1,
    }),
  });
  assert.equal(prodCreate.status, 403, "sales_rep blocked from AI product create");

  // Finance can't create proforma deals via AI either (no deals.create).
  const financeId = secondaryUserIds["finance"];
  const financeHeaders = { "x-test-user-id": String(financeId), "Content-Type": "application/json" };
  const dealCreate = await fetch(`${app.baseUrl}/api/ai/apply-quote-create`, {
    method: "POST",
    headers: financeHeaders,
    body: JSON.stringify({
      confirmed: true,
      type: "proforma",
      clientName: "Finance Bypass Probe",
      items: [],
      currency: "TRY",
    }),
  });
  assert.equal(dealCreate.status, 403, "finance blocked from AI proforma create (deals.create missing)");
});

test("PATCH /api/quotes/:id authorizes from persisted row, NOT body.type (spoof bypass blocked)", async () => {
  const financeId = secondaryUserIds["finance"];
  const rand = () => Math.random().toString(36).slice(2, 10);

  // Seed a proforma owned by finance (finance has no deals.edit grant).
  const pub = rand();
  const proforma = await storage.createQuote({
    companyId: app.companyId,
    publicId: pub,
    docNumber: `SP${pub}`.slice(0, 16),
    type: "proforma",
    clientName: "Spoof Probe Proforma",
    items: [],
    subtotal: "100",
    total: "100",
    currency: "TRY",
    createdBy: financeId,
  });

  // Attacker payload: claim the row is an invoice in the body, hoping the
  // middleware authorizes against invoices.edit (which finance has).
  const spoof = await fetch(`${app.baseUrl}/api/quotes/${proforma.id}`, {
    method: "PATCH",
    headers: { "x-test-user-id": String(financeId), "Content-Type": "application/json" },
    body: JSON.stringify({ type: "invoice", status: "approved" }),
  });
  assert.equal(
    spoof.status,
    403,
    "spoofed body.type must NOT escalate to invoices.edit on a proforma row",
  );

  await storage.deleteQuote(proforma.id, app.companyId).catch(() => {});
});

// ── Task #64: customers row-level scope ───────────────────────────────────
test("manager (team scope) cannot read another team's customer", async () => {
  const managerId = secondaryUserIds["sales_manager"];
  const repId = secondaryUserIds["sales_representative"];
  // Make the rep a subordinate of the manager so the manager's "team"
  // scope = {self, rep}. Anything created outside that set must be invisible.
  await storage.updateUser(repId, { managerId });
  invalidatePolicyCache();

  const otherRep = await storage.createUser({
    email: `other-rep-cust-${app.companyId}-${Date.now()}@test.test`,
    password: "x",
    name: "Other Rep (customers test)",
    role: "sales_representative",
    companyId: app.companyId,
    verifiedAt: new Date(),
  });

  // Customer owned by the subordinate rep (in manager's team):
  const subCustomer = await storage.createCustomer({
    companyId: app.companyId,
    name: `In-Team Customer ${Date.now()}`,
    type: "corporate",
    createdBy: repId,
  });
  // Customer owned by an unrelated peer rep (NOT on manager's team):
  const peerCustomer = await storage.createCustomer({
    companyId: app.companyId,
    name: `Off-Team Customer ${Date.now()}`,
    type: "corporate",
    createdBy: otherRep.id,
  });

  // List as manager — should include subordinate's customer but exclude peer's.
  const listRes = await fetch(`${app.baseUrl}/api/customers`, {
    headers: { "x-test-user-id": String(managerId) },
  });
  assert.equal(listRes.status, 200);
  const listed = (await listRes.json()) as Array<{ id: number }>;
  const ids = new Set(listed.map((c) => c.id));
  assert.ok(ids.has(subCustomer.id), "manager should see subordinate's customer");
  assert.ok(
    !ids.has(peerCustomer.id),
    "manager should NOT see peer rep's customer (out of team)",
  );

  // GET by id — manager must be 404'd on the off-team customer.
  const getOff = await fetch(`${app.baseUrl}/api/customers/${peerCustomer.id}`, {
    headers: { "x-test-user-id": String(managerId) },
  });
  assert.equal(
    getOff.status,
    404,
    "manager fetching off-team customer must be denied (404)",
  );

  // GET by id — manager CAN read the subordinate's customer.
  const getOwn = await fetch(`${app.baseUrl}/api/customers/${subCustomer.id}`, {
    headers: { "x-test-user-id": String(managerId) },
  });
  assert.equal(getOwn.status, 200);

  // Rep (owner scope) must not see subordinate's-peer customer either.
  const repList = await fetch(`${app.baseUrl}/api/customers`, {
    headers: { "x-test-user-id": String(repId) },
  });
  assert.equal(repList.status, 200);
  const repIds = new Set(((await repList.json()) as Array<{ id: number }>).map((c) => c.id));
  assert.ok(repIds.has(subCustomer.id), "rep should see customers they created");
  assert.ok(!repIds.has(peerCustomer.id), "rep should NOT see another rep's customer");

  // Cleanup
  await storage.deleteCustomer(subCustomer.id, app.companyId).catch(() => {});
  await storage.deleteCustomer(peerCustomer.id, app.companyId).catch(() => {});
});

test("manager scope is enforced on /document-counts, AI customer apply, and notes endpoints", async () => {
  const managerId = secondaryUserIds["sales_manager"];
  const repId = secondaryUserIds["sales_representative"];
  await storage.updateUser(repId, { managerId });
  invalidatePolicyCache();

  const otherRep = await storage.createUser({
    email: `other-rep-bypass-${app.companyId}-${Date.now()}@test.test`,
    password: "x",
    name: "Other Rep (bypass test)",
    role: "sales_representative",
    companyId: app.companyId,
    verifiedAt: new Date(),
  });

  // Off-team customer + a related estimate so it appears in document-counts.
  const offTeamCustomer = await storage.createCustomer({
    companyId: app.companyId,
    name: `Off-Team DocCount Cust ${Date.now()}`,
    type: "corporate",
    createdBy: otherRep.id,
  });
  const stamp = Date.now().toString(36);
  const offTeamEstimate = await storage.createEstimate({
    companyId: app.companyId,
    publicId: `bp-${stamp}`,
    title: "Off-team est for doc counts",
    clientName: "Off-Team",
    customerId: offTeamCustomer.id,
    items: [],
    subtotal: "10",
    total: "10",
    currency: "TRY",
    status: "draft",
    createdBy: otherRep.id,
  });

  // 1) /api/customers/document-counts must NOT include the off-team customer.
  const dcRes = await fetch(`${app.baseUrl}/api/customers/document-counts`, {
    headers: { "x-test-user-id": String(managerId) },
  });
  assert.equal(dcRes.status, 200);
  const counts = (await dcRes.json()) as Array<{ customerId: number }>;
  assert.ok(
    !counts.some(c => c.customerId === offTeamCustomer.id),
    "manager must not see off-team customer in document counts",
  );

  // 2) AI customer update by-id must be blocked on off-team customer.
  const aiByIdRes = await fetch(`${app.baseUrl}/api/ai/apply-customer-update/by-id`, {
    method: "POST",
    headers: { "x-test-user-id": String(managerId), "Content-Type": "application/json" },
    body: JSON.stringify({
      confirmed: true,
      kind: "customer",
      id: offTeamCustomer.id,
      updates: { notes: "pwned" },
    }),
  });
  assert.equal(
    aiByIdRes.status,
    404,
    "AI apply-customer-update/by-id must NOT accept an off-team customer id",
  );

  // 3) AI customer update by name must not match an off-team candidate.
  const aiByNameRes = await fetch(`${app.baseUrl}/api/ai/apply-customer-update`, {
    method: "POST",
    headers: { "x-test-user-id": String(managerId), "Content-Type": "application/json" },
    body: JSON.stringify({
      confirmed: true,
      target: { kind: "customer", name: offTeamCustomer.name },
      updates: { notes: "pwned" },
    }),
  });
  assert.equal(
    aiByNameRes.status,
    404,
    "AI apply-customer-update must NOT find an off-team customer by name",
  );

  // 4) AI apply-contact-create must reject an off-team parent picked by id.
  const aiContactRes = await fetch(`${app.baseUrl}/api/ai/apply-contact-create`, {
    method: "POST",
    headers: { "x-test-user-id": String(managerId), "Content-Type": "application/json" },
    body: JSON.stringify({
      confirmed: true,
      parentCustomerId: offTeamCustomer.id,
      contact: { name: "Mallory" },
    }),
  });
  assert.equal(
    aiContactRes.status,
    404,
    "AI apply-contact-create must NOT add a contact to an off-team parent",
  );

  // 5) Notes/calendar list endpoints scope by author.
  const offTeamNote = await storage.createNote({
    companyId: app.companyId,
    title: `Off-team note ${Date.now()}`,
    content: "secret",
    customerId: offTeamCustomer.id,
    createdBy: otherRep.id,
  } as any);

  const notesRes = await fetch(`${app.baseUrl}/api/notes`, {
    headers: { "x-test-user-id": String(managerId) },
  });
  assert.equal(notesRes.status, 200);
  const notes = (await notesRes.json()) as Array<{ id: number }>;
  assert.ok(
    !notes.some(n => n.id === offTeamNote.id),
    "manager must not see off-team rep's note in /api/notes",
  );

  // Direct PUT on the off-team note is denied.
  const putNoteRes = await fetch(`${app.baseUrl}/api/notes/${offTeamNote.id}`, {
    method: "PUT",
    headers: { "x-test-user-id": String(managerId), "Content-Type": "application/json" },
    body: JSON.stringify({ title: "hijacked" }),
  });
  assert.equal(
    putNoteRes.status,
    404,
    "manager must not be able to PUT an off-team note",
  );

  // Cleanup
  await storage.deleteNote(offTeamNote.id, app.companyId).catch(() => {});
  await storage.deleteEstimate(offTeamEstimate.id, app.companyId).catch(() => {});
  await storage.deleteCustomer(offTeamCustomer.id, app.companyId).catch(() => {});
});

test("AI-created customer/product are owned by creator and visible under owner scope", async () => {
  const repId = secondaryUserIds["sales_representative"];
  // Detach from any previous test's manager wiring so rep is owner-scoped only.
  await storage.updateUser(repId, { managerId: null as any });
  invalidatePolicyCache();

  const stamp = Date.now().toString(36);
  const repHeaders = {
    "x-test-user-id": String(repId),
    "Content-Type": "application/json",
  };

  // 1) AI customer create — record should be owned by the rep and visible.
  const aiCustRes = await fetch(`${app.baseUrl}/api/ai/apply-customer-create`, {
    method: "POST",
    headers: repHeaders,
    body: JSON.stringify({
      confirmed: true,
      type: "corporate",
      name: `AI-Created Cust ${stamp}`,
    }),
  });
  assert.equal(aiCustRes.status, 201);
  const aiCustomer = (await aiCustRes.json()) as { id: number; createdBy: number | null };
  assert.equal(
    aiCustomer.createdBy,
    repId,
    "AI-created customer should be owned by the calling rep",
  );

  const listCustRes = await fetch(`${app.baseUrl}/api/customers`, {
    headers: { "x-test-user-id": String(repId) },
  });
  assert.equal(listCustRes.status, 200);
  const custList = (await listCustRes.json()) as Array<{ id: number }>;
  assert.ok(
    custList.some(c => c.id === aiCustomer.id),
    "rep should see their own AI-created customer in the list",
  );

  // 2) AI product create — only super_admin has products.create; verify the
  //    record is stamped with the caller's id so future scope tightening is safe.
  const aiProdRes = await fetch(`${app.baseUrl}/api/ai/apply-product-create`, {
    method: "POST",
    headers: { "x-test-user-id": String(app.userId), "Content-Type": "application/json" },
    body: JSON.stringify({
      confirmed: true,
      name: `AI-Created Prod ${stamp}`,
      listPrice: "1",
    }),
  });
  assert.equal(aiProdRes.status, 201);
  const aiProduct = (await aiProdRes.json()) as { id: number; createdBy: number | null };
  assert.equal(
    aiProduct.createdBy,
    app.userId,
    "AI-created product should be owned by the calling user",
  );

  // Cleanup
  await storage.deleteCustomer(aiCustomer.id, app.companyId).catch(() => {});
  await storage.deleteProduct(aiProduct.id, app.companyId).catch(() => {});
});
