import { db } from "../../db";
import { roles, permissions, rolePermissions } from "@shared/schema";
import { and, eq, sql } from "drizzle-orm";
import {
  ROLE_KEYS,
  ROLE_LABELS,
  listAllPermissions,
  defaultGrantsForRole,
  type RoleKey,
} from "./matrix";

let permissionCatalogReady: Promise<Map<string, number>> | null = null;

function permKey(module: string, action: string, field: string | null): string {
  return `${module}::${action}::${field ?? ""}`;
}

export async function ensurePermissionCatalog(): Promise<Map<string, number>> {
  if (!permissionCatalogReady) {
    permissionCatalogReady = (async () => {
      const all = listAllPermissions();
      // Insert missing rows. Use NULL-safe lookup via COALESCE on read-back.
      for (const p of all) {
        await db
          .insert(permissions)
          .values({ module: p.module, action: p.action, field: p.field })
          .onConflictDoNothing();
      }
      const rows = await db.select().from(permissions);
      const map = new Map<string, number>();
      for (const r of rows) map.set(permKey(r.module, r.action, r.field ?? null), r.id);
      return map;
    })();
  }
  return permissionCatalogReady;
}

export function invalidatePermissionCatalogCache() {
  permissionCatalogReady = null;
}

export async function seedRolesForCompany(companyId: number): Promise<void> {
  const catalog = await ensurePermissionCatalog();

  for (const key of ROLE_KEYS) {
    const existing = await db
      .select()
      .from(roles)
      .where(and(eq(roles.companyId, companyId), eq(roles.key, key)));
    let role = existing[0];
    if (!role) {
      const [created] = await db
        .insert(roles)
        .values({ companyId, key, name: ROLE_LABELS[key], isSystem: true })
        .onConflictDoNothing()
        .returning();
      role = created ?? (await db.select().from(roles).where(and(eq(roles.companyId, companyId), eq(roles.key, key))))[0];
    }
    if (!role) continue;

    const grants = defaultGrantsForRole(key as RoleKey);
    const existingGrants = await db
      .select()
      .from(rolePermissions)
      .where(eq(rolePermissions.roleId, role.id));
    if (existingGrants.length > 0) continue; // don't overwrite admin-edited matrix

    for (const g of grants) {
      const pid = catalog.get(permKey(g.module, g.action, g.field ?? null));
      if (!pid) continue;
      await db
        .insert(rolePermissions)
        .values({ roleId: role.id, permissionId: pid, scope: g.scope })
        .onConflictDoNothing();
    }
  }
}

/**
 * One-shot startup migration: seed RBAC rows for any existing company that
 * doesn't have its system roles yet, and migrate legacy users.role values
 * onto the new role keys via {@link LEGACY_ROLE_MAP}.
 */
export async function bootstrapRbacForExistingCompanies(): Promise<void> {
  await ensurePermissionCatalog();
  const companies = await db.execute(sql`SELECT id FROM companies`);
  const rows = (companies as any).rows ?? companies;
  for (const r of rows) {
    await seedRolesForCompany(r.id);
  }
  // Map legacy role names to new keys.
  await db.execute(sql`UPDATE users SET role = 'super_admin' WHERE role = 'owner'`);
  await db.execute(sql`UPDATE users SET role = 'finance' WHERE role = 'logistics'`);
  await db.execute(sql`UPDATE users SET role = 'sales_representative' WHERE role IN ('viewer','user')`);

  // Legacy-tenant scope correction: customers + pipeline_deals tables have
  // no ownership column, so any "team"/"owner" grants on those modules
  // would over-promise (matrix shows owner/team, code can only enforce
  // company-wide). Promote them to "global" so the policy matches reality.
  // Idempotent — runs every boot but only touches mismatched rows.
  await db.execute(sql`
    UPDATE role_permissions rp
       SET scope = 'global'
      FROM permissions p
     WHERE rp.permission_id = p.id
       AND p.module IN ('customers', 'pipeline')
       AND rp.scope <> 'global'
  `);
}
