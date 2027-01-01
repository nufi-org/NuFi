-- NuFi dish pipeline v2.2 compact normalized SQLite schema.
-- Missing != Zero: nutrient values are stored sparsely, with a presence bitmask.
-- Absence in the bitmask means "unknown", never zero.

PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS locales (
  locale_id INTEGER PRIMARY KEY,
  locale_code TEXT NOT NULL UNIQUE,
  is_required INTEGER NOT NULL DEFAULT 0 CHECK (is_required IN (0, 1))
);

CREATE TABLE IF NOT EXISTS usda_foods (
  fdc_id INTEGER PRIMARY KEY,
  dataset TEXT NOT NULL CHECK (dataset IN ('Foundation', 'SR Legacy', 'FNDDS')),
  canonical_key TEXT NOT NULL UNIQUE,
  description_en TEXT NOT NULL,
  description_ar TEXT,
  food_category_id INTEGER,
  -- uint8 flags: bit0 has_nutrients, bit1 has_portion, bit2 verified_local,
  -- bit3 has_missing_nutrients, bit4 fndds, bit5 foundation, bit6 sr_legacy
  flags INTEGER NOT NULL DEFAULT 0 CHECK (flags BETWEEN 0 AND 255),
  nutrient_slots INTEGER NOT NULL DEFAULT 0,
  nutrient_present_bitmask BLOB NOT NULL DEFAULT X'',
  nutrients_sparse BLOB NOT NULL DEFAULT X'',
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_usda_foods_dataset ON usda_foods (dataset);

CREATE TABLE IF NOT EXISTS components (
  component_int_id INTEGER PRIMARY KEY AUTOINCREMENT,
  canonical_key TEXT NOT NULL UNIQUE,
  default_role TEXT NOT NULL DEFAULT 'main'
    CHECK (default_role IN ('main', 'seasoning_or_fat')),
  default_cooking_method_tag TEXT,
  default_rf_food_group TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS translations (
  translation_id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_type TEXT NOT NULL
    CHECK (entity_type IN ('dish', 'component', 'serving_unit', 'catalog')),
  entity_key TEXT NOT NULL,
  locale_id INTEGER NOT NULL REFERENCES locales (locale_id),
  field TEXT NOT NULL
    CHECK (field IN ('canonical_name', 'alias', 'name', 'label', 'cooking_notes', 'gap_reason')),
  value TEXT NOT NULL,
  translation_status TEXT NOT NULL DEFAULT 'verified'
    CHECK (translation_status IN ('verified', 'machine_draft', 'needs_review')),
  is_primary INTEGER NOT NULL DEFAULT 0 CHECK (is_primary IN (0, 1)),
  UNIQUE (entity_type, entity_key, locale_id, field, value)
);

CREATE INDEX IF NOT EXISTS idx_translations_lookup
  ON translations (entity_type, entity_key, locale_id);

CREATE TABLE IF NOT EXISTS dishes (
  dish_id INTEGER PRIMARY KEY AUTOINCREMENT,
  canonical_key TEXT NOT NULL UNIQUE,
  slug TEXT NOT NULL,
  dish_family_key TEXT,
  variant_of TEXT,
  dish_type TEXT NOT NULL CHECK (dish_type IN ('composite', 'single')),
  record_kind TEXT NOT NULL DEFAULT 'full' CHECK (record_kind IN ('catalog', 'full')),
  regions_json TEXT NOT NULL DEFAULT '[]',
  boiling_water_excluded INTEGER NOT NULL DEFAULT 1
    CHECK (boiling_water_excluded IN (0, 1)),
  required_locales_json TEXT NOT NULL DEFAULT '["en","ar"]',
  optional_locales_json TEXT NOT NULL DEFAULT '[]',
  raw_or_input_batch_grams REAL,
  cooked_batch_grams REAL,
  liquid_phase_grams REAL,
  default_serving_grams REAL,
  dominant_yield_type TEXT,
  serving_units_json TEXT NOT NULL DEFAULT '[]',
  decomposed_sub_recipes_json TEXT NOT NULL DEFAULT '[]',
  schema_version TEXT NOT NULL DEFAULT '2.2',
  trust_tier TEXT CHECK (trust_tier IN ('dual_source_verified', 'single_source_verified', 'unverified')),
  -- uint8 flags: bit0 has_components, bit1 has_batch, bit2 required_locales_complete,
  -- bit3 awaiting_user_input, bit4 quarantine_review, bit5 catalog_only,
  -- bit6 verified_sources
  flags INTEGER NOT NULL DEFAULT 0 CHECK (flags BETWEEN 0 AND 255),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS dish_components (
  dish_component_id INTEGER PRIMARY KEY AUTOINCREMENT,
  dish_id INTEGER NOT NULL REFERENCES dishes (dish_id) ON DELETE CASCADE,
  component_id INTEGER NOT NULL REFERENCES components (component_int_id),
  component_slug TEXT NOT NULL,
  canonical_key TEXT NOT NULL,
  position INTEGER NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('main', 'seasoning_or_fat')),
  lock_by_default INTEGER NOT NULL DEFAULT 0 CHECK (lock_by_default IN (0, 1)),
  share_pct REAL NOT NULL CHECK (share_pct >= 0 AND share_pct <= 100),
  batch_grams REAL,
  -- Sparse overrides: only non-default values are stored.
  overrides_json TEXT NOT NULL DEFAULT '{}',
  -- uint8 flags: bit0 absorbed frying oil, bit1 fat_drain_applied,
  -- bit2 local_check_passed, bit3 refuse excluded, bit4 gap_flag present
  flags INTEGER NOT NULL DEFAULT 0 CHECK (flags BETWEEN 0 AND 255),
  UNIQUE (dish_id, canonical_key)
);

CREATE INDEX IF NOT EXISTS idx_dish_components_dish ON dish_components (dish_id);

CREATE TABLE IF NOT EXISTS ingestion_audit (
  audit_id INTEGER PRIMARY KEY AUTOINCREMENT,
  dish_id INTEGER REFERENCES dishes (dish_id),
  canonical_key TEXT,
  schema_version TEXT NOT NULL,
  mode TEXT NOT NULL,
  envelope_hash TEXT NOT NULL,
  status TEXT NOT NULL
    CHECK (status IN ('ready_for_ingest', 'quarantine_review', 'awaiting_user_input')),
  blocking_question TEXT,
  run_meta_json TEXT NOT NULL DEFAULT '{}',
  sources_json TEXT NOT NULL DEFAULT '[]',
  resource_usage_json TEXT NOT NULL DEFAULT '{}',
  validation_json TEXT NOT NULL DEFAULT '{}',
  migration_meta_json TEXT,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (envelope_hash, status)
);

CREATE INDEX IF NOT EXISTS idx_ingestion_audit_key ON ingestion_audit (canonical_key);

CREATE TABLE IF NOT EXISTS review_queue (
  review_id INTEGER PRIMARY KEY AUTOINCREMENT,
  queue_key TEXT NOT NULL UNIQUE,
  dish_id INTEGER REFERENCES dishes (dish_id),
  canonical_key TEXT,
  reason_code TEXT NOT NULL
    CHECK (reason_code IN ('awaiting_user_input', 'quarantine_review')),
  question TEXT,
  review_reasons_json TEXT NOT NULL DEFAULT '[]',
  payload_json TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'resolved', 'discarded')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  resolved_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_review_queue_status ON review_queue (status, reason_code);

CREATE TABLE IF NOT EXISTS dish_badge_dictionary (
  badge_code TEXT PRIMARY KEY
    CHECK (badge_code IN ('unverified_source', 'unconfirmed_single_source', 'under_review')),
  reason_code TEXT NOT NULL UNIQUE,
  label_i18n_key TEXT NOT NULL,
  reason_i18n_key TEXT NOT NULL,
  label_en TEXT NOT NULL,
  label_ar TEXT NOT NULL,
  reason_en TEXT NOT NULL,
  reason_ar TEXT NOT NULL,
  UNIQUE (badge_code, reason_code)
);

CREATE TABLE IF NOT EXISTS dish_badges (
  dish_id INTEGER PRIMARY KEY REFERENCES dishes (dish_id) ON DELETE CASCADE,
  badge_code TEXT NOT NULL,
  reason_code TEXT NOT NULL,
  FOREIGN KEY (badge_code, reason_code)
    REFERENCES dish_badge_dictionary (badge_code, reason_code)
);
