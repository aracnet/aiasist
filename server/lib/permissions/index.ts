import { db } from "../../db";
import { roles, rolePermissions, permissions, users } from "@shared/schema";
import type { User, PermissionScope } from "@shared/schema";
import { and, eq, sql } from "drizzle-orm";
import {
  ROLE_KEYS,
  ROLE_LABELS,
  COST_FIELDS,
  FIELD_ALIASES_BY_MODULE,
  type ModuleKey,
  type ActionKey,
  type CostField,
} from "./matrix";

export {
  ROLE_KEYS,
  ROLE_LABELS,
  MODULES,
  ACTIONS,
  COST_FIELDS,
  LEGACY_ROLE_MAP,
} from "./matrix";
export type { ModuleKey, ActionKey, CostField, RoleKey } from "./matrix";

interface CachedPolicy {
  // module -> action -> scope (most permissive wins)
  actions: Map<string, Map<string, PermissionScope>>;
  // module -> set of cost fields the role may view
  fieldGrants: Map<string, Set<string>>;
}

const policyCache = new Map<number, Promise<CachedPolicy>>();

export function invalidatePolicyCache(roleId?: number) {
  if (roleId == null) policyCache.clear();
  else policyCache.delete(roleId);
}

function widerScope(a: PermissionScope, b: PermissionScope): PermissionScope {
  // global > team > owner
  const order = { owner: 0, team: 1, global: 2 } as const;
  return order[a] >= order[b] ? a : b;
}

async function loadPolicyForRole(roleId: number): Promise<CachedPolicy> {
  const rows = await db
    .select({
      module: permissions.module,
      action: permissions.action,
      field: permissions.field,
      scope: rolePermissions.scope,
    })
    .from(rolePermissions)
    .innerJoin(permissions, eq(rolePermissions.permissionId, permissions.id))
    .where(eq(rolePermissions.roleId, roleId));

  const actions = new Map<string, Map<string, PermissionScope>>();
  const fieldGrants = new Map<string, Set<string>>();

  for (const r of rows) {
    if (r.action === "view_field" && r.field) {
      let set = fieldGrants.get(r.module);
      if (!set) {
        set = new Set();
        fieldGrants.set(r.module, set);
      }
      set.add(r.field);
    } else {
      let modMap = actions.get(r.module);
      if (!modMap) {
        modMap = new Map();
        actions.set(r.module, modMap);
      }
      const existing = modMap.get(r.action);
      modMap.set(r.action, existing ? widerScope(existing, r.scope as PermissionScope) : (r.scope as PermissionScope));
    }
  }
  return { actions, fieldGrants };
}

async function getRoleIdForUser(user: User): Promise<number | null> {
  if (!user.companyId) return null;
  const [row] = await db
    .select()
    .from(roles)
    .where(and(eq(roles.companyId, user.companyId), eq(roles.key, user.role)));
  return row?.id ?? null;
}

export async function getPolicyForUser(user: User): Promise<CachedPolicy | null> {
  const roleId = await getRoleIdForUser(user);
  if (!roleId) return null;
  let p = policyCache.get(roleId);
  if (!p) {
    p = loadPolicyForRole(roleId);
    policyCache.set(roleId, p);
  }
  return p;
}

export async function canUser(
  user: User,
  module: ModuleKey,
  action: ActionKey,
): Promise<boolean> {
  const policy = await getPolicyForUser(user);
  if (!policy) return false;
  return policy.actions.get(module)?.has(action) ?? false;
}

export async function getScope(
  user: User,
  module: ModuleKey,
  action: ActionKey,
): Promise<PermissionScope | null> {
  const policy = await getPolicyForUser(user);
  if (!policy) return null;
  return policy.actions.get(module)?.get(action) ?? null;
}

export async function canViewField(
  user: User,
  module: ModuleKey,
  field: CostField,
): Promise<boolean> {
  const policy = await getPolicyForUser(user);
  if (!policy) return false;
  return policy.fieldGrants.get(module)?.has(field) ?? false;
}

export async function getSubordinateIds(user: User): Promise<number[]> {
  if (!user.companyId) return [];
  const subs = await db
    .select({ id: users.id })
    .from(users)
    .where(and(eq(users.companyId, user.companyId), eq(users.managerId, user.id)));
  return subs.map((s) => s.id);
}

/**
 * Resolve the set of user-ids whose data this user can access in a given
 * (module, action). Returns:
 *   - `null`  → global access (no createdBy filter beyond companyId)
 *   - `number[]` → restrict to records created by these users (own + subordinates)
 *   - `[]`    → no scope granted (caller should 403 or return empty)
 */
export async function resolveAccessibleUserIds(
  user: User,
  module: ModuleKey,
  action: ActionKey,
): Promise<number[] | null> {
  const scope = await getScope(user, module, action);
  if (!scope) return [];
  if (scope === "global") return null;
  if (scope === "owner") return [user.id];
  // team
  const subs = await getSubordinateIds(user);
  return [user.id, ...subs];
}

/**
 * Strip cost-sensitive fields from a payload (or array of payloads) when the
 * user lacks the corresponding view_field grant. Mutates and returns the input
 * for ergonomic chaining; mask = set to `null` (key kept).
 */
/**
 * Resolve the full list of snake_case keys that need to be masked/stripped
 * for a given module, given a set of canonical CostFields the caller is NOT
 * allowed to see. Includes per-module aliases declared in
 * {@link FIELD_ALIASES_BY_MODULE} (e.g. products.cost_price → unit_cost).
 */
function resolveMaskableKeys(module: ModuleKey, deniedFields: readonly CostField[]): string[] {
  const out = new Set<string>();
  const aliasMap = FIELD_ALIASES_BY_MODULE[module] ?? {};
  for (const f of deniedFields) {
    out.add(f);
    const aliases = aliasMap[f] ?? [];
    for (const a of aliases) out.add(a);
  }
  return Array.from(out);
}

const toCamel = (snake: string): string => snake.replace(/_([a-z])/g, (_, c) => c.toUpperCase());

export async function applyFls<T>(
  user: User,
  module: ModuleKey,
  payload: T,
): Promise<T> {
  const policy = await getPolicyForUser(user);
  if (!policy) return payload;
  const granted = policy.fieldGrants.get(module) ?? new Set<string>();
  const deniedCanonical = COST_FIELDS.filter((f) => !granted.has(f));
  if (deniedCanonical.length === 0) return payload;
  const keysToMask = resolveMaskableKeys(module, deniedCanonical);

  const maskRow = (row: any) => {
    if (!row || typeof row !== "object") return;
    for (const k of keysToMask) {
      const camel = toCamel(k);
      if (k in row) row[k] = null;
      if (camel in row) row[camel] = null;
    }
    // Also mask line items if present (quotes/invoices with items array).
    // Items live inside `deals`/`invoices` payloads, so use the deals alias
    // table for them (cost_price stays product-only).
    if (Array.isArray(row.items)) {
      for (const it of row.items) {
        if (it && typeof it === "object") {
          for (const f of deniedCanonical) {
            const camel = toCamel(f);
            if (f in it) it[f] = null;
            if (camel in it) it[camel] = null;
          }
        }
      }
    }
  };

  if (Array.isArray(payload)) {
    for (const row of payload) maskRow(row);
  } else {
    maskRow(payload);
  }
  return payload;
}

/**
 * Inverse of {@link applyFls} for write payloads: drop cost-sensitive fields
 * from an incoming body (and from each item in `items[]`) when the caller
 * lacks the corresponding view_field grant for the module. Prevents a role
 * with no visibility on cost/margin/profit from also being able to *set*
 * those values via POST/PATCH. Mutates and returns the input.
 */
export async function stripFlsForWrite<T extends object | undefined | null>(
  user: User,
  module: ModuleKey,
  payload: T,
): Promise<T> {
  if (!payload || typeof payload !== "object") return payload;
  const policy = await getPolicyForUser(user);
  if (!policy) return payload;
  const granted = policy.fieldGrants.get(module) ?? new Set<string>();
  const deniedCanonical = COST_FIELDS.filter((f) => !granted.has(f));
  if (deniedCanonical.length === 0) return payload;
  const keysToStrip = resolveMaskableKeys(module, deniedCanonical);

  const stripRow = (row: any) => {
    if (!row || typeof row !== "object") return;
    for (const k of keysToStrip) {
      const camel = toCamel(k);
      if (k in row) delete row[k];
      if (camel in row) delete row[camel];
    }
    if (Array.isArray(row.items)) {
      for (const it of row.items) stripRow(it);
    }
  };
  stripRow(payload);
  return payload;
}

export interface FlattenedPolicy {
  role: { key: string; label: string };
  actions: Record<string, Record<string, PermissionScope>>;
  fields: Record<string, string[]>;
}

export async function flattenedPolicyForUser(user: User): Promise<FlattenedPolicy | null> {
  const policy = await getPolicyForUser(user);
  if (!policy) return null;
  const actions: Record<string, Record<string, PermissionScope>> = {};
  policy.actions.forEach((m, mod) => {
    actions[mod] = {};
    m.forEach((scope, act) => {
      actions[mod][act] = scope;
    });
  });
  const fields: Record<string, string[]> = {};
  policy.fieldGrants.forEach((set, mod) => {
    fields[mod] = Array.from(set);
  });
  return {
    role: { key: user.role, label: ROLE_LABELS[user.role as keyof typeof ROLE_LABELS] ?? user.role },
    actions,
    fields,
  };
}

/**
 * Express middleware factory: gate a route by (module, action). Stashes the
 * resolved scope and accessible user-id list onto `req.scope` for downstream
 * handlers / storage queries.
 */
/**
 * Returns true iff the record's owner is inside the caller's accessible-user
 * set. `accessibleUserIds === null` means global (everything inside the
 * tenant), `[]` means deny, and a non-empty array restricts to those creators.
 *
 * `recordOwnerId` should be the row's `createdBy` (or equivalent ownership
 * column). When the record has no owner column populated, treat it as
 * inaccessible for owner/team scopes — global callers still pass.
 */
export function isRecordInScope(
  accessibleUserIds: number[] | null | undefined,
  recordOwnerId: number | null | undefined,
): boolean {
  if (accessibleUserIds === null || accessibleUserIds === undefined) return true;
  if (accessibleUserIds.length === 0) return false;
  if (recordOwnerId == null) return false;
  return accessibleUserIds.includes(recordOwnerId);
}

export function requirePermission(module: ModuleKey, action: ActionKey) {
  return async (req: any, res: any, next: any) => {
    const user: User | undefined = req.currentUser;
    if (!user) return res.status(401).json({ error: "Not authenticated" });
    const scope = await getScope(user, module, action);
    if (!scope) {
      return res.status(403).json({ error: "Insufficient permissions", module, action });
    }
    const accessibleUserIds = await resolveAccessibleUserIds(user, module, action);
    req.scope = { module, action, scope, accessibleUserIds };
    next();
  };
}
