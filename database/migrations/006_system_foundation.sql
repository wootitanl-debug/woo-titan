BEGIN;

CREATE SCHEMA IF NOT EXISTS system;

-- Woo Titan Migration 006: System Foundation
-- This migration defines storage structures only. Production scheduling,
-- backup execution, secret management, and worker orchestration are separate
-- application/infrastructure responsibilities.

CREATE TABLE IF NOT EXISTS system.system_settings (
    setting_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    setting_key TEXT NOT NULL UNIQUE,
    setting_value JSONB NOT NULL,
    value_type TEXT NOT NULL DEFAULT 'JSON'
        CHECK (value_type IN ('STRING', 'NUMBER', 'BOOLEAN', 'JSON')),
    description TEXT,
    is_sensitive BOOLEAN NOT NULL DEFAULT FALSE,
    is_editable BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by_account_id UUID,
    version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0)
);

CREATE TABLE IF NOT EXISTS system.website_settings (
    website_setting_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    setting_key TEXT NOT NULL UNIQUE,
    setting_value JSONB NOT NULL,
    description TEXT,
    is_public BOOLEAN NOT NULL DEFAULT FALSE,
    is_editable BOOLEAN NOT NULL DEFAULT TRUE,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by_account_id UUID,
    version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0)
);

CREATE TABLE IF NOT EXISTS system.maintenance_events (
    maintenance_event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_by_account_id UUID,
    title TEXT NOT NULL,
    message TEXT,
    maintenance_type TEXT NOT NULL DEFAULT 'SCHEDULED'
        CHECK (maintenance_type IN ('SCHEDULED', 'EMERGENCY', 'DATABASE', 'GAME', 'WEBSITE')),
    status TEXT NOT NULL DEFAULT 'SCHEDULED'
        CHECK (status IN ('SCHEDULED', 'ACTIVE', 'COMPLETED', 'CANCELLED')),
    starts_at TIMESTAMPTZ,
    ends_at TIMESTAMPTZ,
    activated_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    block_new_bets BOOLEAN NOT NULL DEFAULT FALSE,
    preserve_active_round BOOLEAN NOT NULL DEFAULT TRUE,
    player_message TEXT,
    internal_notes TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
    CHECK (ends_at IS NULL OR starts_at IS NULL OR ends_at > starts_at),
    CHECK (completed_at IS NULL OR activated_at IS NULL OR completed_at >= activated_at)
);

CREATE INDEX IF NOT EXISTS idx_maintenance_events_status_time
    ON system.maintenance_events (status, starts_at);

CREATE TABLE IF NOT EXISTS system.email_configurations (
    email_configuration_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider_key TEXT NOT NULL,
    configuration_name TEXT NOT NULL,
    sender_name TEXT,
    sender_email TEXT,
    admin_recipient_email TEXT,
    secret_reference TEXT,
    is_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    is_verified BOOLEAN NOT NULL DEFAULT FALSE,
    verified_at TIMESTAMPTZ,
    configured_by_account_id UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
    UNIQUE (provider_key, configuration_name)
);

CREATE TABLE IF NOT EXISTS system.email_events (
    email_event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    event_key TEXT NOT NULL,
    recipient_email TEXT NOT NULL,
    recipient_account_id UUID,
    subject TEXT NOT NULL,
    template_key TEXT,
    payload JSONB NOT NULL DEFAULT '{}'::JSONB,
    priority TEXT NOT NULL DEFAULT 'NORMAL'
        CHECK (priority IN ('LOW', 'NORMAL', 'HIGH', 'CRITICAL')),
    status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING', 'PROCESSING', 'SENT', 'FAILED', 'CANCELLED', 'SUPPRESSED')),
    idempotency_key TEXT NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    scheduled_at TIMESTAMPTZ,
    sent_at TIMESTAMPTZ,
    last_error_code TEXT,
    last_error_detail TEXT,
    attempt_count INTEGER NOT NULL DEFAULT 0 CHECK (attempt_count >= 0),
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB
);

CREATE INDEX IF NOT EXISTS idx_email_events_queue
    ON system.email_events (priority, scheduled_at, created_at)
    WHERE status IN ('PENDING', 'FAILED');
CREATE INDEX IF NOT EXISTS idx_email_events_recipient_time
    ON system.email_events (recipient_email, created_at DESC);

CREATE TABLE IF NOT EXISTS system.email_delivery_attempts (
    email_delivery_attempt_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email_event_id UUID NOT NULL REFERENCES system.email_events(email_event_id),
    attempted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    attempt_number INTEGER NOT NULL CHECK (attempt_number > 0),
    provider_key TEXT NOT NULL,
    provider_message_id TEXT,
    outcome TEXT NOT NULL CHECK (outcome IN ('SENT', 'FAILED', 'THROTTLED', 'BOUNCED')),
    error_code TEXT,
    error_detail TEXT,
    response_metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
    UNIQUE (email_event_id, attempt_number)
);

CREATE INDEX IF NOT EXISTS idx_email_delivery_attempts_event
    ON system.email_delivery_attempts (email_event_id, attempted_at DESC);

CREATE TABLE IF NOT EXISTS system.backup_records (
    backup_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    backup_type TEXT NOT NULL
        CHECK (backup_type IN ('FULL', 'INCREMENTAL', 'WAL', 'MANUAL', 'PRE_MAINTENANCE')),
    status TEXT NOT NULL DEFAULT 'REQUESTED'
        CHECK (status IN ('REQUESTED', 'RUNNING', 'COMPLETED', 'FAILED', 'VERIFICATION_PENDING', 'VERIFIED', 'EXPIRED')),
    requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    started_at TIMESTAMPTZ,
    completed_at TIMESTAMPTZ,
    requested_by_account_id UUID,
    storage_provider TEXT,
    storage_reference TEXT,
    encryption_key_reference TEXT,
    checksum_sha256 TEXT,
    size_bytes BIGINT CHECK (size_bytes IS NULL OR size_bytes >= 0),
    retention_until TIMESTAMPTZ,
    failure_code TEXT,
    failure_detail TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
    CHECK (completed_at IS NULL OR started_at IS NULL OR completed_at >= started_at)
);

CREATE INDEX IF NOT EXISTS idx_backup_records_status_time
    ON system.backup_records (status, requested_at DESC);

CREATE TABLE IF NOT EXISTS system.backup_verification_records (
    backup_verification_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    backup_id UUID NOT NULL REFERENCES system.backup_records(backup_id),
    verified_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    verification_type TEXT NOT NULL
        CHECK (verification_type IN ('CHECKSUM', 'RESTORE_TEST', 'INTEGRITY_SCAN')),
    outcome TEXT NOT NULL CHECK (outcome IN ('PASSED', 'FAILED', 'PARTIAL')),
    verified_by TEXT NOT NULL DEFAULT 'SYSTEM',
    details JSONB NOT NULL DEFAULT '{}'::JSONB
);

CREATE INDEX IF NOT EXISTS idx_backup_verification_backup_time
    ON system.backup_verification_records (backup_id, verified_at DESC);

CREATE TABLE IF NOT EXISTS system.scheduled_jobs (
    scheduled_job_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    job_key TEXT NOT NULL UNIQUE,
    display_name TEXT NOT NULL,
    job_type TEXT NOT NULL,
    schedule_expression TEXT,
    timezone_name TEXT NOT NULL DEFAULT 'UTC',
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    next_run_at TIMESTAMPTZ,
    last_started_at TIMESTAMPTZ,
    last_completed_at TIMESTAMPTZ,
    last_status TEXT CHECK (last_status IS NULL OR last_status IN ('SUCCESS', 'FAILED', 'SKIPPED', 'RUNNING')),
    consecutive_failures INTEGER NOT NULL DEFAULT 0 CHECK (consecutive_failures >= 0),
    configuration JSONB NOT NULL DEFAULT '{}'::JSONB,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_by_account_id UUID
);

CREATE INDEX IF NOT EXISTS idx_scheduled_jobs_due
    ON system.scheduled_jobs (next_run_at)
    WHERE is_enabled = TRUE;

CREATE TABLE IF NOT EXISTS system.system_health_events (
    system_health_event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    component_key TEXT NOT NULL,
    event_type TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'INFO'
        CHECK (severity IN ('INFO', 'WARNING', 'ERROR', 'CRITICAL')),
    status TEXT NOT NULL DEFAULT 'OPEN'
        CHECK (status IN ('OPEN', 'ACKNOWLEDGED', 'RESOLVED')),
    message TEXT NOT NULL,
    metric_name TEXT,
    metric_value NUMERIC,
    threshold_value NUMERIC,
    resolved_at TIMESTAMPTZ,
    resolution_notes TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
    CHECK (resolved_at IS NULL OR resolved_at >= occurred_at)
);

CREATE INDEX IF NOT EXISTS idx_system_health_open
    ON system.system_health_events (severity, occurred_at DESC)
    WHERE status <> 'RESOLVED';
CREATE INDEX IF NOT EXISTS idx_system_health_component_time
    ON system.system_health_events (component_key, occurred_at DESC);

CREATE TABLE IF NOT EXISTS system.worker_jobs (
    worker_job_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    queue_key TEXT NOT NULL,
    job_key TEXT NOT NULL,
    payload JSONB NOT NULL DEFAULT '{}'::JSONB,
    status TEXT NOT NULL DEFAULT 'QUEUED'
        CHECK (status IN ('QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED', 'RETRY_WAIT', 'CANCELLED', 'DEAD')),
    priority SMALLINT NOT NULL DEFAULT 100,
    attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts >= 0),
    max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts > 0),
    available_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    started_at TIMESTAMPTZ,
    finished_at TIMESTAMPTZ,
    locked_by TEXT,
    lock_expires_at TIMESTAMPTZ,
    idempotency_key TEXT UNIQUE,
    last_error_code TEXT,
    last_error_detail TEXT,
    result JSONB,
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
    CHECK (attempts <= max_attempts),
    CHECK (finished_at IS NULL OR started_at IS NULL OR finished_at >= started_at)
);

CREATE INDEX IF NOT EXISTS idx_worker_jobs_ready
    ON system.worker_jobs (queue_key, priority, available_at, created_at)
    WHERE status IN ('QUEUED', 'RETRY_WAIT');
CREATE INDEX IF NOT EXISTS idx_worker_jobs_expired_locks
    ON system.worker_jobs (lock_expires_at)
    WHERE status = 'RUNNING';

CREATE TABLE IF NOT EXISTS system.configuration_change_history (
    configuration_change_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    changed_by_account_id UUID,
    configuration_area TEXT NOT NULL
        CHECK (configuration_area IN ('SYSTEM', 'WEBSITE', 'EMAIL', 'MAINTENANCE', 'SCHEDULED_JOB')),
    setting_key TEXT NOT NULL,
    previous_value JSONB,
    new_value JSONB NOT NULL,
    reason TEXT NOT NULL,
    version BIGINT NOT NULL DEFAULT 1 CHECK (version > 0),
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB
);

CREATE INDEX IF NOT EXISTS idx_configuration_change_area_time
    ON system.configuration_change_history (configuration_area, changed_at DESC);
CREATE INDEX IF NOT EXISTS idx_configuration_change_key_time
    ON system.configuration_change_history (setting_key, changed_at DESC);

-- Store references to secrets in a secret manager/deployment environment only.
-- Never store raw API keys, database passwords, or encryption keys in these tables.
COMMENT ON COLUMN system.email_configurations.secret_reference IS
'Reference/name of a protected deployment secret; never store the raw provider API key here.';
COMMENT ON TABLE system.backup_records IS
'Backup metadata only. Actual encrypted backups must live in independent durable storage.';
COMMENT ON TABLE system.worker_jobs IS
'Durable job queue records. Workers must claim jobs atomically and use idempotent handlers.';
COMMENT ON TABLE system.configuration_change_history IS
'Append-oriented record of system and website configuration changes.';

COMMIT;
