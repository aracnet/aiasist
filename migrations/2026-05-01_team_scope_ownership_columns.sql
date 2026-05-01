-- Task #64: Extend team/owner scope enforcement to ownership-bearing tables.
-- Adds `created_by` columns so list/get/patch/delete handlers can filter by
-- req.scope.accessibleUserIds the same way the Quotes/Estimates routes do.
-- Idempotent.

ALTER TABLE customers       ADD COLUMN IF NOT EXISTS created_by INTEGER;
ALTER TABLE products        ADD COLUMN IF NOT EXISTS created_by INTEGER;
ALTER TABLE bank_accounts   ADD COLUMN IF NOT EXISTS created_by INTEGER;
ALTER TABLE notes           ADD COLUMN IF NOT EXISTS created_by INTEGER;
ALTER TABLE calendar_events ADD COLUMN IF NOT EXISTS created_by INTEGER;
ALTER TABLE conversations   ADD COLUMN IF NOT EXISTS created_by INTEGER;

-- Now that customers carries an ownership column, undo the legacy
-- "promote customers grants to global" hack from
-- 2026-05-01_dynamic_rbac_and_fls.sql (and seed.ts/bootstrapRbacForExistingCompanies).
-- Restore the matrix-default scope for any role_permissions rows that were
-- forced to "global" purely because the table lacked a creator column. We
-- do this by reseeding from the matrix only for `customers` rows that are
-- still pinned to "global" but should have been "team"/"owner" per the
-- current matrix defaults.
--
-- We don't touch `pipeline` here because pipeline_deals does not yet have a
-- created_by column. Once it does, a follow-up migration can do the same.
UPDATE role_permissions rp
   SET scope = 'team'
  FROM permissions p
  JOIN roles r        ON r.id = rp.role_id
 WHERE rp.permission_id = p.id
   AND p.module = 'customers'
   AND r.key   = 'sales_manager'
   AND rp.scope = 'global';

UPDATE role_permissions rp
   SET scope = 'owner'
  FROM permissions p
  JOIN roles r        ON r.id = rp.role_id
 WHERE rp.permission_id = p.id
   AND p.module = 'customers'
   AND r.key   = 'sales_representative'
   AND rp.scope = 'global';
