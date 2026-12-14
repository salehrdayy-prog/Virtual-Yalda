-- Virtual Yalda Database
-- Migration: 004_files.sql
-- Requires: 001_users.sql
-- File bytes are stored in external object storage, never in PostgreSQL.

BEGIN;

CREATE TABLE IF NOT EXISTS uploaded_files (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    public_id UUID NOT NULL DEFAULT gen_random_uuid(),
    owner_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    original_name VARCHAR(255) NOT NULL,
    storage_provider VARCHAR(40) NOT NULL,
    storage_key TEXT NOT NULL,
    mime_type VARCHAR(150) NOT NULL,
    file_size BIGINT NOT NULL,
    file_hash VARCHAR(128),
    scan_status VARCHAR(20) NOT NULL DEFAULT 'pending',
    file_status VARCHAR(20) NOT NULL DEFAULT 'active',
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    deleted_at TIMESTAMPTZ,

    CONSTRAINT uploaded_files_public_id_unique UNIQUE (public_id),
    CONSTRAINT uploaded_files_storage_unique UNIQUE (storage_provider, storage_key),
    CONSTRAINT uploaded_files_size_nonnegative CHECK (file_size >= 0),
    CONSTRAINT uploaded_files_scan_status_valid CHECK (
        scan_status IN ('pending', 'clean', 'suspicious', 'rejected', 'failed')
    ),
    CONSTRAINT uploaded_files_file_status_valid CHECK (
        file_status IN ('active', 'quarantined', 'deleted', 'archived')
    ),
    CONSTRAINT uploaded_files_delete_consistency CHECK (
        (file_status = 'deleted' AND deleted_at IS NOT NULL)
        OR (file_status <> 'deleted')
    )
);

CREATE INDEX IF NOT EXISTS uploaded_files_owner_created_idx
    ON uploaded_files (owner_user_id, created_at DESC);

CREATE INDEX IF NOT EXISTS uploaded_files_scan_status_idx
    ON uploaded_files (scan_status, created_at);

CREATE INDEX IF NOT EXISTS uploaded_files_status_idx
    ON uploaded_files (file_status, created_at DESC);

CREATE TABLE IF NOT EXISTS file_status_history (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    file_id BIGINT NOT NULL REFERENCES uploaded_files(id) ON DELETE RESTRICT,
    previous_status VARCHAR(20),
    new_status VARCHAR(20) NOT NULL,
    changed_by_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT file_history_new_status_valid CHECK (
        new_status IN ('active', 'quarantined', 'deleted', 'archived')
    ),
    CONSTRAINT file_history_previous_status_valid CHECK (
        previous_status IS NULL OR previous_status IN
        ('active', 'quarantined', 'deleted', 'archived')
    )
);

CREATE TABLE IF NOT EXISTS file_access_logs (
    id BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    file_id BIGINT NOT NULL REFERENCES uploaded_files(id) ON DELETE RESTRICT,
    actor_user_id BIGINT REFERENCES users(id) ON DELETE SET NULL,
    action VARCHAR(30) NOT NULL,
    ip_address INET,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT file_access_action_valid CHECK (
        action IN ('upload', 'view', 'download', 'scan', 'quarantine', 'restore', 'delete')
    )
);

CREATE INDEX IF NOT EXISTS file_access_logs_file_time_idx
    ON file_access_logs (file_id, created_at DESC);

DROP TRIGGER IF EXISTS uploaded_files_set_updated_at ON uploaded_files;
CREATE TRIGGER uploaded_files_set_updated_at
BEFORE UPDATE ON uploaded_files
FOR EACH ROW EXECUTE FUNCTION set_updated_at();

COMMIT;
