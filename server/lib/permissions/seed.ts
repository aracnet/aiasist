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

/**
 * Self-heal the permissions catalog uniqueness invariant. The original
 * table-level UNIQUE (module, action, field) is NULL-unsafe in Postgres,
 * so action-level rows (field IS NULL) could be inserted repeatedly via
 * onConflictDoNothing(). Drop that constraint if present, dedupe any
 * duplicates that already accumulated (remapping role_permissions to the
 * surviving canonical row), then create two partial unique indexes that
 * cover both NULL and non-NULL field cases. Idempotent.
 */
async function ensurePermissionsUniqueIndexes(): Promise<void> {
  await db.execute(sql`
    ALTER TABLE permissions
      DROP CONSTRAINT IF EXISTS permissions_module_action_field_unique
  `);
  // Older DBs may also have a plain (non-partial) unique index left over
  // from the first Drizzle push under the broken schema definition.
  await db.execute(sql`DROP INDEX IF EXISTS permissions_module_action_field_unique`);

  // Remap any role_permissions rows that point at duplicate permissions
  // onto the canonical (lowest-id) row, then delete the duplicates.
  await db.execute(sql`
    WITH dupes AS (
      SELECT id,
             MIN(id) OVER (PARTITION BY module, action, COALESCE(field, '')) AS canonical_id
        FROM permissions
    )
    UPDATE role_permissions rp
       SET permission_id = d.canonical_id
      FROM dupes d
     WHERE rp.permission_id = d.id
       AND d.id <> d.canonical_id
  `);
  await db.execute(sql`
    DELETE FROM permissions p
     USING (
       SELECT id,
              MIN(id) OVER (PARTITION BY module, action, COALESCE(field, '')) AS canonical_id
         FROM permissions
     ) d
     WHERE p.id = d.id
       AND d.id <> d.canonical_id
  `);

  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS permissions_mod_act_unique_when_field_null
      ON permissions (module, action)
      WHERE field IS NULL
  `);
  await db.execute(sql`
    CREATE UNIQUE INDEX IF NOT EXISTS permissions_mod_act_field_unique_when_field_set
      ON permissions (module, action, field)
      WHERE field IS NOT NULL
  `);
}

export async function ensurePermissionCatalog(): Promise<Map<string, number>> {
  if (!permissionCatalogReady) {
    permissionCatalogReady = (async () => {
      // First, make sure the partial unique indexes exist so the inserts
      // below cannot create duplicates. This call is idempotent.
      await ensurePermissionsUniqueIndexes();

      const all = listAllPermissions();
      // Insert missing rows, scoped to the matching partial unique index
      // so action-level (field IS NULL) and field-level rows each get
      // proper conflict handling.
      for (const p of all) {
        if (p.field == null) {
          await db.execute(sql`
            INSERT INTO permissions (module, action, field)
            VALUES (${p.module}, ${p.action}, NULL)
            ON CONFLICT (module, action) WHERE field IS NULL DO NOTHING
          `);
        } else {
          await db.execute(sql`
            INSERT INTO permissions (module, action, field)
            VALUES (${p.module}, ${p.action}, ${p.field})
            ON CONFLICT (module, action, field) WHERE field IS NOT NULL DO NOTHING
          `);
        }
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
 * Idempotent boot-time DDL: add the `created_by` ownership columns to
 * tables that gained team/owner-scope filtering in task #64 (customers,
 * products, bank_accounts, notes, calendar_events, conversations).
 * Mirrors migrations/2026-05-01_team_scope_ownership_columns.sql so a
 * fresh boot can self-apply without running the migration manually.
 */
async function ensureOwnershipColumns(): Promise<void> {
  await db.execute(sql`ALTER TABLE customers       ADD COLUMN IF NOT EXISTS created_by INTEGER`);
  await db.execute(sql`ALTER TABLE products        ADD COLUMN IF NOT EXISTS created_by INTEGER`);
  await db.execute(sql`ALTER TABLE bank_accounts   ADD COLUMN IF NOT EXISTS created_by INTEGER`);
  await db.execute(sql`ALTER TABLE notes           ADD COLUMN IF NOT EXISTS created_by INTEGER`);
  await db.execute(sql`ALTER TABLE calendar_events ADD COLUMN IF NOT EXISTS created_by INTEGER`);
  await db.execute(sql`ALTER TABLE conversations   ADD COLUMN IF NOT EXISTS created_by INTEGER`);
}

/**
 * One-shot startup migration: seed RBAC rows for any existing company that
 * doesn't have its system roles yet, and migrate legacy users.role values
 * onto the new role keys via {@link LEGACY_ROLE_MAP}.
 */
export async function bootstrapRbacForExistingCompanies(): Promise<void> {
  await ensureOwnershipColumns();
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

  // Legacy-tenant scope correction: pipeline_deals still has no ownership
  // column, so any "team"/"owner" grants on the pipeline module would
  // over-promise (matrix shows owner/team, code can only enforce
  // company-wide). Promote them to "global" so the policy matches reality.
  // Customers used to be promoted here too, but it now carries created_by
  // (task #64) and is enforced at the row level by /api/customers handlers,
  // so the matrix-default scopes are honoured as-is.
  // Idempotent — runs every boot but only touches mismatched rows.
  await db.execute(sql`
    UPDATE role_permissions rp
       SET scope = 'global'
      FROM permissions p
     WHERE rp.permission_id = p.id
       AND p.module = 'pipeline'
       AND rp.scope <> 'global'
  `);
}
