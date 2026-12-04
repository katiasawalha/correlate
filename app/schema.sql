-- Correlate. Copyright 2026 Katia Al-Sawalha. Licensed under the Apache License 2.0.
-- Correlate registry: schema for the hospital-hosted version (PostgreSQL or SQLite).
-- One row per signed-out case, plus its lab values and rule flags.
-- No names, file numbers, exact dates or report text are stored.

CREATE TABLE records (
  record_id        TEXT PRIMARY KEY,   -- salted hash of the case number; salt stays in the hospital key store
  rules_version    TEXT NOT NULL,      -- which version of the rule set checked this case
  signout_month    TEXT NOT NULL,      -- YYYY-MM only
  age_band         TEXT,               -- 10-year band, '90+' at the top
  sex              TEXT,
  site             TEXT NOT NULL,
  topography       TEXT,               -- ICD-O-3 topography, e.g. C17.0
  morphology       TEXT,               -- ICD-O-3 morphology for tumours, e.g. 8140/3
  morphology_label TEXT,
  findings         TEXT                -- coded findings from the report, '; ' separated (SNOMED CT mapping to follow)
);

CREATE TABLE lab_values (
  record_id           TEXT NOT NULL REFERENCES records(record_id),
  test                TEXT NOT NULL,   -- local test code
  test_name           TEXT,
  loinc               TEXT,            -- LOINC code where mapped
  value_num           REAL,
  value_text          TEXT,
  unit                TEXT,
  interp              TEXT,            -- H, L, N, POS, NEG
  days_before_signout INTEGER NOT NULL
);

CREATE TABLE flags (
  record_id TEXT NOT NULL REFERENCES records(record_id),
  rule      TEXT NOT NULL,             -- e.g. GI-1
  status    TEXT NOT NULL,             -- mismatch, missing, ok
  decision  TEXT NOT NULL,             -- accepted, dismissed, unreviewed, n/a
  reason    TEXT
);

CREATE INDEX lab_by_test   ON lab_values (loinc, test);
CREATE INDEX flag_by_rule  ON flags (rule, status);
CREATE INDEX rec_by_morph  ON records (morphology, site);
