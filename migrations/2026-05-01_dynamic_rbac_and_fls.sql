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
  field   VARCHAR(100),
  CONSTRAINT permissions_module_action_field_unique UNIQUE (module, action, field)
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

-- ── Legacy role string migration (idempotent) ────────────────────────────
-- Mirrors LEGACY_ROLE_MAP in server/lib/permissions/matrix.ts.
UPDATE users SET role = 'super_admin'        WHERE role = 'owner';
UPDATE users SET role = 'finance'            WHERE role = 'logistics';
UPDATE users SET role = 'sales_representative' WHERE role IN ('viewer', 'user');

-- Roles + role_permissions are then populated at boot by
-- bootstrapRbacForExistingCompanies() in server/lib/permissions/seed.ts.
