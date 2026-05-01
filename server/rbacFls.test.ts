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

async function fetchSampleDealAs(userId: number, role: string): Promise<SampleDeal> {
  const res = await fetch(`${app.baseUrl}/api/demo/sample-deal?role=${role}`, {
    headers: { "x-test-user-id": String(userId) },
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
