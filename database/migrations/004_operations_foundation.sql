-- Woo Titan Operations Foundation (development migration 004)
-- Support, employee workflow, Agent operations, communications and notifications.
-- Development schema only: authorization, routing workers, retention, attachment storage,
-- moderation, delivery and audit integration must be implemented and tested in the backend.
BEGIN;

CREATE SCHEMA IF NOT EXISTS operations;

-- Shared categories and service targets
CREATE TABLE operations.support_categories (
    id smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    category_code text NOT NULL UNIQUE,
    display_name text NOT NULL,
    is_enabled boolean NOT NULL DEFAULT true
);

INSERT INTO operations.support_categories (category_code, display_name) VALUES
('ACCOUNT','Account'),
('DEPOSIT_WITHDRAWAL','Deposit / Withdrawal'),
('BANK_DETAILS','Bank Details'),
('BONUS','Bonus'),
('TECHNICAL','Technical / Bug'),
('GENERAL','General'),
('SUGGESTION','Suggestion'),
('COMPLAINT','Complaint');

CREATE TABLE operations.support_response_targets (
    id smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    priority text NOT NULL UNIQUE CHECK (priority IN ('LOW','NORMAL','HIGH','URGENT')),
    target_minutes integer NOT NULL CHECK (target_minutes > 0),
    is_enabled boolean NOT NULL DEFAULT true,
    updated_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO operations.support_response_targets (priority, target_minutes) VALUES
('URGENT',15),('HIGH',60),('NORMAL',360),('LOW',1440);

CREATE TABLE operations.support_tickets (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_number text NOT NULL UNIQUE,
    player_account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    category_id smallint NOT NULL REFERENCES operations.support_categories(id) ON DELETE RESTRICT,
    subject text NOT NULL,
    priority text NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('LOW','NORMAL','HIGH','URGENT')),
    status text NOT NULL DEFAULT 'NEW'
        CHECK (status IN ('NEW','IN_PROGRESS','WAITING_FOR_PLAYER','RESOLVED','REOPENED','CLOSED')),
    assigned_employee_account_id uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    related_ticket_id uuid REFERENCES operations.support_tickets(id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    resolved_at timestamptz,
    closed_at timestamptz
);

CREATE INDEX support_tickets_player_time_idx
ON operations.support_tickets(player_account_id, created_at DESC);
CREATE INDEX support_tickets_status_priority_idx
ON operations.support_tickets(status, priority, created_at);
CREATE INDEX support_tickets_assignee_idx
ON operations.support_tickets(assigned_employee_account_id, status);

CREATE TABLE operations.support_messages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id uuid NOT NULL REFERENCES operations.support_tickets(id) ON DELETE RESTRICT,
    sender_account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    sender_type text NOT NULL CHECK (sender_type IN ('PLAYER','EMPLOYEE','ADMIN','SYSTEM')),
    message_text text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    edited_at timestamptz,
    CHECK (length(trim(message_text)) > 0)
);

CREATE INDEX support_messages_ticket_time_idx
ON operations.support_messages(ticket_id, created_at);

CREATE TABLE operations.support_assignments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id uuid NOT NULL REFERENCES operations.support_tickets(id) ON DELETE RESTRICT,
    employee_account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    assigned_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    assignment_reason text,
    assigned_at timestamptz NOT NULL DEFAULT now(),
    unassigned_at timestamptz
);

CREATE UNIQUE INDEX one_active_support_assignment
ON operations.support_assignments(ticket_id)
WHERE unassigned_at IS NULL;

CREATE TABLE operations.support_status_history (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id uuid NOT NULL REFERENCES operations.support_tickets(id) ON DELETE RESTRICT,
    old_status text,
    new_status text NOT NULL,
    changed_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    reason text,
    changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE operations.support_priority_history (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id uuid NOT NULL REFERENCES operations.support_tickets(id) ON DELETE RESTRICT,
    old_priority text,
    new_priority text NOT NULL CHECK (new_priority IN ('LOW','NORMAL','HIGH','URGENT')),
    changed_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    reason text NOT NULL,
    changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE operations.support_internal_notes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id uuid NOT NULL REFERENCES operations.support_tickets(id) ON DELETE RESTRICT,
    author_account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    note_text text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (length(trim(note_text)) > 0)
);

CREATE TABLE operations.support_attachment_requests (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id uuid NOT NULL REFERENCES operations.support_tickets(id) ON DELETE RESTRICT,
    requested_from_player_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    requested_by uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    request_message text NOT NULL,
    status text NOT NULL DEFAULT 'PENDING' CHECK (status IN ('PENDING','UPLOADED','CANCELLED','EXPIRED')),
    requested_at timestamptz NOT NULL DEFAULT now(),
    expires_at timestamptz,
    completed_at timestamptz
);

CREATE TABLE operations.support_attachments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id uuid NOT NULL REFERENCES operations.support_tickets(id) ON DELETE RESTRICT,
    attachment_request_id uuid NOT NULL REFERENCES operations.support_attachment_requests(id) ON DELETE RESTRICT,
    uploaded_by uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    storage_object_key text NOT NULL UNIQUE,
    original_filename text NOT NULL,
    mime_type text NOT NULL,
    file_size_bytes bigint NOT NULL CHECK (file_size_bytes > 0),
    uploaded_at timestamptz NOT NULL DEFAULT now(),
    scan_status text NOT NULL DEFAULT 'PENDING' CHECK (scan_status IN ('PENDING','CLEAN','REJECTED'))
);

-- Employee organization, tasks and internal communications
CREATE TABLE operations.departments (
    id smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    department_code text NOT NULL UNIQUE CHECK (
        department_code IN ('ACCOUNTS','MAINTENANCE','PROMOTIONS','CUSTOMER_SUPPORT','AGENT_MANAGEMENT')
    ),
    display_name text NOT NULL,
    is_enabled boolean NOT NULL DEFAULT true
);

INSERT INTO operations.departments (department_code, display_name) VALUES
('ACCOUNTS','Accounts'),
('MAINTENANCE','Maintenance'),
('PROMOTIONS','Promotions'),
('CUSTOMER_SUPPORT','Customer Support'),
('AGENT_MANAGEMENT','Agent Management');

CREATE TABLE operations.employee_department_memberships (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    department_id smallint NOT NULL REFERENCES operations.departments(id) ON DELETE RESTRICT,
    is_primary boolean NOT NULL DEFAULT false,
    assigned_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    assigned_at timestamptz NOT NULL DEFAULT now(),
    ended_at timestamptz
);

CREATE UNIQUE INDEX one_active_employee_department_membership
ON operations.employee_department_memberships(employee_account_id, department_id)
WHERE ended_at IS NULL;

CREATE UNIQUE INDEX one_primary_active_employee_department
ON operations.employee_department_memberships(employee_account_id)
WHERE is_primary AND ended_at IS NULL;

CREATE TABLE operations.employee_tasks (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    task_number text NOT NULL UNIQUE,
    department_id smallint REFERENCES operations.departments(id) ON DELETE RESTRICT,
    task_type text NOT NULL,
    title text NOT NULL,
    description text,
    related_account_id uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    related_ticket_id uuid REFERENCES operations.support_tickets(id) ON DELETE RESTRICT,
    priority text NOT NULL DEFAULT 'NORMAL' CHECK (priority IN ('LOW','NORMAL','HIGH','URGENT')),
    status text NOT NULL DEFAULT 'NEW'
        CHECK (status IN ('NEW','IN_PROGRESS','RESOLVED','ESCALATED','CANCELLED')),
    due_at timestamptz,
    created_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    completed_at timestamptz
);

CREATE INDEX employee_tasks_department_status_idx
ON operations.employee_tasks(department_id, status, priority, created_at);

CREATE TABLE operations.task_assignments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    task_id uuid NOT NULL REFERENCES operations.employee_tasks(id) ON DELETE RESTRICT,
    employee_account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    assigned_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    assigned_at timestamptz NOT NULL DEFAULT now(),
    unassigned_at timestamptz
);

CREATE UNIQUE INDEX one_active_task_assignment
ON operations.task_assignments(task_id)
WHERE unassigned_at IS NULL;

CREATE TABLE operations.employee_availability (
    employee_account_id uuid PRIMARY KEY REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    availability_status text NOT NULL DEFAULT 'AVAILABLE'
        CHECK (availability_status IN ('AVAILABLE','BUSY','UNAVAILABLE')),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE operations.employee_attendance (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    employee_account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    session_started_at timestamptz NOT NULL DEFAULT now(),
    session_ended_at timestamptz,
    source_ip inet,
    user_agent text,
    CHECK (session_ended_at IS NULL OR session_ended_at >= session_started_at)
);

CREATE INDEX employee_attendance_account_time_idx
ON operations.employee_attendance(employee_account_id, session_started_at DESC);

CREATE TABLE operations.employee_internal_messages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    sender_account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    recipient_account_id uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    department_id smallint REFERENCES operations.departments(id) ON DELETE RESTRICT,
    message_text text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK ((recipient_account_id IS NOT NULL AND department_id IS NULL)
        OR (recipient_account_id IS NULL AND department_id IS NOT NULL)),
    CHECK (length(trim(message_text)) > 0)
);

CREATE TABLE operations.employee_announcements (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    title text NOT NULL,
    body text NOT NULL,
    created_by uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    department_id smallint REFERENCES operations.departments(id) ON DELETE RESTRICT,
    published_at timestamptz,
    expires_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (expires_at IS NULL OR published_at IS NULL OR expires_at > published_at)
);

-- Agent applications, eligibility evidence, ranks, community and direct-player chat
CREATE TABLE operations.agent_applications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    applicant_account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    application_source text NOT NULL CHECK (application_source IN ('PLAYER_APPLICATION','EMPLOYEE_INVITATION')),
    status text NOT NULL DEFAULT 'PENDING'
        CHECK (status IN ('PENDING','UNDER_REVIEW','APPROVED','REJECTED','ACTIVATED')),
    invited_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    reviewed_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    review_reason text,
    created_at timestamptz NOT NULL DEFAULT now(),
    reviewed_at timestamptz,
    activated_at timestamptz
);

CREATE UNIQUE INDEX one_open_agent_application_per_account
ON operations.agent_applications(applicant_account_id)
WHERE status IN ('PENDING','UNDER_REVIEW','APPROVED');

CREATE TABLE operations.agent_eligibility_records (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    applicant_account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    eligibility_rule_version text NOT NULL,
    required_direct_referrals integer NOT NULL CHECK (required_direct_referrals >= 0),
    qualifying_direct_referrals integer NOT NULL CHECK (qualifying_direct_referrals >= 0),
    required_applicant_deposits integer NOT NULL CHECK (required_applicant_deposits >= 0),
    qualifying_applicant_deposits integer NOT NULL CHECK (qualifying_applicant_deposits >= 0),
    evaluated_at timestamptz NOT NULL DEFAULT now(),
    permanently_qualified boolean NOT NULL DEFAULT false,
    evidence jsonb NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX agent_eligibility_account_time_idx
ON operations.agent_eligibility_records(applicant_account_id, evaluated_at DESC);

CREATE TABLE operations.agent_ranks (
    id smallint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    rank_code text NOT NULL UNIQUE,
    display_name text NOT NULL,
    rank_order integer NOT NULL UNIQUE CHECK (rank_order > 0),
    criteria jsonb NOT NULL DEFAULT '{}'::jsonb,
    is_enabled boolean NOT NULL DEFAULT true
);

CREATE TABLE operations.agent_rank_history (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    old_rank_id smallint REFERENCES operations.agent_ranks(id) ON DELETE RESTRICT,
    new_rank_id smallint REFERENCES operations.agent_ranks(id) ON DELETE RESTRICT,
    changed_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    reason text NOT NULL,
    changed_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE operations.agent_achievements (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    achievement_code text NOT NULL,
    title text NOT NULL,
    description text,
    awarded_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    awarded_at timestamptz NOT NULL DEFAULT now(),
    UNIQUE (agent_account_id, achievement_code)
);

CREATE TABLE operations.agent_community_posts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    author_account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    title text NOT NULL,
    body text NOT NULL,
    status text NOT NULL DEFAULT 'PUBLISHED' CHECK (status IN ('PUBLISHED','HIDDEN','REMOVED')),
    is_pinned boolean NOT NULL DEFAULT false,
    moderated_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    moderation_reason text,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE operations.agent_community_comments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id uuid NOT NULL REFERENCES operations.agent_community_posts(id) ON DELETE RESTRICT,
    author_account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    body text NOT NULL,
    status text NOT NULL DEFAULT 'PUBLISHED' CHECK (status IN ('PUBLISHED','HIDDEN','REMOVED')),
    moderated_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    moderation_reason text,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE operations.agent_player_chats (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    player_account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT now(),
    last_message_at timestamptz,
    is_muted_by_agent boolean NOT NULL DEFAULT false,
    is_muted_by_player boolean NOT NULL DEFAULT false,
    UNIQUE (agent_account_id, player_account_id),
    CHECK (agent_account_id <> player_account_id)
);

CREATE TABLE operations.agent_chat_messages (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    chat_id uuid NOT NULL REFERENCES operations.agent_player_chats(id) ON DELETE RESTRICT,
    sender_account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    message_text text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (length(trim(message_text)) > 0)
);

CREATE INDEX agent_chat_messages_chat_time_idx
ON operations.agent_chat_messages(chat_id, created_at);

CREATE TABLE operations.agent_chat_read_status (
    chat_id uuid NOT NULL REFERENCES operations.agent_player_chats(id) ON DELETE RESTRICT,
    account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    last_read_message_id uuid REFERENCES operations.agent_chat_messages(id) ON DELETE RESTRICT,
    last_read_at timestamptz,
    PRIMARY KEY (chat_id, account_id)
);

CREATE TABLE operations.agent_broadcasts (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    agent_account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    message_text text NOT NULL,
    recipient_count integer NOT NULL DEFAULT 0 CHECK (recipient_count >= 0),
    created_at timestamptz NOT NULL DEFAULT now(),
    CHECK (length(trim(message_text)) > 0)
);

CREATE TABLE operations.agent_broadcast_recipients (
    broadcast_id uuid NOT NULL REFERENCES operations.agent_broadcasts(id) ON DELETE RESTRICT,
    player_account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    delivered_at timestamptz,
    read_at timestamptz,
    PRIMARY KEY (broadcast_id, player_account_id)
);

-- Notifications and announcements
CREATE TABLE operations.notifications (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    notification_type text NOT NULL CHECK (notification_type IN ('SYSTEM','PROMOTIONAL','SUPPORT','SECURITY')),
    event_code text NOT NULL,
    title text NOT NULL,
    body text NOT NULL,
    related_entity_type text,
    related_entity_id text,
    created_at timestamptz NOT NULL DEFAULT now(),
    created_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT
);

CREATE TABLE operations.notification_recipients (
    notification_id uuid NOT NULL REFERENCES operations.notifications(id) ON DELETE RESTRICT,
    recipient_account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    delivered_at timestamptz,
    read_at timestamptz,
    delivery_status text NOT NULL DEFAULT 'PENDING'
        CHECK (delivery_status IN ('PENDING','DELIVERED','FAILED')),
    PRIMARY KEY (notification_id, recipient_account_id)
);

CREATE INDEX notification_recipients_unread_idx
ON operations.notification_recipients(recipient_account_id, read_at)
WHERE read_at IS NULL;

CREATE TABLE operations.announcements (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    title text NOT NULL,
    description text NOT NULL,
    image_storage_key text,
    audience text NOT NULL CHECK (audience IN ('ALL_PLAYERS','ALL_AGENTS','ALL_EMPLOYEES','SELECTED_ACCOUNTS','PUBLIC')),
    status text NOT NULL DEFAULT 'DRAFT' CHECK (status IN ('DRAFT','SCHEDULED','PUBLISHED','DEACTIVATED')),
    scheduled_at timestamptz,
    published_at timestamptz,
    deactivated_at timestamptz,
    created_by uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE operations.announcement_recipients (
    announcement_id uuid NOT NULL REFERENCES operations.announcements(id) ON DELETE RESTRICT,
    recipient_account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    delivered_at timestamptz,
    read_at timestamptz,
    PRIMARY KEY (announcement_id, recipient_account_id)
);

CREATE TABLE operations.notification_preferences (
    account_id uuid PRIMARY KEY REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    promotional_enabled boolean NOT NULL DEFAULT true,
    browser_push_enabled boolean NOT NULL DEFAULT false,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE operations.push_subscriptions (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    account_id uuid NOT NULL REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    endpoint text NOT NULL UNIQUE,
    p256dh_key text NOT NULL,
    auth_key text NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    last_used_at timestamptz,
    revoked_at timestamptz
);

CREATE TABLE operations.notification_delivery_logs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    notification_id uuid REFERENCES operations.notifications(id) ON DELETE RESTRICT,
    recipient_account_id uuid REFERENCES identity.accounts(id) ON DELETE RESTRICT,
    channel text NOT NULL CHECK (channel IN ('IN_APP','BROWSER_PUSH','EMAIL')),
    delivery_status text NOT NULL CHECK (delivery_status IN ('PENDING','SENT','FAILED','RETRYING')),
    attempt_number smallint NOT NULL DEFAULT 1 CHECK (attempt_number > 0),
    error_code text,
    attempted_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX notification_delivery_logs_time_idx
ON operations.notification_delivery_logs(attempted_at DESC);

COMMIT;

-- Before production:
-- * Enforce account roles, direct-referral relationships and employee permissions in backend/DB.
-- * Generate ticket/task identifiers safely and atomically; validate ticket number format.
-- * Enforce attachment-request authorization, file size/type limits, malware scanning and private storage.
-- * Enforce Agent-to-direct-player chat relationship at every read/write operation.
-- * Implement message moderation, abuse controls, mute semantics and immutable history policy.
-- * Implement notification preference rules so security/transactional notices cannot be disabled.
-- * Implement scheduled announcements, routing, SLA timers, task assignment and delivery retries.
-- * Integrate every privileged change with security.audit_logs in a later migration.
-- * Apply least-privilege database roles and test data retention/privacy before public launch.
-- Never expose database credentials or privileged operations to the browser.
