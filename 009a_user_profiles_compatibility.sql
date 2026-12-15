-- 009a_user_profiles_compatibility.sql
-- Compatibility migration for the existing user_profiles table created in 001_users.sql.
-- Canonical user key: BIGINT. This migration preserves the original profile row id,
-- user_id, JSONB interests, privacy flags, and existing data.
-- Run after 001_users.sql and before application code relies on phase-4 profile fields.

BEGIN;

ALTER TABLE user_profiles
    ADD COLUMN IF NOT EXISTS avatar_file_id BIGINT,
    ADD COLUMN IF NOT EXISTS biography VARCHAR(500),
    ADD COLUMN IF NOT EXISTS profile_slug VARCHAR(80),
    ADD COLUMN IF NOT EXISTS is_hidden BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS show_avatar BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS show_biography BOOLEAN NOT NULL DEFAULT TRUE,
    ADD COLUMN IF NOT EXISTS show_interests BOOLEAN NOT NULL DEFAULT TRUE;

-- Keep the phase-1 JSONB interests column unchanged to avoid destructive type conversion.
-- Link avatar files to the BIGINT primary key in uploaded_files (phase 2).
DO $$
BEGIN
    IF to_regclass('public.uploaded_files') IS NOT NULL
       AND NOT EXISTS (
           SELECT 1 FROM pg_constraint
           WHERE conname = 'fk_user_profiles_avatar_file'
             AND conrelid = 'public.user_profiles'::regclass
       ) THEN
        ALTER TABLE user_profiles
            ADD CONSTRAINT fk_user_profiles_avatar_file
            FOREIGN KEY (avatar_file_id) REFERENCES uploaded_files(id) ON DELETE SET NULL;
    END IF;
END $$;

-- Add a unique slug index safely for existing installations.
CREATE UNIQUE INDEX IF NOT EXISTS uq_user_profiles_profile_slug
    ON user_profiles(profile_slug)
    WHERE profile_slug IS NOT NULL;

-- Preserve both legacy and phase-4 privacy controls while making their intent consistent.
-- These updates only tighten visibility when the legacy profile was already hidden.
UPDATE user_profiles
SET is_hidden = TRUE
WHERE profile_visible = FALSE AND is_hidden = FALSE;

UPDATE user_profiles
SET show_biography = FALSE
WHERE is_private = TRUE AND show_biography = TRUE;

UPDATE user_profiles
SET show_interests = FALSE
WHERE is_private = TRUE AND show_interests = TRUE;

COMMIT;
