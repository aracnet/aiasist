-- Drop redundant quotes.created_by_name; creator name is now derived
-- at read time via LEFT JOIN users ON quotes.created_by = users.id.
-- Applied 2026-04-23. Estimates table intentionally untouched.
ALTER TABLE quotes DROP COLUMN IF EXISTS created_by_name;
