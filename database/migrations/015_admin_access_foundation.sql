BEGIN;

-- Permit multiple authorized Admin accounts while retaining one Main Admin.
ALTER TABLE identity.account_roles
  DROP CONSTRAINT IF EXISTS account_roles_role_code_check;
ALTER TABLE identity.account_roles
  ADD CONSTRAINT account_roles_role_code_check
  CHECK (role_code IN ('PLAYER','AGENT','EMPLOYEE','ADMIN','MAIN_ADMIN','PROMOTIONAL_DEMO'));

CREATE OR REPLACE FUNCTION identity.validate_account_role()
RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE v_type text;
BEGIN
  SELECT account_type INTO v_type
  FROM identity.accounts WHERE id=NEW.account_id FOR KEY SHARE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Account does not exist'; END IF;

  IF NOT (
    (NEW.role_code IN ('PLAYER','AGENT') AND v_type='PLAYER')
    OR (NEW.role_code='EMPLOYEE' AND v_type='EMPLOYEE')
    OR (NEW.role_code IN ('MAIN_ADMIN','ADMIN') AND v_type='ADMIN')
    OR (NEW.role_code='PROMOTIONAL_DEMO' AND v_type='PROMOTIONAL_DEMO')
  ) THEN
    RAISE EXCEPTION 'Role % is incompatible with account type %', NEW.role_code, v_type;
  END IF;
  RETURN NEW;
END $$;

-- admin_profiles originally only allowed MAIN_ADMIN and forced is_main_admin=true.
ALTER TABLE identity.admin_profiles
  DROP CONSTRAINT IF EXISTS admin_profiles_role_code_check;
ALTER TABLE identity.admin_profiles
  ADD CONSTRAINT admin_profiles_role_code_check
  CHECK (role_code IN ('MAIN_ADMIN','ADMIN'));

ALTER TABLE identity.admin_profiles
  DROP CONSTRAINT IF EXISTS admin_profiles_is_main_admin_check;
ALTER TABLE identity.admin_profiles
  ALTER COLUMN is_main_admin SET DEFAULT false;

-- Existing unique partial index continues to enforce at most one Main Admin.
CREATE UNIQUE INDEX IF NOT EXISTS one_main_admin_profile
  ON identity.admin_profiles(is_main_admin)
  WHERE is_main_admin;

CREATE INDEX IF NOT EXISTS admin_roles_active_idx
  ON identity.account_roles(account_id, role_code)
  WHERE role_code IN ('MAIN_ADMIN','ADMIN');

COMMIT;
