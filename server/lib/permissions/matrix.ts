import type { PermissionScope } from "@shared/schema";

export const ROLE_KEYS = [
  "super_admin",
  "sales_manager",
  "sales_representative",
  "finance",
] as const;

export type RoleKey = (typeof ROLE_KEYS)[number];

export const ROLE_LABELS: Record<RoleKey, string> = {
  super_admin: "Super Admin",
  sales_manager: "Sales Manager",
  sales_representative: "Sales Representative",
  finance: "Finance & Accounting",
};

export const MODULES = [
  "deals",
  "invoices",
  "customers",
  "products",
  "finance",
  "pipeline",
] as const;

export type ModuleKey = (typeof MODULES)[number];

export const ACTIONS = ["view", "create", "edit", "delete", "export"] as const;
export type ActionKey = (typeof ACTIONS)[number];

export const COST_FIELDS = [
  "unit_cost",
  "landing_cost",
  "gross_margin",
  "profit",
] as const;
export type CostField = (typeof COST_FIELDS)[number];

/**
 * Per-module schema-name aliases for canonical cost fields. The matrix talks
 * in canonical names ("unit_cost", "landing_cost", …) but actual table/JSON
 * payloads sometimes use a different column. For example, `products.costPrice`
 * is conceptually the same as a quote-line `unit_cost`, so the masker must
 * also strip `cost_price` / `costPrice` from product payloads when the caller
 * lacks the `unit_cost` view_field grant on `products`.
 *
 * Keys are module names; values map a canonical CostField to extra snake_case
 * column names that should be masked/stripped alongside the canonical name.
 */
export const FIELD_ALIASES_BY_MODULE: Partial<
  Record<ModuleKey, Partial<Record<CostField, string[]>>>
> = {
  products: {
    unit_cost: ["cost_price"],
  },
};

export interface PermissionGrant {
  module: ModuleKey;
  action: ActionKey | "view_field";
  field?: CostField;
  scope: PermissionScope;
}

const MODULE_ACTIONS: Array<[ModuleKey, ActionKey[]]> = [
  ["deals", ["view", "create", "edit", "delete", "export"]],
  ["invoices", ["view", "create", "edit", "delete", "export"]],
  ["customers", ["view", "create", "edit", "delete", "export"]],
  ["products", ["view", "create", "edit", "delete", "export"]],
  ["finance", ["view", "create", "edit", "delete", "export"]],
  ["pipeline", ["view", "create", "edit", "delete", "export"]],
];

const COST_FIELD_MODULES: ModuleKey[] = ["deals", "invoices", "products"];

export function listAllPermissions(): Array<{ module: ModuleKey; action: string; field: string | null }> {
  const out: Array<{ module: ModuleKey; action: string; field: string | null }> = [];
  for (const [mod, actions] of MODULE_ACTIONS) {
    for (const act of actions) {
      out.push({ module: mod, action: act, field: null });
    }
  }
  for (const mod of COST_FIELD_MODULES) {
    for (const f of COST_FIELDS) {
      out.push({ module: mod, action: "view_field", field: f });
    }
  }
  return out;
}

export function defaultGrantsForRole(role: RoleKey): PermissionGrant[] {
  const grants: PermissionGrant[] = [];
  const grant = (module: ModuleKey, action: ActionKey, scope: PermissionScope) =>
    grants.push({ module, action, scope });
  const grantField = (module: ModuleKey, field: CostField, scope: PermissionScope) =>
    grants.push({ module, action: "view_field", field, scope });

  switch (role) {
    case "super_admin": {
      for (const [mod, acts] of MODULE_ACTIONS) for (const a of acts) grant(mod, a, "global");
      for (const mod of COST_FIELD_MODULES) for (const f of COST_FIELDS) grantField(mod, f, "global");
      break;
    }
    case "sales_manager": {
      for (const a of ACTIONS) grant("deals", a, "team");
      for (const a of ACTIONS) grant("invoices", a, "team");
      // Customers table has no ownership column — shared company-wide
      // resource. Scope is "global" so the matrix matches what we can
      // actually enforce at the row level.
      for (const a of ACTIONS) grant("customers", a, "global");
      grant("products", "view", "global");
      // Pipeline has no ownership column — treat it as a company-wide
      // collaboration view. Scope is "global" (i.e. company-scoped) so the
      // matrix matches actual enforcement.
      grant("pipeline", "view", "global");
      grant("pipeline", "create", "global");
      grant("pipeline", "edit", "global");
      grant("pipeline", "delete", "global");
      grant("finance", "view", "team");
      for (const mod of COST_FIELD_MODULES) for (const f of COST_FIELDS) grantField(mod, f, "team");
      break;
    }
    case "sales_representative": {
      grant("deals", "view", "owner");
      grant("deals", "create", "owner");
      grant("deals", "edit", "owner");
      grant("invoices", "view", "owner");
      grant("invoices", "create", "owner");
      grant("invoices", "edit", "owner");
      // Customers table has no ownership column — Sales Rep gets the
      // same company-wide read/write access as everyone else.
      grant("customers", "view", "global");
      grant("customers", "create", "global");
      grant("customers", "edit", "global");
      grant("products", "view", "global");
      // Pipeline = company-wide collaboration board (no ownership column).
      grant("pipeline", "view", "global");
      grant("pipeline", "edit", "global");
      // No cost-field grants — Sales Rep is blind to cost/margin/profit.
      break;
    }
    case "finance": {
      grant("deals", "view", "global");
      grant("deals", "export", "global");
      for (const a of ACTIONS) grant("invoices", a, "global");
      grant("customers", "view", "global");
      grant("products", "view", "global");
      grant("products", "edit", "global");
      for (const a of ACTIONS) grant("finance", a, "global");
      grant("pipeline", "view", "global");
      for (const mod of COST_FIELD_MODULES) for (const f of COST_FIELDS) grantField(mod, f, "global");
      break;
    }
  }
  return grants;
}

export const LEGACY_ROLE_MAP: Record<string, RoleKey> = {
  owner: "super_admin",
  sales_manager: "sales_manager",
  logistics: "finance",
  viewer: "sales_representative",
  user: "sales_representative",
};
