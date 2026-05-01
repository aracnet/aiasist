-- Task #61: Dynamic RBAC + Field-Level Security
-- Adds per-company role definitions, a permissions catalog, role grants,
-- and the supporting columns on users/products. Idempotent.

-- ── users.manager_id ──────────────────────────────────────────────────────
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS manager_id INTEGER REFERENCES users(id) ON DELETE SET NULL;

-- ── products.landing_cost ─────────────────────────────────────────────────
ALTER TABLE products
  ADD COLUMN IF NOT EXISTS landing_cost NUMERIC(12, 3);

-- ── roles ────────────────────────────────────────────────────────────────
CREATE TABLE IF NOT EXISTS roles (
  id          SERIAL PRIMARY KEY,
  company_id  INTEGER REFERENCES companies(id) ON DELETE CASCADE,
  key         VARCHAR(50) NOT NULL,
  name        VARCHAR(100) NOT NULL,
  is_system   BOOLEAN NOT NULL DEFAULT false,
  created_at  TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT roles_company_key_unique UNIQUE (company_id, key)
);

-- ── permissions catalog (module × action × field) ────────────────────────
CREATE TABLE IF NOT EXISTS permissions (
  id      SERIAL PRIMARY KEY,
  module  VARCHAR(50) NOT NULL,
  action  VARCHAR(50) NOT NULL,
  field   VARCHAR(100)
);

-- ── role_permissions: role × permission with scope ───────────────────────
CREATE TABLE IF NOT EXISTS role_permissions (
  id            SERIAL PRIMARY KEY,
  role_id       INTEGER NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id INTEGER NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  scope         VARCHAR(20) NOT NULL DEFAULT 'global'
                CHECK (scope IN ('global', 'team', 'owner')),
  CONSTRAINT role_permissions_role_perm_unique UNIQUE (role_id, permission_id)
);

-- ── permissions catalog uniqueness fix (NULL-safe) ───────────────────────
-- The original table-level UNIQUE (module, action, field) was NULL-unsafe
-- (Postgres treats NULL as distinct, so action-level rows where
-- field IS NULL could be inserted repeatedly). Drop it if present, dedupe
-- any duplicates that already accumulated, and replace with two partial
-- unique indexes that cover both cases (field NULL vs. field set).
ALTER TABLE permissions
  DROP CONSTRAINT IF EXISTS permissions_module_action_field_unique;

-- Remap role_permissions to surviving canonical rows, then drop the
-- non-canonical duplicates so the new partial indexes can be built.
WITH dupes AS (
  SELECT id,
         MIN(id) OVER (PARTITION BY module, action, COALESCE(field, '')) AS canonical_id
    FROM permissions
)
UPDATE role_permissions rp
   SET permission_id = d.canonical_id
  FROM dupes d
 WHERE rp.permission_id = d.id
   AND d.id <> d.canonical_id;

DELETE FROM permissions p
 USING (
   SELECT id,
          MIN(id) OVER (PARTITION BY module, action, COALESCE(field, '')) AS canonical_id
     FROM permissions
 ) d
 WHERE p.id = d.id
   AND d.id <> d.canonical_id;

CREATE UNIQUE INDEX IF NOT EXISTS permissions_mod_act_unique_when_field_null
  ON permissions (module, action)
  WHERE field IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS permissions_mod_act_field_unique_when_field_set
  ON permissions (module, action, field)
  WHERE field IS NOT NULL;

-- ── Legacy role string migration (idempotent) ────────────────────────────
-- Mirrors LEGACY_ROLE_MAP in server/lib/permissions/matrix.ts.
UPDATE users SET role = 'super_admin'        WHERE role = 'owner';
UPDATE users SET role = 'finance'            WHERE role = 'logistics';
UPDATE users SET role = 'sales_representative' WHERE role IN ('viewer', 'user');

-- Roles + role_permissions are then populated at boot by
-- bootstrapRbacForExistingCompanies() in server/lib/permissions/seed.ts.

-- ── Legacy-tenant scope backfill (idempotent) ────────────────────────────
-- Customers and pipeline_deals tables have no ownership column, so any
-- previously-seeded role_permission rows that pinned customers/pipeline
-- to "team" or "owner" scope cannot actually be enforced at the row
-- level and would over-promise (matrix says owner/team, code can only
-- enforce company-wide). Promote those rows to "global" so the policy
-- the user sees matches what the server actually checks.
UPDATE role_permissions rp
   SET scope = 'global'
  FROM permissions p
 WHERE rp.permission_id = p.id
   AND p.module IN ('customers', 'pipeline')
   AND rp.scope <> 'global';
