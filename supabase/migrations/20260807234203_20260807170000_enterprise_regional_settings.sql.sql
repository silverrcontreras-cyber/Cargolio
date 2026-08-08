/*
# Enterprise Regional Settings

## Purpose
Seeds default regional settings for every existing tenant in `app_settings`.
No new tables are created — the existing `app_settings` table (per-tenant
key/value store with unique index on `tenant_id, key`) is reused.

## New app_settings keys (prefixed with `reg_` to avoid collision with
legacy keys like `time_zone`, `timezone`, `currency`, `date_format`):
- reg_country          → ISO country code (e.g. 'US')
- reg_currency         → ISO 4217 currency code (e.g. 'USD')
- reg_timezone         → IANA timezone (e.g. 'America/New_York')
- reg_language         → ISO 639-1 language code (e.g. 'en')
- reg_locale           → BCP 47 locale tag (e.g. 'en-US')
- reg_distance_unit    → 'miles' | 'km'
- reg_weight_unit      → 'lb' | 'kg'
- reg_temp_unit        → 'F' | 'C'
- reg_date_format      → 'MM/DD/YYYY' | 'DD/MM/YYYY' | 'YYYY-MM-DD'
- reg_time_format      → '12h' | '24h'
- reg_first_day_of_week → 'sunday' | 'monday'
- reg_paper_size       → 'letter' | 'legal' | 'a4'
- reg_currency_decimals → integer (default 2)
- reg_distance_decimals → integer (default 1)
- reg_weight_decimals   → integer (default 1)

## Approach
For each tenant that does NOT already have a `reg_country` key, insert all 15
regional keys with US defaults. Tenants that already have regional keys are
left untouched (idempotent). Legacy keys (`time_zone`, `timezone`, `currency`,
`date_format`) are NOT modified or deleted — the frontend reads `reg_*` keys
first and falls back to legacy keys only if no `reg_*` keys exist.

## Security
No RLS policy changes — `app_settings` already has tenant-scoped CRUD policies.
No new tables, no new columns, no schema changes.

## Hub Time Zones (future)
No changes to the `hubs` table in this migration. The architecture is prepared
in the frontend (regional settings context) so that hubs may optionally carry
their own timezone column in a future migration.
*/

-- Seed default regional settings for all existing tenants that don't have them yet.
-- Uses a DO block to iterate over tenants and insert per-tenant rows.

DO $$
DECLARE
  t RECORD;
  has_reg boolean;
BEGIN
  FOR t IN SELECT id FROM tenants WHERE lifecycle_status != 'deleted' LOOP
    -- Check if this tenant already has reg_country
    SELECT EXISTS(
      SELECT 1 FROM app_settings
      WHERE app_settings.tenant_id = t.id AND app_settings.key = 'reg_country'
    ) INTO has_reg;

    IF NOT has_reg THEN
      INSERT INTO app_settings (tenant_id, key, value, updated_at)
      VALUES
        (t.id, 'reg_country',           'US',                  now()),
        (t.id, 'reg_currency',           'USD',                 now()),
        (t.id, 'reg_timezone',           'America/New_York',   now()),
        (t.id, 'reg_language',           'en',                  now()),
        (t.id, 'reg_locale',             'en-US',               now()),
        (t.id, 'reg_distance_unit',      'miles',               now()),
        (t.id, 'reg_weight_unit',        'lb',                  now()),
        (t.id, 'reg_temp_unit',           'F',                  now()),
        (t.id, 'reg_date_format',        'MM/DD/YYYY',          now()),
        (t.id, 'reg_time_format',        '12h',                 now()),
        (t.id, 'reg_first_day_of_week',  'sunday',              now()),
        (t.id, 'reg_paper_size',         'letter',              now()),
        (t.id, 'reg_currency_decimals',  '2',                   now()),
        (t.id, 'reg_distance_decimals',  '1',                   now()),
        (t.id, 'reg_weight_decimals',    '1',                   now())
      ON CONFLICT (tenant_id, key) DO NOTHING;
    END IF;
  END LOOP;
END $$;
