BEGIN;

CREATE SCHEMA IF NOT EXISTS security;

-- Woo Titan Migration 005: Security Foundation
-- Security events and audit records are append-oriented. Application roles must
-- not receive UPDATE/DELETE privileges on these tables in production.

CREATE TABLE IF NOT EXISTS security.audit_logs (
    audit_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    actor_account_id UUID,
    actor_type TEXT NOT NULL CHECK (
        actor_type IN ('PLAYER', 'AGENT', 'EMPLOYEE', 'MAIN_ADMIN', 'SYSTEM', 'DEMO')
    ),
    action_key TEXT NOT NULL,
    target_type TEXT,
    target_id UUID,
    outcome TEXT NOT NULL DEFAULT 'SUCCESS'
        CHECK (outcome IN ('SUCCESS', 'FAILURE', 'BLOCKED')),
    reason TEXT,
    before_state JSONB,
    after_state JSONB,
    request_id UUID,
    correlation_id UUID,
    source_ip INET,
    user_agent TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB
);

CREATE INDEX IF NOT EXISTS idx_audit_logs_occurred_at
    ON security.audit_logs (occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_actor_time
    ON security.audit_logs (actor_account_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_target
    ON security.audit_logs (target_type, target_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_logs_action_time
    ON security.audit_logs (action_key, occurred_at DESC);

CREATE TABLE IF NOT EXISTS security.security_events (
    security_event_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    account_id UUID,
    event_type TEXT NOT NULL,
    severity TEXT NOT NULL DEFAULT 'INFO'
        CHECK (severity IN ('INFO', 'LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
    status TEXT NOT NULL DEFAULT 'OPEN'
        CHECK (status IN ('OPEN', 'ACKNOWLEDGED', 'INVESTIGATING', 'RESOLVED', 'FALSE_POSITIVE')),
    description TEXT NOT NULL,
    source_ip INET,
    user_agent TEXT,
    related_session_id UUID,
    related_request_id UUID,
    resolved_at TIMESTAMPTZ,
    resolved_by UUID,
    resolution_notes TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
    CHECK (
        (status IN ('RESOLVED', 'FALSE_POSITIVE') AND resolved_at IS NOT NULL)
        OR status NOT IN ('RESOLVED', 'FALSE_POSITIVE')
    )
);

CREATE INDEX IF NOT EXISTS idx_security_events_open_severity
    ON security.security_events (severity, occurred_at DESC)
    WHERE status IN ('OPEN', 'ACKNOWLEDGED', 'INVESTIGATING');
CREATE INDEX IF NOT EXISTS idx_security_events_account_time
    ON security.security_events (account_id, occurred_at DESC);

CREATE TABLE IF NOT EXISTS security.admin_login_history (
    admin_login_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    admin_account_id UUID NOT NULL,
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    outcome TEXT NOT NULL CHECK (outcome IN ('SUCCESS', 'FAILURE', 'LOCKED', 'CHALLENGE_FAILED')),
    source_ip INET,
    user_agent TEXT,
    device_label TEXT,
    failure_reason TEXT,
    session_id UUID,
    risk_score SMALLINT NOT NULL DEFAULT 0 CHECK (risk_score BETWEEN 0 AND 100),
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB
);

CREATE INDEX IF NOT EXISTS idx_admin_login_history_account_time
    ON security.admin_login_history (admin_account_id, occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_admin_login_history_failures
    ON security.admin_login_history (occurred_at DESC)
    WHERE outcome <> 'SUCCESS';

CREATE TABLE IF NOT EXISTS security.permission_change_history (
    permission_change_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    changed_by_account_id UUID NOT NULL,
    target_account_id UUID NOT NULL,
    permission_key TEXT NOT NULL,
    previous_value JSONB,
    new_value JSONB NOT NULL,
    reason TEXT NOT NULL,
    request_id UUID,
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB
);

CREATE INDEX IF NOT EXISTS idx_permission_change_target_time
    ON security.permission_change_history (target_account_id, changed_at DESC);
CREATE INDEX IF NOT EXISTS idx_permission_change_actor_time
    ON security.permission_change_history (changed_by_account_id, changed_at DESC);

CREATE TABLE IF NOT EXISTS security.account_block_history (
    account_block_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id UUID NOT NULL,
    changed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    changed_by_account_id UUID,
    action TEXT NOT NULL CHECK (action IN ('SUSPEND', 'PERMANENT_BLOCK', 'UNBLOCK', 'REINSTATE')),
    previous_status TEXT,
    new_status TEXT NOT NULL,
    reason TEXT NOT NULL,
    expires_at TIMESTAMPTZ,
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB
);

CREATE INDEX IF NOT EXISTS idx_account_block_history_account_time
    ON security.account_block_history (account_id, changed_at DESC);

CREATE TABLE IF NOT EXISTS security.database_access_logs (
    database_access_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    occurred_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    db_principal TEXT NOT NULL,
    application_component TEXT,
    action_key TEXT NOT NULL,
    schema_name TEXT,
    object_name TEXT,
    outcome TEXT NOT NULL CHECK (outcome IN ('SUCCESS', 'FAILURE', 'DENIED')),
    source_ip INET,
    connection_id TEXT,
    query_fingerprint TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB
);

CREATE INDEX IF NOT EXISTS idx_database_access_logs_time
    ON security.database_access_logs (occurred_at DESC);
CREATE INDEX IF NOT EXISTS idx_database_access_logs_principal_time
    ON security.database_access_logs (db_principal, occurred_at DESC);

CREATE TABLE IF NOT EXISTS security.data_export_logs (
    data_export_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    requested_by_account_id UUID NOT NULL,
    export_type TEXT NOT NULL,
    scope_description TEXT NOT NULL,
    filters JSONB NOT NULL DEFAULT '{}'::JSONB,
    status TEXT NOT NULL DEFAULT 'REQUESTED'
        CHECK (status IN ('REQUESTED', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELLED', 'EXPIRED')),
    file_reference TEXT,
    row_count BIGINT CHECK (row_count IS NULL OR row_count >= 0),
    completed_at TIMESTAMPTZ,
    expires_at TIMESTAMPTZ,
    failure_code TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
    CHECK (completed_at IS NULL OR completed_at >= requested_at)
);

CREATE INDEX IF NOT EXISTS idx_data_export_logs_actor_time
    ON security.data_export_logs (requested_by_account_id, requested_at DESC);
CREATE INDEX IF NOT EXISTS idx_data_export_logs_status_time
    ON security.data_export_logs (status, requested_at DESC);

CREATE TABLE IF NOT EXISTS security.security_alerts (
    security_alert_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    security_event_id UUID REFERENCES security.security_events(security_event_id),
    alert_type TEXT NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
    recipient_type TEXT NOT NULL DEFAULT 'MAIN_ADMIN'
        CHECK (recipient_type IN ('MAIN_ADMIN', 'EMPLOYEE', 'SYSTEM')),
    recipient_account_id UUID,
    delivery_channel TEXT NOT NULL DEFAULT 'IN_APP'
        CHECK (delivery_channel IN ('IN_APP', 'EMAIL', 'PUSH')),
    delivery_status TEXT NOT NULL DEFAULT 'PENDING'
        CHECK (delivery_status IN ('PENDING', 'SENT', 'FAILED', 'ACKNOWLEDGED', 'SUPPRESSED')),
    title TEXT NOT NULL,
    message TEXT NOT NULL,
    sent_at TIMESTAMPTZ,
    acknowledged_at TIMESTAMPTZ,
    acknowledged_by UUID,
    failure_detail TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB
);

CREATE INDEX IF NOT EXISTS idx_security_alerts_pending
    ON security.security_alerts (severity, created_at DESC)
    WHERE delivery_status IN ('PENDING', 'FAILED');
CREATE INDEX IF NOT EXISTS idx_security_alerts_recipient_time
    ON security.security_alerts (recipient_account_id, created_at DESC);

-- A security incident can aggregate multiple events without duplicating evidence.
CREATE TABLE IF NOT EXISTS security.security_incidents (
    incident_id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    incident_number BIGINT GENERATED ALWAYS AS IDENTITY UNIQUE,
    opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    opened_by_account_id UUID,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    severity TEXT NOT NULL CHECK (severity IN ('LOW', 'MEDIUM', 'HIGH', 'CRITICAL')),
    status TEXT NOT NULL DEFAULT 'OPEN'
        CHECK (status IN ('OPEN', 'INVESTIGATING', 'CONTAINED', 'RESOLVED', 'CLOSED')),
    assigned_to_account_id UUID,
    contained_at TIMESTAMPTZ,
    resolved_at TIMESTAMPTZ,
    resolution_summary TEXT,
    metadata JSONB NOT NULL DEFAULT '{}'::JSONB,
    CHECK (resolved_at IS NULL OR resolved_at >= opened_at)
);

CREATE TABLE IF NOT EXISTS security.incident_events (
    incident_id UUID NOT NULL REFERENCES security.security_incidents(incident_id),
    security_event_id UUID NOT NULL REFERENCES security.security_events(security_event_id),
    linked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    linked_by_account_id UUID,
    PRIMARY KEY (incident_id, security_event_id)
);

CREATE INDEX IF NOT EXISTS idx_security_incidents_status_severity
    ON security.security_incidents (status, severity, opened_at DESC);

-- Immutable-by-policy audit trail: the application DB role should be granted
-- SELECT/INSERT only. A separate controlled maintenance role may archive data
-- according to the approved retention policy.
COMMENT ON TABLE security.audit_logs IS
'Append-only audit evidence. Production application roles should not UPDATE or DELETE rows.';
COMMENT ON TABLE security.security_events IS
'Security detections and investigations. Resolution is recorded, not erased.';
COMMENT ON TABLE security.database_access_logs IS
'Application-level database access evidence; infrastructure-native DB logging is also required.';
COMMENT ON TABLE security.data_export_logs IS
'Tracks sensitive data exports; file_reference must never contain a public unauthenticated URL.';

COMMIT;
